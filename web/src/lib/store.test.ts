import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyLedger, type Client, type Ledger, type LedgerOp, type Payment, type Purchase } from "./ledger";
import { ARCHIVE_TABS, HEADERS, ledgerToRows, sheetHeader, TABS, tombstoneCol, TOMBSTONE_TITLE, type TableKey } from "./ledger-sheet";
import { fakeRedis } from "./testing/fake-redis";
import { fakeSheet, type FakeSheet } from "./testing/fake-sheets";

vi.mock("server-only", () => ({}));

// The real store.ts → sheets.ts → lock.ts, against an in-memory Google Sheet (fetch) and Redis.
process.env.GOOGLE_SHEET_ID = "test-sheet";
process.env.GOOGLE_ACCESS_TOKEN = "test-token";
process.env.GOOGLE_SHEETS_API_BASE = "https://sheets.test";

const T0 = "2026-01-10T10:00:00.000Z";
let sheet: FakeSheet;
let store: typeof import("./store");
let sheets: typeof import("./sheets");
let lock: typeof import("./lock");

const client = (id: string, name: string, over: Partial<Client> = {}): Client => ({
  id, name, phone: "0661234567", installment: 0, period: "شهر", nextDueDate: "", notes: "", createdAt: T0, updatedAt: T0, ...over,
});
const purchase = (id: string, clientId: string, price: number): Purchase => ({ id, clientId, date: "2026-01-10", item: "تلاجة", price, notes: "", createdAt: T0, updatedAt: T0 });
const payment = (id: string, clientId: string, amount: number): Payment => ({
  id, clientId, purchaseId: "", date: "2026-01-11", time: "10:00", amount, kind: "دفعة", notes: "", createdAt: T0, updatedAt: T0,
});

let n = 0;
const op = (body: object): LedgerOp => ({ ...body, opId: `O-T${String(++n).padStart(6, "0")}`, at: new Date(Date.parse("2026-02-01T10:00:00Z") + n * 1000).toISOString() }) as LedgerOp;

/** A sheet as the app lays it out (row 1 = titles), with these records. `oldHeaders`: titles from before «ممسوح». */
function seed(l: Ledger, opts: { oldHeaders?: boolean; archive?: Ledger } = {}) {
  const rows = ledgerToRows(l, "2026-02-01");
  for (const k of Object.keys(TABS) as TableKey[]) {
    sheet.addTab(TABS[k], [opts.oldHeaders ? HEADERS[k] : sheetHeader(k), ...rows[k].values()]);
  }
  const arch = ledgerToRows(opts.archive ?? emptyLedger(), "2026-02-01");
  for (const k of ["clients", "purchases", "payments"] as const) {
    sheet.addTab(ARCHIVE_TABS[k], [opts.oldHeaders ? HEADERS[k] : sheetHeader(k), ...arch[k].values()]);
  }
}

const body = (title: string) => sheet.rows(title).slice(1);
const idsOf = (title: string) => body(title).map((r) => r[0]);
const deleted = (title: string, key: TableKey) => body(title).filter((r) => String(r[tombstoneCol(key)] ?? "") !== "").map((r) => r[0]);
const liveIds = (title: string, key: TableKey) => body(title).filter((r) => String(r[tombstoneCol(key)] ?? "") === "").map((r) => r[0]);

beforeEach(async () => {
  vi.resetModules();
  sheet = fakeSheet();
  vi.stubGlobal("fetch", sheet.fetch);
  lock = await import("./lock");
  lock.setLockBackendForTests(fakeRedis(), { ttlMs: 5_000, renewEveryMs: 1_000, waitMs: 3_000, retryMs: 10, safetyMs: 500 });
  sheets = await import("./sheets");
  store = await import("./store");
});

