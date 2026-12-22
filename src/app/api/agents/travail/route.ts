import { agentAutorise } from "@/lib/agents/acces";
import { chercherPourClaude } from "@/lib/assistant/travail";
import { deposer, Rendu, travailAFaire } from "@/lib/agents/travail";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const maxDuration = 60;

const NON = () => Response.json({ erreur: "Non autorisé" }, { status: 401 });

/** Ce que les agents Claude programmés ont à écrire (docs/agents-claude.md). Avec ?chercher=mots : recherche dans les documents de l'assistant. */
export async function GET(request: Request) {
  if (!(await agentAutorise(request))) return NON();
  const mots = new URL(request.url).searchParams.get("chercher");
  return Response.json(mots ? { passages: await chercherPourClaude(supabaseAdmin(), mots) } : await travailAFaire(), { headers: { "cache-control": "no-store" } });
}

/** Dépôt de leurs textes : ils attendent la validation d'une personne. */
export async function POST(request: Request) {
  if (!(await agentAutorise(request))) return NON();
  const lu = Rendu.safeParse(await request.json().catch(() => null));
  if (!lu.success) return Response.json({ erreur: "Format incorrect", details: lu.error.issues.slice(0, 10) }, { status: 400 });
  return Response.json(await deposer(lu.data));
}
