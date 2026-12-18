import "server-only";
import { env } from "./env";
import { applyOp, clientPhones, emptyLedger, summarize, type Ledger, type LedgerOp, type OpResult } from "./ledger";
import {
  ARCHIVE_TABS,
  DEFAULT_CATEGORIES,
  ledgerToRows,
  migrateOldRows,
  rowsToLedger,
  sameRow,
  SchemaError,
  sheetHeader,
  SHOP_KEYS,
  TABS,
  TOMBSTONE_TITLE,
  tombstoneCol,
  type TableKey,
} from "./ledger-sheet";
import { matchesClient } from "./format";
import { withSheetLock } from "./lock";
import { appendRows, columnLetter, deleteRows, ensureTabs, findTab, listTabs, readHeaders, readIdsAndTombstones, readTables, updateRows, type Cell } from "./sheets";
import { todayISO } from "./sheet-logic";

// Every function here that writes to the sheet takes the sheet lock (lib/lock.ts) and
// then calls an unlocked "…Locked" function; inside a lock only those are called (the
// lock is not re-entrant). Records are never removed from a row during normal use:
// a deletion writes the time in the tab's last column «ممسوح» (a tombstone), so row
// numbers stay right; `cleanupTombstones` removes old ones, also under the lock.

const KEYS = Object.keys(TABS) as TableKey[];
const ARCHIVE_KEYS = Object.keys(ARCHIVE_TABS) as (keyof typeof ARCHIVE_TABS)[];

export async function needsSetup(): Promise<boolean> {
  return !(await findTab(TABS.clients, true));
}

/** A tab of the sheet that holds ledger records: its title and the table it is laid out as. */
interface Target {
  title: string;
  key: TableKey;
}

const ACTIVE: Target[] = KEYS.map((k) => ({ title: TABS[k], key: k }));
const ARCHIVED: Target[] = ARCHIVE_KEYS.map((k) => ({ title: ARCHIVE_TABS[k], key: k }));

let headersChecked = false;

/** What the sheet's layout lacks: tabs to create, header rows to fix (row 1 only). Reads only. */
async function schemaFixes(refresh = false): Promise<{ missing: (typeof SHOP_KEYS)[number][]; headers: { target: Target; header: string[] }[] }> {
  const have = new Set((await listTabs(refresh)).map((t) => t.title));
  const missing = SHOP_KEYS.filter((k) => !have.has(TABS[k]));
  if (headersChecked) return { missing, headers: [] };
  // Tabs made by an older version: add the column titles that came later (e.g. «الأيقونة»
  // in الفئات, «ممسوح» everywhere). Live and archived tabs.
  const tabs = [...ACTIVE, ...ARCHIVED].filter((t) => have.has(t.title));
  const rows = await readHeaders(tabs.map((t) => t.title));
  const headers = tabs.map((t) => ({ target: t, header: sheetHeader(t.key) })).filter((x) => x.header.some((h, i) => rows[x.target.title]?.[i] !== h));
  return { missing, headers };
}

/**
 * Create the missing tabs (with the default product families) and fix header rows.
 * Under the lock only. Only row 1 is rewritten: the records themselves are not touched.
 */
async function ensureShopTabsLocked(): Promise<void> {
  // The cached tab list is enough: ensureTabs checks again (fresh) before creating anything.
  const { missing, headers } = await schemaFixes();
  if (headers.length) {
    // The first time «ممسوح» is added, its column must be empty: a value typed there by
    // hand would make its row look deleted. Refuse rather than hide data.
    const current = await readHeaders(headers.map((h) => h.target.title));
    const fresh = headers.filter((h) => current[h.target.title]?.[tombstoneCol(h.target.key)] !== TOMBSTONE_TITLE);
    if (fresh.length) {
      const cols = await readTables(fresh.map((h) => h.target.title));
      for (const h of fresh) {
        const c = tombstoneCol(h.target.key);
        if (String(current[h.target.title]?.[c] ?? "").trim() || cols[h.target.title].some((r) => String(r[c] ?? "").trim())) {
          throw new SchemaError(h.target.title, columnLetter(c));
        }
      }
    }
    await updateRows(headers.map((h) => ({ title: h.target.title, row: 1, values: h.header as Cell[] })));
  }
  headersChecked = true;
  if (!missing.length) return;
  await ensureTabs(missing.map((k) => ({ title: TABS[k], header: sheetHeader(k) })));
  if (missing.includes("categories")) {
    const rows = ledgerToRows({ ...emptyLedger(), categories: DEFAULT_CATEGORIES }).categories;
    await appendRows(TABS.categories, [...rows.values()]);
  }
}

async function readLedger(): Promise<Ledger> {
  const tables = await readTables(KEYS.map((k) => TABS[k]));
  return rowsToLedger(Object.fromEntries(KEYS.map((k) => [k, tables[TABS[k]]])) as Record<TableKey, unknown[][]>);
}

