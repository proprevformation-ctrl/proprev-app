import { agentAutorise } from "@/lib/agents/acces";
import { chercherPourClaude } from "@/lib/assistant/travail";
import { lirePiece, messageEnCours, prendreMessages, repondre, ReponseConversation } from "@/lib/assistant/conversation";
import { chercherFiches, lireListe, NOMS_LISTES } from "@/lib/assistant/fiches";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const maxDuration = 60;

const non = (erreur: string, status: number) => Response.json({ erreur }, { status });
const json = (x: unknown) => Response.json(x, { headers: { "cache-control": "no-store" } });

/**
 * Lu par Claude (docs/assistant-conversation.md).
 * Sans paramètre : les messages à traiter. Avec ?message=<id> d'un message en cours : &fiches=, &documents=, &liste= ou &piece=.
 */
export async function GET(request: Request) {
  if (!(await agentAutorise(request))) return non("Non autorisé", 401);
  const q = new URL(request.url).searchParams;
  if (![...q.keys()].length) return json({ maintenant: new Date().toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "full", timeStyle: "short" }), messages: await prendreMessages() });

  const m = await messageEnCours(q.get("message"));
  if (!m) return non("Message inconnu ou déjà traité", 404);
  const sb = supabaseAdmin(), fiches = q.get("fiches"), documents = q.get("documents"), liste = q.get("liste"), piece = q.get("piece");
  if (fiches) return json({ fiches: await chercherFiches(sb, fiches.slice(0, 300)) });
  if (documents) return json({ passages: await chercherPourClaude(sb, documents) });
  if (liste) return NOMS_LISTES.includes(liste) ? json(await lireListe(sb, liste)) : non(`Listes possibles : ${NOMS_LISTES.join(", ")}`, 400);
  if (piece) {
    const p = /^\d{1,2}$/.test(piece) ? await lirePiece(m, Number(piece)) : null;
    return p ? new Response(p.contenu, { headers: { "content-type": p.type, "cache-control": "no-store" } }) : non("Pièce introuvable", 404);
  }
  return non("Demande inconnue", 400);
}

/** Dépôt de la réponse, montrée aussitôt à la personne. */
export async function POST(request: Request) {
  if (!(await agentAutorise(request))) return non("Non autorisé", 401);
  const lu = ReponseConversation.safeParse(await request.json().catch(() => null));
  if (!lu.success) return Response.json({ erreur: "Format incorrect", details: lu.error.issues.slice(0, 10) }, { status: 400 });
  return (await repondre(lu.data)) ? json({ ok: true }) : non("Message déjà traité ou supprimé", 409);
}
