import { lireElection, procesVerbal } from "@/lib/deleguesServeur";
import { garde, pdf } from "../../../../qualiopi/garde";

/** Projet de procès-verbal, à lire avant de le faire signer. */
export async function GET(req: Request, ctx: RouteContext<"/sessions/[id]/delegues/pv">) {
  const { id } = await ctx.params, sb = await garde(), e = await lireElection(sb, new URL(req.url).searchParams.get("election") ?? "").catch(() => null);
  if (!e || e.session_id !== id || !["terminee", "carence"].includes(e.statut)) return new Response("Procès-verbal indisponible.", { status: 404 });
  const pv = await procesVerbal(sb, e);
  return pdf(pv.octets, `${pv.titre} (projet)`);
}