/** The ledger, for a function that already holds the lock (may fix the layout first). */
async function loadLedgerLocked(): Promise<Ledger> {
  await ensureShopTabsLocked();
  return readLedger();
}

/**
 * The whole active ledger, in one request. Read path (no lock), except when the
 * sheet's layout must be fixed first: that write takes the lock.
 */
export async function loadLedger(): Promise<Ledger> {
  const fixes = await schemaFixes();
  if (fixes.missing.length || fixes.headers.length) await withSheetLock("schema", ensureShopTabsLocked);
  else headersChecked = true;
  return readLedger();
}

// ---------------------------------------------------------------- writing records by id

/** Where each id is in a tab: its live row, and a deleted row it could be brought back in. */
interface RowMap {
  live: Map<string, number>;
  dead: Map<string, number>;
}

async function rowMaps(targets: Target[]): Promise<Record<string, RowMap>> {
  const cols = await readIdsAndTombstones(targets.map((t) => ({ title: t.title, tombstoneCol: tombstoneCol(t.key) })));
  return Object.fromEntries(
    targets.map((t) => {
      const live = new Map<string, number>();
      const dead = new Map<string, number>();
      cols[t.title].forEach(({ id, deleted }, i) => {
        if (!id) return;
        // A live row always wins over a deleted copy of the same id (e.g. archived, then restored).
        if (!deleted) !live.has(id) && live.set(id, i + 2);
        else dead.set(id, i + 2);
      });
      return [t.title, { live, dead }];
    }),
  );
}

/** What to write to one tab: records to put (add or overwrite) and ids to mark deleted. */
interface TabWrite {
  target: Target;
  put: Map<string, Cell[]>;
  remove: Set<string>;
}

/**
 * Write records by id, under the lock, with row numbers read here (they can't move: nothing
 * removes rows while the lock is held). A record put goes to its live row, else back into a
 * deleted row of the same id («ممسوح» emptied), else at the end. A removed record gets
 * `deletedAt` in «ممسوح»; one already deleted or never written is left alone.
 * One request for every changed row and tombstone, then one append per tab.
 */
async function writeById(writes: TabWrite[], deletedAt: string): Promise<void> {
  const busy = writes.filter((w) => w.put.size || w.remove.size);
  if (!busy.length) return;
  const maps = await rowMaps(busy.map((w) => w.target));
  const updates: { title: string; row: number; values: Cell[]; col?: number }[] = [];
  const appends: { title: string; rows: Cell[][] }[] = [];
  for (const w of busy) {
    const { live, dead } = maps[w.target.title];
    const col = tombstoneCol(w.target.key);
    const added: Cell[][] = [];
    for (const [id, values] of w.put) {
      const row = live.get(id);
      if (row) updates.push({ title: w.target.title, row, values });
      else if (dead.has(id)) {
        // Brought back: the whole row, «ممسوح» included (emptied).
        const full = [...values, ...Array(Math.max(0, col - values.length)).fill("")].slice(0, col);
        updates.push({ title: w.target.title, row: dead.get(id)!, values: [...full, ""] });
      } else added.push(values);
    }
    for (const id of w.remove) {
      const row = live.get(id);
      // Only the «ممسوح» cell: the record's data stays as it was.
      if (row) updates.push({ title: w.target.title, row, col, values: [deletedAt] });
    }
    if (added.length) appends.push({ title: w.target.title, rows: added });
  }
  await updateRows(updates);
  for (const a of appends) await appendRows(a.title, a.rows);
}

/**
 * Write the difference between two versions of the ledger: new records appended,
 * changed ones overwritten in their row, removed ones marked «ممسوح» (their row stays).
 * Under the lock (the caller holds it). About 2 + 1 per tab with new records requests.
 */
async function commit(before: Ledger, after: Ledger, at = new Date().toISOString()): Promise<void> {
  const today = todayISO();
  const old = ledgerToRows(before, today);
  const next = ledgerToRows(after, today);
  await writeById(
    ACTIVE.map((t) => {
      const put = new Map<string, Cell[]>();
      for (const [id, values] of next[t.key]) {
        const was = old[t.key].get(id);
        if (!was || !sameRow(was, values)) put.set(id, values);
      }
      const remove = new Set([...old[t.key].keys()].filter((id) => !next[t.key].has(id)));
      return { target: t, put, remove };
    }),
    at,
  );
}

export interface SyncResult {
  opId: string;
  result: OpResult;
  message?: string;
}

/**
 * Apply a batch of changes from a device, in order, and save them. `guard`
 * refuses a change (a message) or returns it as it should be saved.
 *
 * The lock is taken BEFORE reading: every op's `base` is checked against the sheet as it
 * is now, so two devices changing the same record can't both succeed (the second gets
 * `conflict`). Throws LockBusyError (→ 503, the phone retries) when another save runs.
 */
