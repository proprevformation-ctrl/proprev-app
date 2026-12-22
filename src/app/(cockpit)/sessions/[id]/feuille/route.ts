import { moi } from "@/lib/auth";
import { feuilleEmargement } from "@/lib/pdfSession";
import { supabaseServeur } from "@/lib/supabase/server";

export async function GET(_: Request, ctx: RouteContext<"/sessions/[id]/feuille">) {
  if ((await moi()).role === "commercial") return new Response("Réservé à la direction, à la gestion et aux formateurs.", { status: 403 });
  const { id } = await ctx.params;
  const pdf = await feuilleEmargement(await supabaseServeur(), id);
  if (!pdf) return new Response("Session introuvable.", { status: 404 });
  return new Response(Buffer.from(pdf), { headers: { "content-type": "application/pdf", "content-disposition": 'inline; filename="emargement.pdf"', "cache-control": "private, no-store" } });
}
