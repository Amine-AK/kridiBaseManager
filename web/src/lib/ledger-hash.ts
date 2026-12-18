import { createHash } from "node:crypto";

// A short fingerprint of the data an account receives. The phone sends back the
// one of its copy (`/api/data?have=…`): if the sheet hasn't changed, the server
// answers «unchanged» instead of the whole ledger, and the phone keeps its copy
// as it is (nothing to download, nothing to recompute).

/** The fingerprint of `json` (the ledger as sent) for this account. */
export function ledgerHash(json: string, account: string): string {
  return createHash("sha256").update(account).update("\n").update(json).digest("base64url").slice(0, 22);
}
