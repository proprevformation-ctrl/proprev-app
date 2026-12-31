import { moi, peutEcrire } from "@/lib/auth";
import { lireFiche, type Envoi } from "@/lib/registres/moteur";
import { pdfFiche } from "@/lib/registres/pdf";
import { supabaseServeur } from "@/lib/supabase/server";
import { pdf, refus } from "../../../qualiopi/garde";

export async function GET(_: Request, ctx: RouteContext<"/registres/[id]/pdf">) {
  if (!peutEcrire((await moi()).role, "tout")) return refus("Réservé à la direction et à la gestion.", 403);
  const { id } = await ctx.params, sb = await supabaseServeur(), f = await lireFiche(sb, id);
  if (!f) return refus("Fiche introuvable.", 404);
  const [{ data: envois }, { data: pieces }] = await Promise.all([sb.from("envois_registre").select("*").eq("fiche_id", id).order("quand"), sb.from("pieces_registre").select("nom, created_at").eq("fiche_id", id).order("created_at")]);
  return pdf(await pdfFiche(f, (envois ?? []) as Envoi[], pieces ?? []), `${f.reference}.pdf`);
}
