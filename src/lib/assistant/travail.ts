import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { journaliser } from "@/lib/journal";
import { chercher, documentsAJour } from "./chercher";
import { prevenirAuteur, prevenirDirection } from "./mails";
import { synchroniser } from "./synchro";
import { verdict, type Passage } from "./verdict";

/**
 * Travail confié à la tâche planifiée Claude (abonnement de Proprev, aucune API payante).
 * Règles suivies par Claude : docs/agents-claude.md, « Les questions du personnel ».
 * Elle lit les questions en attente, cherche dans les documents et dépose une réponse ; le Cockpit contrôle les citations.
 */

const presenter = (p: Passage) => ({ passage: `P${p.id}`, document: p.titre, date: p.modifie_le?.slice(0, 10) ?? null, a_confirmer: p.a_confirmer, texte: p.texte });

/** Recherche supplémentaire demandée par Claude. */
export async function chercherPourClaude(sb: SupabaseClient, mots: string) {
  return (await chercher(sb, mots.slice(0, 300), 8)).map(presenter);
}

/** Questions en attente, de la plus ancienne à la plus récente, avec les passages les plus proches. */
export async function questionsATraiter(sb: SupabaseClient, n = 10) {
  const { data, error } = await sb.from("assistant_questions").select("id, auteur, question, created_at").eq("statut", "en_attente").order("created_at").limit(n);
  if (error) throw new Error(error.message);
  if (!data.length) return [];
  await synchroniser(20_000).catch((e: Error) => console.error("Assistant, mise à jour :", e.message));
  return Promise.all(data.map(async (q) => {
    // « et pour un CDD ? » : la question posée juste avant par la même personne aide à comprendre
    const { data: avant } = await sb.from("assistant_questions").select("question").eq("auteur", q.auteur).lt("created_at", q.created_at)
      .gte("created_at", new Date(Date.parse(q.created_at) - 15 * 60_000).toISOString()).order("created_at", { ascending: false }).limit(1).maybeSingle();
    const passages = await chercher(sb, q.question, 8);
    if (avant) passages.push(...(await chercher(sb, avant.question, 4)).filter((p) => !passages.some((x) => x.id === p.id)));
    return { id: q.id, question: q.question, question_precedente: avant?.question ?? null, passages: passages.map(presenter) };
  }));
}

export const ReponseQuestion = z.object({
  id: z.guid(),
  statut: z.enum(["repondu", "a_confirmer", "direction", "precision"]),
  reponse: z.string().max(4000),
  citations: z.array(z.object({ passage: z.string().regex(/^P\d{1,18}$/), extrait: z.string().max(1500) })).max(20),
  motif: z.string().max(1000),
});

/** Contrôle puis enregistre une réponse. Renvoie le statut retenu, ou null si la question n'attend plus de réponse. */
export async function deposerReponse(sb: SupabaseClient, r: z.infer<typeof ReponseQuestion>) {
  // les passages sont relus dans la base : une citation d'un document changé ou supprimé depuis ne passe pas
  const ids = [...new Set(r.citations.map((c) => c.passage.slice(1)))];
  const { data, error } = ids.length
    ? await sb.from("assistant_passages").select("id, texte, document:assistant_documents!inner(titre, lien, modifie_le, a_confirmer)").in("id", ids)
    : { data: [], error: null };
  if (error) throw new Error(error.message);
  const passages = new Map((data as unknown as { id: number; texte: string; document: Omit<Passage, "id" | "texte"> }[])
    .map((p) => [`P${p.id}`, { id: p.id, texte: p.texte, ...p.document }]));
  const v = verdict(r, passages, await documentsAJour(sb, 2 * 3600_000));
  const { data: q, error: e2 } = await sb.from("assistant_questions")
    .update({ statut: v.statut, reponse: v.reponse, sources: v.sources, motif: v.motif, repondu_le: new Date().toISOString() })
    .eq("id", r.id).eq("statut", "en_attente").select("id, auteur, question").maybeSingle();
  if (e2) throw new Error(e2.message);
  if (!q) return null;
  await journaliser(sb, null, "assistant_questions", q.id, "reponse_claude", { statut: v.statut });
  if (v.statut === "a_confirmer" || v.statut === "direction") await prevenirDirection(sb, q, v.motif);
  else if (v.reponse) await prevenirAuteur(sb, q, v.reponse, "assistant");
  return v.statut;
}