export function sync(ops: LedgerOp[], guard?: (op: LedgerOp, ledger: Ledger) => LedgerOp | string): Promise<SyncResult[]> {
  return withSheetLock("sync", () => syncLocked(ops, guard));
}

async function syncLocked(ops: LedgerOp[], guard?: (op: LedgerOp, ledger: Ledger) => LedgerOp | string): Promise<SyncResult[]> {
  const before = await loadLedgerLocked();
  let ledger = before;
  const results: SyncResult[] = [];
  for (const raw of ops) {
    const op = guard ? guard(raw, ledger) : raw;
    if (typeof op === "string") {
      results.push({ opId: raw.opId, result: "invalid", message: op });
      continue;
    }
    const r = applyOp(ledger, op);
    ledger = r.ledger;
    results.push({ opId: op.opId, result: r.result, message: r.message });
  }
  if (results.some((r) => r.result === "ok")) await commit(before, ledger);
  return results;
}

// ---------------------------------------------------------------- setup

/** Create the tabs and move the customers of the old "Feuille 1" into them. */
export function setup(): Promise<{ clients: number; purchases: number; payments: number }> {
  return withSheetLock("setup", setupLocked);
}

async function setupLocked(): Promise<{ clients: number; purchases: number; payments: number }> {
  // Checked again under the lock: two owners pressing the button at once set it up once.
  if (!(await needsSetup())) throw new Error("already set up");
  let migrated: Ledger = emptyLedger();
  const oldTab = await findTab(env.sheetName());
  if (oldTab) {
    const rows = (await readTables([oldTab.title], true))[oldTab.title];
    migrated = migrateOldRows(rows);
  }
  await ensureTabs([
    ...KEYS.map((k) => ({ title: TABS[k], header: sheetHeader(k) })),
    ...ARCHIVE_KEYS.map((k) => ({ title: ARCHIVE_TABS[k], header: sheetHeader(k) })),
  ]);
  const rows = ledgerToRows({ ...migrated, categories: DEFAULT_CATEGORIES });
  for (const k of KEYS) await appendRows(TABS[k], [...rows[k].values()]);
  return { clients: migrated.clients.length, purchases: migrated.purchases.length, payments: migrated.payments.length };
}

// ---------------------------------------------------------------- archive

type ArchiveKey = keyof typeof ARCHIVE_TABS;

/** The rows of the archived tables only (clients, purchases, payments). */
const archiveRows = (l: Ledger, today?: string) => {
  const rows = ledgerToRows(l, today);
  return Object.fromEntries(ARCHIVE_KEYS.map((k) => [k, rows[k]])) as Record<ArchiveKey, Map<string, Cell[]>>;
};

/**
 * Move customers who finished paying more than 3 months ago (or the given
 * ones, if fully paid) to the archive tabs, with their purchases and payments.
 * `onlySpecial`: an account following only the special customers archives only those.
 *
 * Under the lock: copy to the archive first (by id: no duplicate, a deleted copy is
 * brought back), then mark the active rows «ممسوح». Interrupted between the two, the
 * customer is in both; the archive search hides an archived customer that is still
 * active, and archiving again finishes the job.
 */
export function archive(ids?: string[], onlySpecial = false): Promise<number> {
  return withSheetLock("archive", () => archiveLocked(ids, onlySpecial));
}

async function archiveLocked(ids: string[] | undefined, onlySpecial: boolean): Promise<number> {
  const ledger = await loadLedgerLocked();
  const today = todayISO();
  const chosen = summarize(ledger, today)
    .filter((s) => !onlySpecial || s.client.type === 1)
    .filter((s) => (ids ? ids.includes(s.client.id) && s.remaining <= 0 : s.archivable))
    .map((s) => s.client.id);
  if (!chosen.length) return 0;
  const set = new Set(chosen);
  const moving: Ledger = {
    ...emptyLedger(),
    clients: ledger.clients.filter((c) => set.has(c.id)),
    purchases: ledger.purchases.filter((p) => set.has(p.clientId)),
    payments: ledger.payments.filter((p) => set.has(p.clientId)),
  };
  await ensureTabs(ARCHIVE_KEYS.map((k) => ({ title: ARCHIVE_TABS[k], header: sheetHeader(k) })));
  const rows = archiveRows(moving, today);
  await writeById(ARCHIVED.map((t) => ({ target: t, put: rows[t.key as ArchiveKey], remove: new Set<string>() })), new Date().toISOString());
  const remaining: Ledger = {
    ...ledger,
    clients: ledger.clients.filter((c) => !set.has(c.id)),
    purchases: ledger.purchases.filter((p) => !set.has(p.clientId)),
    payments: ledger.payments.filter((p) => !set.has(p.clientId)),
  };
  await commit(ledger, remaining);
  return chosen.length;
}

