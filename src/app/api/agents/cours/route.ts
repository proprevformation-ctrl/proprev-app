import { agentAutorise } from "@/lib/agents/acces";
import { deposerCours } from "@/lib/depotCours";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const maxDuration = 60;

/** Dépôt d'un cours préparé (texte brut) par un agent Claude : toujours en brouillon, seule une personne publie. ?maj=1 remplace un brouillon du même plan. */
export async function POST(request: Request) {
  if (!(await agentAutorise(request))) return Response.json({ erreur: "Non autorisé" }, { status: 401 });
  const texte = await request.text();
  if (!texte || texte.length > 2e6) return Response.json({ erreur: "Cours vide ou trop long" }, { status: 400 });
  const r = await deposerCours(supabaseAdmin(), texte, null, new URL(request.url).searchParams.get("maj") === "1");
  return Response.json(r, { status: "erreur" in r ? 400 : 200 });
}
