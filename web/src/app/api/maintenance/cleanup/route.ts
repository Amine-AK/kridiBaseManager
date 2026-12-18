import { timingSafeEqual } from "node:crypto";
import { handleError, jsonError, readJson } from "@/lib/api";
import { requireUser } from "@/lib/access";
import { cleanupTombstones, TOMBSTONE_RETENTION_DAYS } from "@/lib/store";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Removes, for real, rows marked «ممسوح» more than TOMBSTONE_RETENTION_DAYS ago (under the
// sheet lock, see lib/store.ts). Never run on a read: by hand (owner, POST) or by a scheduled
// call (GET with `Authorization: Bearer <CRON_SECRET>`, e.g. a monthly Vercel Cron).

async function run() {
  try {
    const removed = await cleanupTombstones();
    return Response.json({ removed, retentionDays: TOMBSTONE_RETENTION_DAYS });
  } catch (e) {
    return handleError(e);
  }
}

/** The owner, from the app (or curl with the session cookie). Body: { "confirm": true }. */
export async function POST(request: Request) {
  const me = await requireUser("owner_only");
  if (me instanceof Response) return me;
  const body = await readJson<{ confirm?: boolean }>(request);
  if (body instanceof Response) return body;
  if (body.confirm !== true) return jsonError("confirm is required", 400);
  return run();
}

/** A scheduled call: only with the CRON_SECRET set in the environment (no secret = disabled). */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const got = request.headers.get("authorization") ?? "";
  const want = `Bearer ${secret}`;
  const ok = secret.length >= 16 && got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
  if (!ok) return jsonError("Unauthorized", 401);
  return run();
}