describe("every write goes through the lock", () => {
  it("a Sheets write outside the lock is refused before reaching Google", async () => {
    seed(emptyLedger());
    const before = sheet.requests.length;
    await expect(sheets.appendRows(TABS.clients, [["C-X"]])).rejects.toThrow(/without the sheet lock/);
    await expect(sheets.updateRows([{ title: TABS.clients, row: 2, values: ["x"] }])).rejects.toThrow(/without the sheet lock/);
    await expect(sheets.clearRows([TABS.clients])).rejects.toThrow(/without the sheet lock/);
    expect(sheet.requests.length).toBe(before);
  });

  it("busy: the second save gets LockBusyError and writes nothing", async () => {
    seed({ ...emptyLedger(), clients: [client("C-AAAA0001", "Amine")] });
    lock.setLockBackendForTests(fakeRedis(), { ttlMs: 5_000, renewEveryMs: 1_000, waitMs: 100, retryMs: 10, safetyMs: 500 });
    // Hold the sheet: the first sync waits in the middle of its read.
    let go!: () => void;
    const gate = new Promise<void>((r) => (go = r));
    let first = true;
    sheet.hooks.before = async (method, path) => {
      if (method === "GET" && path === "/values:batchGet" && first) {
        first = false;
        await gate;
      }
    };
    const a = store.sync([op({ type: "client.update", id: "C-AAAA0001", base: T0, patch: { name: "A" } })]);
    await new Promise((r) => setTimeout(r, 20));
    const writesBefore = sheet.requests.filter((r) => r.method === "POST").length;
    await expect(store.sync([op({ type: "client.update", id: "C-AAAA0001", base: T0, patch: { notes: "B" } })])).rejects.toBeInstanceOf(lock.LockBusyError);
    expect(sheet.requests.filter((r) => r.method === "POST").length).toBe(writesBefore);
    go();
    expect((await a)[0].result).toBe("ok");
  });
});

describe("two devices saving at the same time", () => {
  it("same customer, same version: the first succeeds, the second gets a conflict; nothing is lost", async () => {
    seed({ ...emptyLedger(), clients: [client("C-AAAA0001", "Amine")] });
    const [a, b] = await Promise.all([
      store.sync([op({ type: "client.update", id: "C-AAAA0001", base: T0, patch: { name: "Amine Alami" } })]),
      store.sync([op({ type: "client.update", id: "C-AAAA0001", base: T0, patch: { notes: "pays on Saturday" } })]),
    ]);
    const results = [a[0].result, b[0].result].sort();
    expect(results).toEqual(["conflict", "ok"]);
    const winner = a[0].result === "ok" ? "a" : "b";
    const row = body(TABS.clients).find((r) => r[0] === "C-AAAA0001")!;
    if (winner === "a") expect([row[1], row[6]]).toEqual(["Amine Alami", ""]);
    else expect([row[1], row[6]]).toEqual(["Amine", "pays on Saturday"]);
    const l = await store.loadLedger();
    expect(l.clients).toHaveLength(1);
  });

  it("different customers: both succeed, one after the other", async () => {
    seed({ ...emptyLedger(), clients: [client("C-AAAA0001", "Amine"), client("C-BBBB0001", "Sara")] });
    const [a, b] = await Promise.all([
      store.sync([op({ type: "client.update", id: "C-AAAA0001", base: T0, patch: { name: "Amine Alami" } })]),
      store.sync([op({ type: "client.update", id: "C-BBBB0001", base: T0, patch: { notes: "new phone" } })]),
    ]);
    expect([a[0].result, b[0].result]).toEqual(["ok", "ok"]);
    const l = await store.loadLedger();
    expect(l.clients.find((c) => c.id === "C-AAAA0001")!.name).toBe("Amine Alami");
    expect(l.clients.find((c) => c.id === "C-BBBB0001")!.notes).toBe("new phone");
  });

  it("a delete and an edit of the row below at the same time: the right record changes", async () => {
    seed({ ...emptyLedger(), clients: [client("C-AAAA0001", "Amine")], purchases: [purchase("S-AAAA0001", "C-AAAA0001", 100), purchase("S-AAAA0002", "C-AAAA0001", 200)] });
    const [del, edit] = await Promise.all([
      store.sync([op({ type: "purchase.delete", id: "S-AAAA0001" })]),
      store.sync([op({ type: "purchase.update", id: "S-AAAA0002", base: T0, patch: { item: "تلفزة" } })]),
    ]);
    expect([del[0].result, edit[0].result]).toEqual(["ok", "ok"]);
    const rows = body(TABS.purchases);
    expect(rows.map((r) => r[0])).toEqual(["S-AAAA0001", "S-AAAA0002"]);
    expect(rows[0][4]).toBe("تلاجة");
    expect(rows[1][4]).toBe("تلفزة");
    expect(deleted(TABS.purchases, "purchases")).toEqual(["S-AAAA0001"]);
  });
});

