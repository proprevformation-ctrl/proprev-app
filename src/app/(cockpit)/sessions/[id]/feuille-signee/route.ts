import { moi } from "@/lib/auth";
import { feuillesSignees } from "@/lib/feuilleSignee";
import { supabaseServeur } from "@/lib/supabase/server";

/** Télécharge les feuilles d'émargement des demi-journées clôturées, avec les signatures. */
export async function GET(request: Request, ctx: RouteContext<"/sessions/[id]/feuille-signee">) {
  if ((await moi()).role === "commercial") return new Response("Réservé à la direction, à la gestion et aux formateurs.", { status: 403 });
  const { id } = await ctx.params, q = new URL(request.url).searchParams;
  const jour = (n: string) => { const v = q.get(n) ?? ""; return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined; };
  const du = jour("du"), au = jour("au"), pdf = await feuillesSignees(await supabaseServeur(), id, du, au);
  if (!pdf) return new Response("Aucune demi-journée clôturée sur cette période. La feuille signée se télécharge après la clôture.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  const nom = ["emargement-signe", ...new Set([du, au].filter(Boolean))].join("_");
  return new Response(Buffer.from(pdf), { headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="${nom}.pdf"`, "cache-control": "private, no-store" } });
}
