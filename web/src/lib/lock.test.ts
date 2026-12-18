import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeRedis, type FakeRedis } from "./testing/fake-redis";

vi.mock("server-only", () => ({}));

const { assertWriteLock, LockBusyError, LockLostError, RELEASE_SCRIPT, setLockBackendForTests, withSheetLock } = await import("./lock");
const { ConfigError } = await import("./config-error");

const KEY = "sheet-lock:test-sheet";
const FAST = { ttlMs: 400, renewEveryMs: 100, waitMs: 150, retryMs: 20, safetyMs: 50 };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let redis: FakeRedis;

beforeEach(() => {
  process.env.GOOGLE_SHEET_ID = "test-sheet";
  redis = fakeRedis();
  setLockBackendForTests(redis, FAST);
});
afterEach(() => setLockBackendForTests(null));

describe("the sheet's write lock", () => {
  it("is taken, lets the work write, and is freed after", async () => {
    const r = await withSheetLock("t", async () => {
      expect(redis.store.has(KEY)).toBe(true);
      assertWriteLock();
      return 42;
    });
    expect(r).toBe(42);
    expect(redis.store.has(KEY)).toBe(false);
  });

  it("a second request can't take it while it is held, and gets «busy» after the wait", async () => {
    let release!: () => void;
    const first = withSheetLock("a", () => new Promise<void>((r) => (release = r)));
    await sleep(10);
    let ran = false;
    const t = Date.now();
    await expect(withSheetLock("b", async () => void (ran = true))).rejects.toBeInstanceOf(LockBusyError);
    expect(Date.now() - t).toBeGreaterThanOrEqual(FAST.waitMs - 5);
    expect(ran).toBe(false);
    release();
    await first;
  });

  it("the second request runs as soon as the first is done (within the wait)", async () => {
    const order: string[] = [];
    await Promise.all([
      withSheetLock("a", async () => {
        order.push("a start");
        await sleep(60);
        order.push("a end");
      }),
      sleep(5).then(() => withSheetLock("b", async () => void order.push("b"))),
    ]);
    expect(order).toEqual(["a start", "a end", "b"]);
  });

  it("a failed operation still frees the lock", async () => {
    await expect(withSheetLock("t", async () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    expect(redis.store.has(KEY)).toBe(false);
    await expect(withSheetLock("t", async () => "next")).resolves.toBe("next");
  });

  it("a request never frees another request's lock", async () => {
    // A's lease runs out, B takes the lock; when A finishes, B's lock must stay.
    let finishA!: () => void;
    const a = withSheetLock("a", () => new Promise<void>((r) => (finishA = r)));
    await sleep(10);
    redis.expire(KEY);
    let bHeld = false;
    let finishB!: () => void;
    const b = withSheetLock("b", () => {
      bHeld = true;
      return new Promise<void>((r) => (finishB = r));
    });
    await sleep(40);
    expect(bHeld).toBe(true);
    const bToken = redis.store.get(KEY)!.value;
    finishA();
    await a.catch(() => {});
    expect(redis.store.get(KEY)?.value).toBe(bToken);
    // The release script itself: a wrong token deletes nothing.
    expect(await redis.eval(RELEASE_SCRIPT, [KEY], ["not-b"])).toBe(0);
    expect(redis.store.has(KEY)).toBe(true);
    finishB();
    await b;
    expect(redis.store.has(KEY)).toBe(false);
  });

  it("renewal keeps a long operation's lease, and can't extend a lock now owned by someone else", async () => {
    // Longer than the lease: renewals keep it.
    await withSheetLock("long", async () => {
      await sleep(FAST.ttlMs + 200);
      assertWriteLock();
      expect(redis.calls.filter((c) => c.startsWith("renew")).length).toBeGreaterThan(2);
    });
    // Lost: someone else holds the key now; A's renewal must not touch it, and A may not write.
    await withSheetLock("a", async () => {
      redis.store.set(KEY, { value: "someone-else", expiresAt: Date.now() + 10_000 });
      await sleep(FAST.renewEveryMs + 40);
      expect(redis.store.get(KEY)!.value).toBe("someone-else");
      expect(redis.store.get(KEY)!.expiresAt).toBeGreaterThan(Date.now() + 9_000);
      expect(() => assertWriteLock()).toThrow(LockLostError);
    });
    expect(redis.store.get(KEY)!.value).toBe("someone-else");
  });

  it("a lease that can't be renewed (Redis down) stops writes before it runs out", async () => {
    await withSheetLock("a", async () => {
      redis.down = true;
      assertWriteLock();
      await sleep(FAST.ttlMs - FAST.safetyMs + 30);
      expect(() => assertWriteLock()).toThrow(LockLostError);
      redis.down = false;
    });
  });

  it("no write outside a lock, and no lock inside a lock", async () => {
    expect(() => assertWriteLock()).toThrow(/without the sheet lock/);
    await withSheetLock("a", async () => {
      await expect(withSheetLock("b", async () => {})).rejects.toThrow(/inside another lock/);
    });
  });

  it("without the Redis configuration: a clear error, and nothing runs", async () => {
    setLockBackendForTests(null);
    const saved = { ...process.env };
    for (const k of ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "KV_REST_API_URL", "KV_REST_API_TOKEN"]) delete process.env[k];
    let ran = false;
    const err = await withSheetLock("a", async () => void (ran = true)).catch((e) => e);
    expect(err).toBeInstanceOf(ConfigError);
    expect(err.variable).toBe("UPSTASH_REDIS_REST_URL");
    expect(ran).toBe(false);
    process.env = saved;
  });
});
