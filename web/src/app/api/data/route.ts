import { handleError } from "@/lib/api";
import { ledgerFor, requireUser } from "@/lib/access";
import { env, watiConfigured } from "@/lib/env";
import { loadLedger, needsSetup } from "@/lib/store";
import { todayISO } from "@/lib/sheet-logic";
import { APP_VERSION } from "@/lib/app-version";
import { ledgerHash } from "@/lib/ledger-hash";

export const dynamic = "force-dynamic";

/**
 * The whole active ledger (archived customers are not included). `?have=<hash>`:
 * the fingerprint of the phone's copy; when the data is the same, the answer is
 * `unchanged: true` without the ledger (see lib/ledger-hash.ts).
 */
export async function GET(request: Request) {
  const me = await requireUser();
  if (me instanceof Response) return me;
  try {
    if (await needsSetup()) return Response.json({ needsSetup: true, today: todayISO(), me });
    const json = JSON.stringify(ledgerFor(me, await loadLedger()));
    // What this account may see depends on who it is: the fingerprint includes it.
    const hash = ledgerHash(json, `${me.id}:${me.role}:${me.seeCost ? 1 : 0}:${me.clientScope ?? ""}:${me.services.join(",")}`);
    const unchanged = new URL(request.url).searchParams.get("have") === hash;
    // devReset: DEV ONLY, shows the «مسح جميع المعلومات» button.
    const rest = JSON.stringify({
      today: todayISO(),
      me,
      watiConfigured: watiConfigured(),
      devReset: env.allowDataReset() && me.role === "owner",
      version: APP_VERSION,
      hash,
      ...(unchanged ? { unchanged: true } : {}),
    });
    // The ledger is already JSON text: put it in as is rather than parse and stringify it again.
    const body = unchanged ? rest : `{"ledger":${json},${rest.slice(1)}`;
    return new Response(body, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  } catch (e) {
    return handleError(e);
  }
}
