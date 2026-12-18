// Which customers the الكريدي list shows: the chosen chip (scope), the search box
// and the فلتر options. Pure, shared by Dashboard.tsx (the list and the «شوف الكل»
// hint) and the tests.

import { clientMatcher, normalizeSearchText } from "./format";
import { clientPhones, type ClientSummary } from "./ledger";
import { addDays, type DueStatus } from "./sheet-logic";

/** Where to search: people who owe (default, fastest), paid, everyone, or the archive. */
export type Scope = "owing" | DueStatus | "paid-up" | "all" | "archive";

/** The فلتر options besides the chip (empty = not used). Amounts as typed. */
export interface ClientFilters {
  from: string;
  to: string;
  minDebt: string;
  maxDebt: string;
}

/** A brand-new account (nothing bought yet) still shows under «عليهم الكريدي» this many days. */
export const NEW_CLIENT_DAYS = 7;

/** One customer ready for the search: the name normalized once, all their numbers. */
export interface SearchEntry {
  summary: ClientSummary;
  name: string;
  phones: string[];
}

/** Built once per change of the data (not per letter typed): the normalized names are the slow part. */
export function searchIndex(summaries: ClientSummary[]): SearchEntry[] {
  return summaries.map((s) => ({ summary: s, name: normalizeSearchText(s.client.name), phones: clientPhones(s.client) }));
}

/** Is this customer under this chip? */
export function inScope(s: ClientSummary, scope: Scope, today: string): boolean {
  switch (scope) {
    case "owing":
      // Owes money, or was just added and hasn't bought anything yet (saved with «لا، من بعد»):
      // otherwise a customer added a minute ago can't be found under the first chip.
      return s.remaining > 0 || (s.purchases.length === 0 && s.client.createdAt.slice(0, 10) >= addDays(today, -NEW_CLIENT_DAYS));
    case "paid-up":
      return s.remaining <= 0;
    case "all":
    case "archive":
      return true;
    default:
      return s.status === scope;
  }
}

/** The فلتر options (next payment date, amount left). */
function passesFilters(s: ClientSummary, f: ClientFilters): boolean {
  const min = f.minDebt ? Number(f.minDebt) : -Infinity;
  const max = f.maxDebt ? Number(f.maxDebt) : Infinity;
  if (f.from && (!s.client.nextDueDate || s.client.nextDueDate < f.from)) return false;
  if (f.to && (!s.client.nextDueDate || s.client.nextDueDate > f.to)) return false;
  return s.remaining >= min && s.remaining <= max;
}

/** The customers to list (in the data's order; Dashboard.tsx sorts them). */
export function filterClients(index: SearchEntry[], query: string, scope: Scope, filters: ClientFilters, today: string): ClientSummary[] {
  const matches = clientMatcher(query);
  const out: ClientSummary[] = [];
  for (const e of index) {
    if (inScope(e.summary, scope, today) && matches(e.name, e.phones) && passesFilters(e.summary, filters)) out.push(e.summary);
  }
  return out;
}

/**
 * How many customers the search finds under the chosen chip and under «الكل» (same
 * فلتر options). `inScope === 0 && inAll > 0` → the «شوف الكل» hint.
 */
export function searchCounts(index: SearchEntry[], query: string, scope: Scope, filters: ClientFilters, today: string): { inScope: number; inAll: number } {
  const matches = clientMatcher(query);
  let inChip = 0;
  let inAll = 0;
  for (const e of index) {
    if (!matches(e.name, e.phones) || !passesFilters(e.summary, filters)) continue;
    inAll++;
    if (inScope(e.summary, scope, today)) inChip++;
  }
  return { inScope: inChip, inAll };
}
