// TESTS ONLY: an in-memory Google Sheets REST API (the calls lib/sheets.ts makes), plugged in
// as `fetch`. Values are kept as written (RAW), read back like Google does (trailing empty
// cells and rows dropped). `hooks.before` can delay or fail a request, to test concurrency
// and interrupted writes.

type Cell = string | number;

export interface FakeSheet {
  tabs: Map<string, { sheetId: number; rows: Cell[][] }>;
  requests: { method: string; path: string }[];
  hooks: { before?: (method: string, path: string, body: unknown) => Promise<void> | void };
  fetch: (input: string | URL, init?: RequestInit) => Promise<Response>;
  /** The whole tab, row 1 included (cells as stored). */
  rows: (title: string) => Cell[][];
  addTab: (title: string, rows: Cell[][]) => void;
}

const colIndex = (letters: string) => [...letters].reduce((n, c) => n * 26 + (c.charCodeAt(0) - 64), 0) - 1;

/** "'title'!B2:C" → title, first / last column (0-based), first / last row (1-based; Infinity = open). */
function parseRange(range: string) {
  const m = range.match(/^'((?:[^']|'')*)'!([A-Z]+)(\d*)(?::([A-Z]+)(\d*))?$/);
  if (!m) throw new Error(`bad range ${range}`);
  const title = m[1].replace(/''/g, "'");
  const c1 = colIndex(m[2]);
  const r1 = m[3] ? Number(m[3]) : 1;
  const c2 = m[4] ? colIndex(m[4]) : c1;
  const r2 = m[4] ? (m[5] ? Number(m[5]) : Infinity) : r1;
  return { title, c1, c2, r1, r2 };
}

const empty = (v: unknown) => v === undefined || v === null || v === "";

function trimRow(r: Cell[]): Cell[] {
  let n = r.length;
  while (n > 0 && empty(r[n - 1])) n--;
  return r.slice(0, n);
}

export function fakeSheet(): FakeSheet {
  const tabs = new Map<string, { sheetId: number; rows: Cell[][] }>();
  let nextId = 1;
  const requests: { method: string; path: string }[] = [];
  const hooks: FakeSheet["hooks"] = {};

  const tab = (title: string) => {
    const t = tabs.get(title);
    if (!t) throw Object.assign(new Error(`no tab ${title}`), { status: 400 });
    return t;
  };

  function read(range: string): Cell[][] {
    const { title, c1, c2, r1, r2 } = parseRange(range);
    const rows = tab(title).rows;
    const out: Cell[][] = [];
    for (let r = r1; r <= Math.min(r2, rows.length); r++) out.push(trimRow((rows[r - 1] ?? []).slice(c1, c2 + 1)));
    while (out.length && !out[out.length - 1].length) out.pop();
    return out;
  }

  function write(range: string, values: Cell[][]) {
    const { title, c1, r1 } = parseRange(range);
    const rows = tab(title).rows;
    values.forEach((vals, i) => {
      const r = r1 - 1 + i;
      while (rows.length <= r) rows.push([]);
      const row = rows[r];
      vals.forEach((v, j) => {
        while (row.length < c1 + j) row.push("");
        row[c1 + j] = v;
      });
    });
  }

  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

  async function handle(method: string, url: URL, body: Record<string, unknown> | undefined): Promise<Response> {
    const path = decodeURIComponent(url.pathname.replace(/^\/v4\/spreadsheets\/[^/:]+/, ""));
    requests.push({ method, path });
    await hooks.before?.(method, path, body);
    // Let other requests run in between, like a real network.
    await new Promise((r) => setTimeout(r, 1));
    if (method === "GET" && path === "") {
      return json({ sheets: [...tabs].map(([title, t]) => ({ properties: { sheetId: t.sheetId, title } })) });
    }
    if (method === "GET" && path === "/values:batchGet") {
      return json({ valueRanges: url.searchParams.getAll("ranges").map((r) => ({ range: r, values: read(r) })) });
    }
    if (method === "POST" && path === "/values:batchUpdate") {
      for (const d of (body!.data as { range: string; values: Cell[][] }[])) write(d.range, d.values);
      return json({});
    }
    if (method === "POST" && path === "/values:batchClear") {
      for (const r of body!.ranges as string[]) {
        const { title } = parseRange(r);
        const t = tab(title);
        t.rows = t.rows.slice(0, 1);
      }
      return json({});
    }
    const append = path.match(/^\/values\/(.+):append$/);
    if (method === "POST" && append) {
      const { title } = parseRange(append[1]);
      const t = tab(title);
      let last = t.rows.length;
      while (last > 0 && !trimRow(t.rows[last - 1]).length) last--;
      t.rows.splice(last, 0, ...(body!.values as Cell[][]).map((r) => [...r]));
      return json({});
    }
    if (method === "POST" && path === ":batchUpdate") {
      for (const req of body!.requests as Record<string, any>[]) {
        if (req.addSheet) tabs.set(req.addSheet.properties.title, { sheetId: nextId++, rows: [] });
        if (req.deleteDimension) {
          const { sheetId, startIndex, endIndex } = req.deleteDimension.range;
          const t = [...tabs.values()].find((x) => x.sheetId === sheetId)!;
          t.rows.splice(startIndex, endIndex - startIndex);
        }
      }
      return json({});
    }
    return json({ error: { message: `fake: ${method} ${path}` } }, 404);
  }

  return {
    tabs,
    requests,
    hooks,
    fetch: async (input, init) => {
      const url = new URL(String(input));
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      try {
        return await handle(init?.method ?? "GET", url, body);
      } catch (e) {
        const status = (e as { status?: number }).status ?? 500;
        return json({ error: { message: String((e as Error).message) } }, status);
      }
    },
    rows: (title) => tab(title).rows.map((r) => [...r]),
    addTab: (title, rows) => tabs.set(title, { sheetId: nextId++, rows: rows.map((r) => [...r]) }),
  };
}
