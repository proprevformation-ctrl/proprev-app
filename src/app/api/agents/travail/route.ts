import { agentAutorise } from "@/lib/agents/acces";
import { deposer, Rendu, travailAFaire } from "@/lib/agents/travail";

const NON = () => Response.json({ erreur: "Non autorisé" }, { status: 401 });

/** Ce que les agents Claude programmés ont à écrire (docs/agents-claude.md). */
export async function GET(request: Request) {
  if (!(await agentAutorise(request))) return NON();
  return Response.json(await travailAFaire(), { headers: { "cache-control": "no-store" } });
}

/** Dépôt de leurs textes : ils attendent la validation d'une personne. */
export async function POST(request: Request) {
  if (!(await agentAutorise(request))) return NON();
  const lu = Rendu.safeParse(await request.json().catch(() => null));
  if (!lu.success) return Response.json({ erreur: "Format incorrect", details: lu.error.issues.slice(0, 10) }, { status: 400 });
  return Response.json(await deposer(lu.data));
}