describe("deleted records keep their row («ممسوح»)", () => {
  const base = () => ({ ...emptyLedger(), clients: [client("C-AAAA0001", "Amine"), client("C-BBBB0001", "Sara"), client("C-CCCC0001", "Omar")] });

  it("add, update, delete, read: the deleted row stays with its id, later updates hit the right rows", async () => {
    seed(base());
    // Add
    expect((await store.sync([op({ type: "client.add", client: client("C-DDDD0001", "Hind") })]))[0].result).toBe("ok");
    expect(idsOf(TABS.clients)).toEqual(["C-AAAA0001", "C-BBBB0001", "C-CCCC0001", "C-DDDD0001"]);
    // Delete the second one: its row stays, with its id and data, and the time in «ممسوح».
    expect((await store.sync([op({ type: "client.delete", id: "C-BBBB0001" })]))[0].result).toBe("ok");
    const rows = body(TABS.clients);
    expect(rows.map((r) => r[0])).toEqual(["C-AAAA0001", "C-BBBB0001", "C-CCCC0001", "C-DDDD0001"]);
    expect(rows[1][1]).toBe("Sara");
    expect(String(rows[1][tombstoneCol("clients")])).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(sheet.rows(TABS.clients)[0][tombstoneCol("clients")]).toBe(TOMBSTONE_TITLE);
    // Read: the deleted customer is gone from the app.
    const l = await store.loadLedger();
    expect(l.clients.map((c) => c.id)).toEqual(["C-AAAA0001", "C-CCCC0001", "C-DDDD0001"]);
    // Update the customers around it: each lands on its own row, and the tombstone stays.
    const omar = l.clients.find((c) => c.id === "C-CCCC0001")!;
    const amine = l.clients.find((c) => c.id === "C-AAAA0001")!;
    await store.sync([
      op({ type: "client.update", id: "C-CCCC0001", base: omar.updatedAt, patch: { name: "Omar B" } }),
      op({ type: "client.update", id: "C-AAAA0001", base: amine.updatedAt, patch: { notes: "vip" } }),
    ]);
    const after = body(TABS.clients);
    expect(after.map((r) => [r[0], r[1]])).toEqual([["C-AAAA0001", "Amine"], ["C-BBBB0001", "Sara"], ["C-CCCC0001", "Omar B"], ["C-DDDD0001", "Hind"]]);
    expect(after[0][6]).toBe("vip");
    expect(deleted(TABS.clients, "clients")).toEqual(["C-BBBB0001"]);
    // Deleting it again is «already» and writes nothing.
    const posts = sheet.requests.filter((r) => r.method === "POST").length;
    expect((await store.sync([op({ type: "client.delete", id: "C-BBBB0001" })]))[0].result).toBe("already");
    expect(sheet.requests.filter((r) => r.method === "POST").length).toBe(posts);
  });

  it("no row is ever removed by a sync (no deleteDimension request)", async () => {
    seed({ ...base(), purchases: [purchase("S-AAAA0001", "C-AAAA0001", 100)], payments: [payment("P-AAAA0001", "C-AAAA0001", 50)] });
    await store.sync([op({ type: "client.delete", id: "C-AAAA0001", withHistory: true })]);
    expect(idsOf(TABS.purchases)).toEqual(["S-AAAA0001"]);
    expect(idsOf(TABS.payments)).toEqual(["P-AAAA0001"]);
    expect(deleted(TABS.purchases, "purchases")).toEqual(["S-AAAA0001"]);
    expect(deleted(TABS.payments, "payments")).toEqual(["P-AAAA0001"]);
    expect((await store.loadLedger()).purchases).toHaveLength(0);
  });

  it("an existing sheet without «ممسوح»: titles added (row 1 only), old rows still read", async () => {
    seed(base(), { oldHeaders: true });
    const before = body(TABS.clients);
    const l = await store.loadLedger();
    expect(l.clients.map((c) => c.name)).toEqual(["Amine", "Sara", "Omar"]);
    expect(sheet.rows(TABS.clients)[0]).toEqual(sheetHeader("clients"));
    expect(sheet.rows(ARCHIVE_TABS.payments)[0]).toEqual(sheetHeader("payments"));
    // The records themselves were not rewritten.
    expect(body(TABS.clients)).toEqual(before);
    const writes = sheet.requests.filter((r) => r.method === "POST");
    expect(writes).toHaveLength(1);
    // Done once: the next load writes nothing.
    await store.loadLedger();
    expect(sheet.requests.filter((r) => r.method === "POST")).toHaveLength(1);
  });

  it("refuses to add «ممسوح» over a column that holds data typed by hand", async () => {
    seed(base(), { oldHeaders: true });
    const t = sheet.tabs.get(TABS.clients)!;
    t.rows[2][tombstoneCol("clients")] = "typed by hand";
    await expect(store.loadLedger()).rejects.toBeInstanceOf((await import("./ledger-sheet")).SchemaError);
    expect(sheet.rows(TABS.clients)[0]).toEqual(HEADERS.clients);
  });
});

