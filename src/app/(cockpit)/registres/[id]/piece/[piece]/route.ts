import { moi, peutEcrire } from "@/lib/auth";
import { supabaseServeur } from "@/lib/supabase/server";
import { refus, versFichier } from "../../../../qualiopi/garde";

/** La base dit si la personne connectée a le droit de voir cette pièce. */
export async function GET(_: Request, ctx: RouteContext<"/registres/[id]/piece/[piece]">) {
  if (!peutEcrire((await moi()).role, "tout")) return refus("Réservé à la direction et à la gestion.", 403);
  const { id, piece } = await ctx.params, { data } = await (await supabaseServeur()).from("pieces_registre").select("fichier").eq("id", piece).eq("fiche_id", id).maybeSingle();
  return versFichier(data?.fichier);
}
