import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyLedger, type Client } from "@/lib/ledger";
import { ARCHIVE_TABS, ledgerToRows, sheetHeader, TABS, type TableKey } from "@/lib/ledger-sheet";
import { fakeRedis } from "@/lib/testing/fake-redis";
import { fakeSheet, type FakeSheet } from "@/lib/testing/fake-sheets";

vi.mock("server-only", () => ({}));
// The logged-in account; the permission rules themselves are the real ones.
vi.mock("@/lib/access", async () => {
  const p = await vi.importActual<typeof import("@/lib/permissions")>("@/lib/permissions");
  return { requireUser: async () => ({ id: "owner", name: "المالك", role: "owner", services: [], seeCost: true }), opAllowed: p.opAllowed, stampOp: p.stampOp };
});

process.env.GOOGLE_SHEET_ID = "test-sheet";
process.env.GOOGLE_ACCESS_TOKEN = "test-token";
process.env.GOOGLE_SHEETS_API_BASE = "https://sheets.test";

const T0 = "2026-01-10T10:00:00.000Z";
const client = (id: string, name: string): Client => ({ id, name, phone: "", installment: 0, period: "", nextDueDate: "", notes: "", createdAt: T0, updatedAt: T0 });
let sheet: FakeSheet;
let POST: (r: Request) => Promise<Response>;
let lock: typeof import("@/lib/lock");

const call = (ops: object[]) =>
  POST(new Request("http://x/api/sync", { method: "POST", headers: { "content-type": "application/json", host: "x" }, body: JSON.stringify({ ops }) }));
const update = (opId: string, patch: object) => ({ type: "client.update", id: "C-AAAA0001", base: T0, patch, opId, at: `2026-02-01T10:00:0${opId.slice(-1)}.000Z` });

beforeEach(async () => {
  vi.resetModules();
  sheet = fakeSheet();
  vi.stubGlobal("fetch", sheet.fetch);
  const rows = ledgerToRows({ ...emptyLedger(), clients: [client("C-AAAA0001", "Amine")] }, "2026-02-01");
  for (const k of Object.keys(TABS) as TableKey[]) sheet.addTab(TABS[k], [sheetHeader(k), ...rows[k].values()]);
  for (const k of ["clients", "purchases", "payments"] as const) sheet.addTab(ARCHIVE_TABS[k], [sheetHeader(k)]);
  lock = await import("@/lib/lock");
  lock.setLockBackendForTests(fakeRedis(), { ttlMs: 5_000, renewEveryMs: 1_000, waitMs: 80, retryMs: 10, safetyMs: 500 });
  ({ POST } = await import("./route"));
});

describe("/api/sync with the sheet lock", () => {
  it("answers the results as before: one ok, then a conflict for the stale edit", async () => {
    const a = await call([update("O-AAAAAA01", { name: "Amine A" })]);
    expect(a.status).toBe(200);
    expect(await a.json()).toEqual({ results: [{ opId: "O-AAAAAA01", result: "ok" }] });
    const b = await (await call([update("O-AAAAAA02", { notes: "x" })])).json();
    expect(b.results[0]).toMatchObject({ opId: "O-AAAAAA02", result: "conflict" });
  });

  it("another save holds the lock: 503 (the phone keeps the changes and retries), nothing written", async () => {
    let release!: () => void;
    const holder = lock.withSheetLock("other", () => new Promise<void>((r) => (release = r)));
    await new Promise((r) => setTimeout(r, 5));
    const posts = sheet.requests.filter((r) => r.method === "POST").length;
    const res = await call([update("O-AAAAAA03", { name: "late" })]);
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ busy: true });
    expect(sheet.requests.filter((r) => r.method === "POST").length).toBe(posts);
    release();
    await holder;
  });
});
