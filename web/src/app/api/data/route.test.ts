import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyLedger, type Ledger } from "@/lib/ledger";

// The route's server parts are replaced: who is logged in, and what the sheet holds.
let sheet: Ledger = emptyLedger();
vi.mock("server-only", () => ({}));
vi.mock("@/lib/access", () => ({
  requireUser: async () => ({ id: "owner", name: "المالك", role: "owner", services: [], seeCost: true }),
  ledgerFor: (_me: unknown, l: Ledger) => l,
}));
vi.mock("@/lib/store", () => ({ needsSetup: async () => false, loadLedger: async () => sheet }));
vi.mock("@/lib/env", () => ({ env: { allowDataReset: () => false }, watiConfigured: () => false }));

const { GET } = await import("./route");
const call = async (have?: string) => (await GET(new Request(`http://x/api/data${have ? `?have=${have}` : ""}`))).json();

describe("/api/data only sends the ledger when it changed", () => {
  beforeEach(() => {
    sheet = { ...emptyLedger(), clients: [{ id: "C-AAAA0001", name: "فاطمة", phone: "", installment: 0, period: "", nextDueDate: "", notes: "", createdAt: "", updatedAt: "" }] };
  });
  it("first the whole ledger and its fingerprint, then «unchanged» without it", async () => {
    const first = await call();
    expect(first.ledger.clients).toHaveLength(1);
    expect(first.hash).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(first.unchanged).toBeUndefined();
    const again = await call(first.hash);
    expect(again).toMatchObject({ unchanged: true, hash: first.hash, me: { id: "owner" } });
    expect(again.ledger).toBeUndefined();
  });
  it("a change in the sheet, or an unknown fingerprint: the whole ledger again", async () => {
    const first = await call();
    sheet = { ...sheet, clients: [{ ...sheet.clients[0], name: "فاطمة الزهراء" }] };
    const changed = await call(first.hash);
    expect(changed.unchanged).toBeUndefined();
    expect(changed.ledger.clients[0].name).toBe("فاطمة الزهراء");
    expect(changed.hash).not.toBe(first.hash);
    expect((await call("old")).ledger.clients).toHaveLength(1);
  });
});