describe("archive and restore", () => {
  const paidUp = () => ({
    ...emptyLedger(),
    clients: [client("C-AAAA0001", "Amine"), client("C-BBBB0001", "Sara")],
    purchases: [purchase("S-AAAA0001", "C-AAAA0001", 100), purchase("S-BBBB0001", "C-BBBB0001", 500)],
    payments: [payment("P-AAAA0001", "C-AAAA0001", 100)],
  });

  it("archive copies the customer with purchases and payments, and marks the active rows «ممسوح»", async () => {
    seed(paidUp());
    expect(await store.archive(["C-AAAA0001"])).toBe(1);
    expect(idsOf(ARCHIVE_TABS.clients)).toEqual(["C-AAAA0001"]);
    expect(idsOf(ARCHIVE_TABS.purchases)).toEqual(["S-AAAA0001"]);
    expect(idsOf(ARCHIVE_TABS.payments)).toEqual(["P-AAAA0001"]);
    // Active rows kept, marked deleted.
    expect(idsOf(TABS.clients)).toEqual(["C-AAAA0001", "C-BBBB0001"]);
    expect(deleted(TABS.clients, "clients")).toEqual(["C-AAAA0001"]);
    expect(deleted(TABS.purchases, "purchases")).toEqual(["S-AAAA0001"]);
    expect(deleted(TABS.payments, "payments")).toEqual(["P-AAAA0001"]);
    expect((await store.loadLedger()).clients.map((c) => c.id)).toEqual(["C-BBBB0001"]);
    expect((await store.searchArchive("amine")).clients.map((c) => c.id)).toEqual(["C-AAAA0001"]);
    // Sara still owes: not archived.
    expect(await store.archive(["C-BBBB0001"])).toBe(0);
  });

  it("restore brings the same rows back (no second row per id) and marks the archived ones «ممسوح»; archiving again reuses the archive rows", async () => {
    seed(paidUp());
    await store.archive(["C-AAAA0001"]);
    expect(await store.restore("C-AAAA0001")).toBe(true);
    expect(idsOf(TABS.clients)).toEqual(["C-AAAA0001", "C-BBBB0001"]);
    expect(liveIds(TABS.clients, "clients")).toEqual(["C-AAAA0001", "C-BBBB0001"]);
    expect(idsOf(TABS.purchases)).toEqual(["S-AAAA0001", "S-BBBB0001"]);
    expect(deleted(ARCHIVE_TABS.clients, "clients")).toEqual(["C-AAAA0001"]);
    const l = await store.loadLedger();
    expect(l.clients.map((c) => c.id).sort()).toEqual(["C-AAAA0001", "C-BBBB0001"]);
    expect(l.payments.map((p) => p.id)).toEqual(["P-AAAA0001"]);
    expect((await store.searchArchive("")).clients).toHaveLength(0);
    // Not in the archive any more.
    expect(await store.restore("C-AAAA0001")).toBe(false);
    // Archive again: the same archive rows come back, not new ones.
    expect(await store.archive(["C-AAAA0001"])).toBe(1);
    expect(idsOf(ARCHIVE_TABS.clients)).toEqual(["C-AAAA0001"]);
    expect(liveIds(ARCHIVE_TABS.clients, "clients")).toEqual(["C-AAAA0001"]);
    expect(idsOf(TABS.clients)).toEqual(["C-AAAA0001", "C-BBBB0001"]);
  });

  it("an archive cut short (copied, not yet marked): the customer counts once, and archiving again finishes", async () => {
    seed(paidUp());
    // The marking request (tombstones on the active tabs) fails.
    sheet.hooks.before = (method, path, b) => {
      const data = (b as { data?: { range: string }[] } | undefined)?.data ?? [];
      if (method === "POST" && path === "/values:batchUpdate" && data.some((d) => d.range.startsWith(`'${TABS.clients}'`))) throw Object.assign(new Error("cut"), { status: 400 });
    };
    await expect(store.archive(["C-AAAA0001"])).rejects.toThrow();
    sheet.hooks.before = undefined;
    expect(liveIds(ARCHIVE_TABS.clients, "clients")).toEqual(["C-AAAA0001"]);
    expect(liveIds(TABS.clients, "clients")).toContain("C-AAAA0001");
    // Active wins: not shown in the archive search.
    expect((await store.searchArchive("amine")).clients).toHaveLength(0);
    expect(await store.archive(["C-AAAA0001"])).toBe(1);
    expect(idsOf(ARCHIVE_TABS.clients)).toEqual(["C-AAAA0001"]);
    expect(deleted(TABS.clients, "clients")).toEqual(["C-AAAA0001"]);
  });

  it("archive and restore at the same time: one after the other, the customer exists once", async () => {
    seed(paidUp(), { archive: { ...emptyLedger(), clients: [client("C-CCCC0001", "Omar")], purchases: [purchase("S-CCCC0001", "C-CCCC0001", 10)], payments: [payment("P-CCCC0001", "C-CCCC0001", 10)] } });
    await Promise.all([store.archive(["C-AAAA0001"]), store.restore("C-CCCC0001"), store.restore("C-AAAA0001")]);
    for (const id of ["C-AAAA0001", "C-CCCC0001"]) {
      const live = [...liveIds(TABS.clients, "clients"), ...liveIds(ARCHIVE_TABS.clients, "clients")].filter((x) => x === id);
      expect(live).toHaveLength(1);
    }
    // No id twice in a tab.
    for (const t of [TABS.clients, ARCHIVE_TABS.clients, TABS.purchases, ARCHIVE_TABS.purchases]) expect(new Set(idsOf(t)).size).toBe(idsOf(t).length);
  });
});

