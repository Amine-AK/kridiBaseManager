import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { randomBytes } from "node:crypto";
import { ConfigError } from "./config-error";
import { env } from "./env";

// One writer at a time on the Google Sheet (QA report C1). Vercel runs several
// server instances, so the lock lives in Upstash Redis, shared by all of them.
//
// - Taken with SET key token NX PX ttl: atomic, only one owner, and it expires
//   by itself if the instance dies, so it can't stay taken for good.
// - Renewed while the work runs (compare-and-PEXPIRE in one Lua script), and
//   released with compare-and-DEL (Lua): a request can never extend or free
//   a lock that is now someone else's.
// - Every Sheets write (lib/sheets.ts) calls assertWriteLock(): outside a lock,
//   or once the lease is lost or about to end, the write is refused instead of
//   going out unprotected.

/** What the lock needs from Redis (the real client, or a fake in tests). */
export interface LockBackend {
  set(key: string, value: string, opts: { nx: true; px: number }): Promise<unknown>;
  eval(script: string, keys: string[], args: (string | number)[]): Promise<unknown>;
}

export interface LockTimings {
  /** Lease length. Renewed every `renewEveryMs`, so it only runs out if the instance stops. */
  ttlMs: number;
  renewEveryMs: number;
  /** How long a request waits for the lock before answering 503. */
  waitMs: number;
  /** Pause between two tries (± random, so waiting instances don't try in step). */
  retryMs: number;
  /** A write is refused when less than this is left on the lease (a request takes time to reach Google). */
  safetyMs: number;
}

// Vercel stops a function after 60 s (`maxDuration` of the routes): 15 s of waiting
// leaves room for the work itself. A 30 s lease renewed every 10 s survives two
// failed renewals; if the instance dies the lock is free again within 30 s.
const DEFAULT_TIMINGS: LockTimings = { ttlMs: 30_000, renewEveryMs: 10_000, waitMs: 15_000, retryMs: 250, safetyMs: 5_000 };

/** The lock could not be taken in time: another device is saving. Answered 503 (the phone retries). */
export class LockBusyError extends Error {
  constructor() {
    super("The sheet is busy with another save");
  }
}

/** The lease ran out or was taken over: nothing more may be written in this request. Answered 503. */
export class LockLostError extends Error {
  constructor(reason: string) {
    super(`Sheet lock lost: ${reason}`);
  }
}

/** Free the lock only if it is still ours. */
export const RELEASE_SCRIPT = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end`;
/** Extend the lease only if the lock is still ours. */
export const RENEW_SCRIPT = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("pexpire", KEYS[1], ARGV[2]) else return 0 end`;

interface Held {
  key: string;
  token: string;
  /** Time (ms) until which the lease is known to be ours. */
  validUntil: number;
  lost: string;
}

const current = new AsyncLocalStorage<Held>();

let backendOverride: LockBackend | null = null;
let timings: LockTimings = DEFAULT_TIMINGS;
let realBackend: LockBackend | null = null;

/** Tests: a fake Redis and short timings (null = back to the real ones). */
export function setLockBackendForTests(backend: LockBackend | null, t: Partial<LockTimings> = {}): void {
  backendOverride = backend;
  timings = { ...DEFAULT_TIMINGS, ...t };
}

/**
 * Upstash Redis from the environment: UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN,
 * or KV_REST_API_URL / KV_REST_API_TOKEN (the names Vercel's Upstash integration sets).
 * Missing = a ConfigError: there is no "write without a lock" fallback.
 */
async function backend(): Promise<LockBackend> {
  if (backendOverride) return backendOverride;
  if (realBackend) return realBackend;
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url) throw new ConfigError("UPSTASH_REDIS_REST_URL", "Missing environment variable UPSTASH_REDIS_REST_URL (the sheet's write lock)");
  if (!token) throw new ConfigError("UPSTASH_REDIS_REST_TOKEN", "Missing environment variable UPSTASH_REDIS_REST_TOKEN (the sheet's write lock)");
  const { Redis } = await import("@upstash/redis");
  const redis = new Redis({ url, token });
  realBackend = {
    set: (key, value, opts) => redis.set(key, value, opts),
    eval: (script, keys, args) => redis.eval(script, keys, args),
  };
  return realBackend;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Run `fn` holding the sheet's write lock. Throws LockBusyError when it can't be
 * taken within `waitMs` (nothing has been read or written then). Not re-entrant:
 * a function already holding the lock must call the unlocked versions (store.ts).
 */
export async function withSheetLock<T>(label: string, fn: () => Promise<T>): Promise<T> {
  if (current.getStore()) throw new Error(`withSheetLock("${label}") inside another lock: call the unlocked version`);
  const redis = await backend();
  // One lock per Google Sheet, whatever the writer (sync, archive, setup, users…).
  const key = `sheet-lock:${env.sheetId()}`;
  const token = randomBytes(18).toString("base64url");
  const deadline = Date.now() + timings.waitMs;
  for (;;) {
    const startedAt = Date.now();
    if ((await redis.set(key, token, { nx: true, px: timings.ttlMs })) === "OK") {
      const held: Held = { key, token, validUntil: startedAt + timings.ttlMs, lost: "" };
      return runHeld(redis, held, fn);
    }
    if (Date.now() >= deadline) throw new LockBusyError();
    await sleep(timings.retryMs * (0.5 + Math.random()));
  }
}

async function runHeld<T>(redis: LockBackend, held: Held, fn: () => Promise<T>): Promise<T> {
  let renewing: Promise<void> | null = null;
  const renew = async () => {
    const at = Date.now();
    try {
      const r = await redis.eval(RENEW_SCRIPT, [held.key], [held.token, timings.ttlMs]);
      if (Number(r) === 1) held.validUntil = at + timings.ttlMs;
      else held.lost = "taken over or expired";
    } catch {
      // Redis unreachable: keep the old lease; it simply runs out if this goes on.
    }
  };
  const timer = setInterval(() => {
    if (!renewing && !held.lost) renewing = renew().finally(() => (renewing = null));
  }, timings.renewEveryMs);
  try {
    return await current.run(held, fn);
  } finally {
    clearInterval(timer);
    // Free it only if it is still ours (another owner after an expiry keeps theirs).
    await redis.eval(RELEASE_SCRIPT, [held.key], [held.token]).catch(() => {});
  }
}

/**
 * Called before every Sheets write: refuses to write outside a lock, after the
 * lease was lost, or when too little of it is left for the request to land in time.
 */
export function assertWriteLock(): void {
  const held = current.getStore();
  if (!held) throw new Error("Google Sheets write without the sheet lock");
  if (held.lost) throw new LockLostError(held.lost);
  if (Date.now() > held.validUntil - timings.safetyMs) throw new LockLostError("lease expired");
}

/** Is this code running under the lock? (Read paths use it to decide whether a schema fix may be written.) */
export function holdsSheetLock(): boolean {
  return Boolean(current.getStore());
}