async function loadArchive(): Promise<Ledger> {
  if (!(await findTab(ARCHIVE_TABS.clients))) return emptyLedger();
  const tables = await readTables(ARCHIVE_KEYS.map((k) => ARCHIVE_TABS[k]));
  return rowsToLedger(Object.fromEntries(ARCHIVE_KEYS.map((k) => [k, tables[ARCHIVE_TABS[k]]])) as Record<ArchiveKey, unknown[][]>);
}

/** Ids of the customers in the active tab (not deleted). */
async function activeClientIds(): Promise<Set<string>> {
  const cols = await readIdsAndTombstones([{ title: TABS.clients, tombstoneCol: tombstoneCol("clients") }]);
  return new Set(cols[TABS.clients].filter((r) => r.id && !r.deleted).map((r) => r.id));
}

/** Archived customers whose name or phone matches (at most 50). */
export async function searchArchive(query: string, onlySpecial = false): Promise<Ledger> {
  const [ledger, active] = await Promise.all([loadArchive(), activeClientIds()]);
  // A customer both archived and active (an archive or restore cut short): the active one counts.
  const found = ledger.clients
    .filter((c) => !active.has(c.id) && (!onlySpecial || c.type === 1) && matchesClient(c.name, clientPhones(c), query))
    .slice(0, 50);
  const ids = new Set(found.map((c) => c.id));
  return {
    ...emptyLedger(),
    clients: found,
    purchases: ledger.purchases.filter((p) => ids.has(p.clientId)),
    payments: ledger.payments.filter((p) => ids.has(p.clientId)),
  };
}

/**
 * Bring an archived customer back to the active tabs (e.g. they buy again). Under the
 * lock: written to the active tabs by id (their old «ممسوح» row is brought back when it is
 * there, so no second row with the same id), then the archived rows are marked «ممسوح».
 */
export function restore(clientId: string, onlySpecial = false): Promise<boolean> {
  return withSheetLock("restore", () => restoreLocked(clientId, onlySpecial));
}

async function restoreLocked(clientId: string, onlySpecial: boolean): Promise<boolean> {
  await ensureShopTabsLocked();
  const ledger = await loadArchive();
  const client = ledger.clients.find((c) => c.id === clientId);
  if (!client || (onlySpecial && client.type !== 1)) return false;
  const moving: Ledger = {
    ...emptyLedger(),
    clients: [client],
    purchases: ledger.purchases.filter((p) => p.clientId === clientId),
    payments: ledger.payments.filter((p) => p.clientId === clientId),
  };
  const rows = archiveRows(moving);
  const at = new Date().toISOString();
  await writeById(
    ACTIVE.filter((t) => t.key in rows).map((t) => ({ target: t, put: rows[t.key as ArchiveKey], remove: new Set<string>() })),
    at,
  );
  await writeById(ARCHIVED.map((t) => ({ target: t, put: new Map(), remove: new Set(rows[t.key as ArchiveKey].keys()) })), at);
  return true;
}

// ---------------------------------------------------------------- cleanup of old tombstones

/**
 * Deleted rows are kept this long before `cleanupTombstones` removes them: long enough
 * for a phone that was offline for weeks to come back (its changes to a deleted record
 * are then refused as usual), short enough for the tabs not to fill up.
 */
export const TOMBSTONE_RETENTION_DAYS = 90;

/**
 * Remove, for real, the rows deleted more than `retentionDays` ago, in every ledger and
 * archive tab. Under the lock, with row numbers read under it, in one request (rows of a
 * tab bottom first). Live records are never touched; a «ممسوح» value that isn't a date
 * (typed by hand) is left alone. Run by hand or by a scheduled call, never on a read.
 */
export function cleanupTombstones(now = new Date(), retentionDays = TOMBSTONE_RETENTION_DAYS): Promise<Record<string, number>> {
  return withSheetLock("cleanup", async () => {
    const have = new Set((await listTabs(true)).map((t) => t.title));
    const targets = [...ACTIVE, ...ARCHIVED].filter((t) => have.has(t.title));
    const cols = await readIdsAndTombstones(targets.map((t) => ({ title: t.title, tombstoneCol: tombstoneCol(t.key) })));
    const limit = now.getTime() - retentionDays * 86_400_000;
    const deletes = targets.map((t) => ({
      title: t.title,
      rows: cols[t.title].flatMap(({ deleted }, i) => {
        const when = Date.parse(deleted);
        return deleted && Number.isFinite(when) && when < limit ? [i + 2] : [];
      }),
    }));
    await deleteRows(deletes);
    return Object.fromEntries(deletes.filter((d) => d.rows.length).map((d) => [d.title, d.rows.length]));
  });
}