describe("cleanup of old tombstones", () => {
  it("removes only rows deleted before the retention period; others keep their data and later updates hit the right rows", async () => {
    seed({ ...emptyLedger(), clients: [client("C-AAAA0001", "A"), client("C-BBBB0001", "B"), client("C-CCCC0001", "C"), client("C-DDDD0001", "D")] });
    const t = sheet.tabs.get(TABS.clients)!;
    const col = tombstoneCol("clients");
    t.rows[1][col] = "2026-01-01T00:00:00.000Z"; // A: old
    t.rows[3][col] = "2026-06-01T00:00:00.000Z"; // C: recent
    t.rows[4][col] = "by hand"; // D: not a date: kept
    const removed = await store.cleanupTombstones(new Date("2026-07-01T00:00:00Z"), 90);
    expect(removed).toEqual({ [TABS.clients]: 1 });
    expect(idsOf(TABS.clients)).toEqual(["C-BBBB0001", "C-CCCC0001", "C-DDDD0001"]);
    expect(liveIds(TABS.clients, "clients")).toEqual(["C-BBBB0001"]);
    const b = (await store.loadLedger()).clients[0];
    await store.sync([op({ type: "client.update", id: "C-BBBB0001", base: b.updatedAt, patch: { name: "B2" } })]);
    expect(body(TABS.clients).map((r) => [r[0], r[1]])).toEqual([["C-BBBB0001", "B2"], ["C-CCCC0001", "C"], ["C-DDDD0001", "D"]]);
  });
});

describe("the sheet's widest tab still fits the read range (A–Z)", () => {
  it("every tab with «ممسوح» has at most 26 columns", () => {
    for (const k of Object.keys(TABS) as TableKey[]) expect(sheetHeader(k).length).toBeLessThanOrEqual(26);
    // And no row written by the app is longer than its data columns (it would run into «ممسوح»).
    const rows = ledgerToRows({ ...emptyLedger(), clients: [client("C-AAAA0001", "A", { phones: ["0700000000"], type: 1 })] });
    for (const r of rows.clients.values()) expect(r.length).toBeLessThanOrEqual(HEADERS.clients.length);
  });
});
