import { describe, expect, it } from "vitest";
import { emptyLedger, summarize, summarizeClient, type Ledger } from "./ledger";

/** Customers with purchases and payments in random order (some without any). */
function mixed(n: number, seed = 7): Ledger {
  let x = seed;
  const rnd = () => ((x = (x * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const l = emptyLedger();
  const T = "2026-01-01T10:00:00.000Z";
  const day = () => `2026-${String(1 + Math.floor(rnd() * 12)).padStart(2, "0")}-${String(1 + Math.floor(rnd() * 28)).padStart(2, "0")}`;
  for (let i = 0; i < n; i++) {
    l.clients.push({ id: `C-T${String(i).padStart(5, "0")}`, name: `زبون ${i}`, phone: "", installment: 100, period: "شهر", nextDueDate: rnd() < 0.8 ? day() : "", notes: "", createdAt: T, updatedAt: T });
  }
  for (let k = 0; k < n * 3; k++) {
    const c = l.clients[Math.floor(rnd() * n)].id;
    l.purchases.push({ id: `S-T${k}`, clientId: c, date: day(), item: `سلعة ${k}`, price: 100 + Math.floor(rnd() * 3000), notes: "", createdAt: `${day()}T09:00:00Z`, updatedAt: T });
  }
  for (let k = 0; k < n * 8; k++) {
    const c = l.clients[Math.floor(rnd() * n)].id;
    const own = l.purchases.filter((p) => p.clientId === c);
    l.payments.push({
      id: `P-T${k}`, clientId: c, purchaseId: own.length && rnd() < 0.6 ? own[Math.floor(rnd() * own.length)].id : "",
      date: day(), time: "10:00", amount: 50 + Math.floor(rnd() * 500), kind: rnd() < 0.2 ? "تسبيق" : "دفعة", notes: "", createdAt: `${day()}T10:00:00Z`, updatedAt: T,
    });
  }
  return l;
}

describe("all accounts at once", () => {
  it("gives exactly what each account computed alone gives", () => {
    const l = mixed(300);
    expect(summarize(l, "2026-12-18")).toEqual(l.clients.map((c) => summarizeClient(l, c, "2026-12-18")));
  });
  it("stays fast with 2000 customers and 22 000 purchases and payments", () => {
    const l = mixed(2000);
    const t = performance.now();
    summarize(l, "2026-12-18");
    // Searching the whole list for each customer took ~0.7 s here; grouping once takes a few tens of ms.
    expect(performance.now() - t).toBeLessThan(400);
  });
});
