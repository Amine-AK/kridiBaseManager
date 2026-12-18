import { describe, expect, it } from "vitest";
import { filterClients, inScope, searchCounts, searchIndex, type Scope } from "./client-search";
import { clientPhones, emptyLedger, summarize, type Client, type Ledger } from "./ledger";
import { matchesClient } from "./format";
import { addDays } from "./sheet-logic";

const TODAY = "2026-12-18";
const NO_FILTERS = { from: "", to: "", minDebt: "", maxDebt: "" };

function client(id: string, name: string, createdDay: string, over: Partial<Client> = {}): Client {
  return { id, name, phone: "0661234567", installment: 0, period: "شهر", nextDueDate: "", notes: "", createdAt: `${createdDay}T10:00:00.000Z`, updatedAt: `${createdDay}T10:00:00.000Z`, ...over };
}

function ledger(): Ledger {
  const l = emptyLedger();
  const T = "2026-01-01T10:00:00.000Z";
  l.clients.push(
    client("C-NEW00001", "فاطمه الجديدة", addDays(TODAY, -2)), // added 2 days ago, nothing bought
    client("C-OLD00001", "فاطمة القديمة", addDays(TODAY, -30)), // added a month ago, nothing bought
    client("C-OWE00001", "أحمد", "2026-01-01", { nextDueDate: "2026-12-01" }), // owes, late
    client("C-PAID0001", "مصطفى", "2026-01-01"), // bought and paid everything
  );
  l.purchases.push(
    { id: "S-OWE00001", clientId: "C-OWE00001", date: "2026-01-02", item: "تلاجة", price: 3000, notes: "", createdAt: T, updatedAt: T },
    { id: "S-PAID0001", clientId: "C-PAID0001", date: "2026-01-02", item: "تلفزة", price: 1000, notes: "", createdAt: T, updatedAt: T },
  );
  l.payments.push({ id: "P-PAID0001", clientId: "C-PAID0001", purchaseId: "", date: "2026-01-03", time: "10:00", amount: 1000, kind: "دفعة", notes: "", createdAt: T, updatedAt: T });
  return l;
}

const ids = (scope: Scope, query = "") => filterClients(searchIndex(summarize(ledger(), TODAY)), query, scope, NO_FILTERS, TODAY).map((s) => s.client.id);

/** The rules as they were before this change (Dashboard.tsx `visible`), to compare with. */
function before(scope: Scope, query: string): string[] {
  return summarize(ledger(), TODAY)
    .filter((s) => {
      if (scope === "owing" && s.remaining <= 0) return false;
      if (scope === "paid-up" && s.remaining > 0) return false;
      if (!["owing", "paid-up", "all", "archive"].includes(scope) && s.status !== scope) return false;
      return matchesClient(s.client.name, clientPhones(s.client), query);
    })
    .map((s) => s.client.id);
}

describe("customers under «عليهم الكريدي»", () => {
  it("a customer added in the last 7 days with nothing bought is there; older ones are not", () => {
    expect(ids("owing")).toEqual(["C-NEW00001", "C-OWE00001"]);
    expect(ids("owing", "فاطمة")).toEqual(["C-NEW00001"]);
    const s = summarize(ledger(), TODAY);
    expect(inScope(s[1], "owing", TODAY)).toBe(false);
    // Exactly 7 days ago still counts, 8 days ago doesn't.
    expect(inScope({ ...s[0], client: { ...s[0].client, createdAt: `${addDays(TODAY, -7)}T10:00:00Z` } }, "owing", TODAY)).toBe(true);
    expect(inScope({ ...s[0], client: { ...s[0].client, createdAt: `${addDays(TODAY, -8)}T10:00:00Z` } }, "owing", TODAY)).toBe(false);
  });
  it("a paid-up customer is not (they bought and paid)", () => {
    expect(ids("owing", "مصطفي")).toEqual([]);
  });
});

describe("the «شوف الكل» hint", () => {
  it("nothing under the chip but some under «الكل»", () => {
    const index = searchIndex(summarize(ledger(), TODAY));
    expect(searchCounts(index, "مصطفي", "owing", NO_FILTERS, TODAY)).toEqual({ inScope: 0, inAll: 1 });
    expect(searchCounts(index, "قديمه", "owing", NO_FILTERS, TODAY)).toEqual({ inScope: 0, inAll: 1 });
    expect(searchCounts(index, "احمد", "owing", NO_FILTERS, TODAY)).toEqual({ inScope: 1, inAll: 1 });
    expect(searchCounts(index, "خديجة", "owing", NO_FILTERS, TODAY)).toEqual({ inScope: 0, inAll: 0 });
  });
  it("the فلتر options count on both sides", () => {
    const index = searchIndex(summarize(ledger(), TODAY));
    expect(searchCounts(index, "مصطفى", "owing", { ...NO_FILTERS, minDebt: "500" }, TODAY)).toEqual({ inScope: 0, inAll: 0 });
  });
});

describe("other chips behave as before", () => {
  it.each(["paid-up", "all", "overdue", "today", "tomorrow", "upcoming", "nodate"] as Scope[])("%s", (scope) => {
    for (const q of ["", "a", "مصطفى", "0661"]) expect(ids(scope, q)).toEqual(before(scope, q));
  });
});

describe("speed", () => {
  it("2000 customers, a 3-letter query: under 10 ms once the index is built", () => {
    const l = emptyLedger();
    const names = ["فاطمة الزهراء", "براهيم من طرف حسان", "دنيا", "أمين", "مجيد من طرف حسان نسيب", "حبيبة", "سعاد من طرف فوزية"];
    for (let i = 0; i < 2000; i++) l.clients.push(client(`C-T${String(i).padStart(5, "0")}`, `${names[i % names.length]} ${i}`, "2026-01-01", { phone: `06${10000000 + i}`, phones: [`07${20000000 + i}`] }));
    const index = searchIndex(summarize(l, TODAY));
    filterClients(index, "فاط", "all", NO_FILTERS, TODAY); // warm up
    const t = performance.now();
    const found = filterClients(index, "فاط", "all", NO_FILTERS, TODAY);
    searchCounts(index, "فاط", "owing", NO_FILTERS, TODAY);
    const ms = performance.now() - t;
    expect(found.length).toBeGreaterThan(200);
    expect(ms).toBeLessThan(10);
  });
});
