import { describe, expect, it } from "vitest";
import { ledgerHash } from "./ledger-hash";

describe("fingerprint of the data sent to a phone", () => {
  it("same data, same account → same fingerprint; anything else changes it", () => {
    const a = ledgerHash('{"clients":[1]}', "owner:owner:1");
    expect(ledgerHash('{"clients":[1]}', "owner:owner:1")).toBe(a);
    expect(ledgerHash('{"clients":[2]}', "owner:owner:1")).not.toBe(a);
    expect(ledgerHash('{"clients":[1]}', "U-2:seller:0")).not.toBe(a);
    expect(a).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });
});
