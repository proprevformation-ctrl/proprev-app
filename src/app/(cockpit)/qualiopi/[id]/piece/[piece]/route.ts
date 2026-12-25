import { moi, peutEcrire } from "@/lib/auth";
import { lireDocument } from "@/lib/qualiopi/suivi";
import { supabaseServeur } from "@/lib/supabase/server";
import { refus, versFichier } from "../../../garde";

export async function GET(_: Request, ctx: RouteContext<"/qualiopi/[id]/piece/[piece]">) {
  if (!peutEcrire((await moi()).role, "tout")) return refus("Réservé à la direction et à la gestion.", 403);
  const { id, piece } = await ctx.params, d = await lireDocument(await supabaseServeur(), id);
  return versFichier(d?.pieces_qualiopi.find((p) => p.id === piece)?.fichier);
}
