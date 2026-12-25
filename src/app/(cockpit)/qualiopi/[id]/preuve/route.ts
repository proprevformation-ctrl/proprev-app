import { moi, peutEcrire } from "@/lib/auth";
import { pdfPreuve } from "@/lib/qualiopi/pdf";
import { contenu, lireDocument } from "@/lib/qualiopi/suivi";
import { supabaseServeur } from "@/lib/supabase/server";
import { pdf, refus } from "../../garde";

export async function GET(_: Request, ctx: RouteContext<"/qualiopi/[id]/preuve">) {
  if (!peutEcrire((await moi()).role, "tout")) return refus("Réservé à la direction et à la gestion.", 403);
  const { id } = await ctx.params, sb = await supabaseServeur(), d = await lireDocument(sb, id);
  const { data } = d ? await sb.from("envois_qualiopi").select("*").eq("document_id", id).order("quand") : { data: null };
  if (!d || !data?.length) return refus("Aucun mail envoyé pour ce document.", 404);
  return pdf(await pdfPreuve(d.titre, (await contenu(sb, d)).pied, data, d.participants_qualiopi), "preuve-envoi.pdf");
}
