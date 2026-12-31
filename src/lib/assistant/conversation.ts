import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { journaliser } from "@/lib/journal";
import { supabaseAdmin } from "@/lib/supabase/admin";

/**
 * Conversation de la direction avec Claude (abonnement de Proprev, aucune API payante).
 * Un message réveille une tâche Claude ; elle lit la question, cherche dans le Cockpit et dépose sa réponse.
 * Consignes suivies par Claude : docs/assistant-conversation.md.
 */
export type Piece = { chemin: string; nom: string; type: string };
export type Message = {
  id: string; conversation_id: string; question: string; pieces: Piece[]; statut: "en_attente" | "en_cours" | "repondu";
  reponse: string | null; sources: { titre: string; lien: string | null }[]; created_at: string; repondu_le: string | null;
};
const HISTORIQUE = 20;

/** Réveille Claude. En cas d'échec, le message reste en attente et le passage de l'heure suivante le reprend. */
export async function reveiller(messageId: string) {
  const sb = supabaseAdmin();
  const { data: r } = await sb.from("assistant_reveil").select("adresse, jeton").eq("id", 1).maybeSingle();
  if (!r) return;
  let erreur: string | null = null;
  try {
    const rep = await fetch(r.adresse, {
      method: "POST", signal: AbortSignal.timeout(20_000), cache: "no-store", redirect: "error",
      headers: { authorization: `Bearer ${r.jeton}`, "anthropic-version": "2023-06-01", "anthropic-beta": "experimental-cc-routine-2026-04-01", "content-type": "application/json" },
      // aucun contenu ici : Claude le lit dans le Cockpit
      body: JSON.stringify({ text: `Nouveau message : ${messageId}` }),
    });
    if (rep.status === 401 || rep.status === 403 || rep.status === 404) erreur = "Claude refuse le jeton : il a été remplacé ou supprimé. Enregistrez-en un nouveau.";
    else if (rep.status === 429) erreur = "Trop de messages en une heure. Claude reprendra au prochain passage.";
    else if (!rep.ok) erreur = `Claude ne répond pas (${rep.status}). Il reprendra au prochain passage.`;
  } catch {
    erreur = "Claude est injoignable. Il reprendra au prochain passage.";
  }
  await sb.from("assistant_reveil").update({ erreur }).eq("id", 1);
}

/** Messages encore sans réponse après quelques minutes : le passage horaire les reprend. */
export async function messagesOublies(sb: SupabaseClient) {
  const avant = new Date(Date.now() - 5 * 60_000).toISOString();
  const { count, error } = await sb.from("conversation_messages").select("id", { count: "exact", head: true }).neq("statut", "repondu").lt("created_at", avant);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

/** Confie à Claude les messages en attente, avec le début de chaque conversation. */
export async function prendreMessages() {
  const sb = supabaseAdmin();
  const { data, error } = await sb.rpc("prendre_messages");
  if (error) throw new Error(error.message);
  return Promise.all((data as Message[]).map(async (m) => {
    const { data: avant, error: e } = await sb.from("conversation_messages").select("question, pieces, reponse, created_at")
      .eq("conversation_id", m.conversation_id).lt("created_at", m.created_at).order("created_at", { ascending: false }).limit(HISTORIQUE);
    if (e) throw new Error(e.message);
    const { data: c } = await sb.from("conversations").select("profils(nom)").eq("id", m.conversation_id).single();
    return {
      id: m.id, personne: (c?.profils as unknown as { nom: string } | null)?.nom ?? null, question: m.question,
      pieces: m.pieces.map((p, i) => ({ numero: i, nom: p.nom, type: p.type })),
      conversation: avant.reverse().map((x) => ({ quand: x.created_at, question: x.question, pieces: (x.pieces as Piece[]).map((p) => p.nom), reponse: x.reponse })),
    };
  }));
}

/** Le message que Claude est en train de traiter. Sans lui, aucune fiche ne sort : la clé seule ne suffit pas. */
export async function messageEnCours(id: string | null) {
  if (!id || !z.guid().safeParse(id).success) return null;
  const { data } = await supabaseAdmin().from("conversation_messages").select("id, pieces, conversations!inner(auteur, profils!inner(role, actif))")
    .eq("id", id).eq("statut", "en_cours").gte("pris_le", new Date(Date.now() - 20 * 60_000).toISOString()).maybeSingle();
  const c = data?.conversations as unknown as { auteur: string; profils: { role: string; actif: boolean } } | undefined;
  // un compte retiré de la direction depuis l'envoi n'obtient plus rien
  return data && c?.profils.actif && c.profils.role === "direction" ? { id: data.id as string, auteur: c.auteur, pieces: data.pieces as Piece[] } : null;
}

export async function lirePiece(m: { auteur: string; pieces: Piece[] }, numero: number) {
  const p = m.pieces[numero];
  if (!p?.chemin.startsWith(`conversation/${m.auteur}/`) || p.chemin.includes("..")) return null;
  const { data } = await supabaseAdmin().storage.from("documents").download(p.chemin);
  return data ? { contenu: data, type: p.type } : null;
}

export const ReponseConversation = z.object({
  id: z.guid(),
  reponse: z.string().trim().min(1).max(12_000),
  // un lien vers une fiche du Cockpit, ou une page en https
  sources: z.array(z.object({ titre: z.string().trim().min(1).max(200), lien: z.string().max(500).regex(/^(\/(?![/\\])|https:\/\/)/).nullable().default(null) })).max(15).default([]),
});

export async function repondre(r: z.infer<typeof ReponseConversation>) {
  const sb = supabaseAdmin();
  const { data, error } = await sb.from("conversation_messages").update({ statut: "repondu", reponse: r.reponse, sources: r.sources, repondu_le: new Date().toISOString() })
    .eq("id", r.id).eq("statut", "en_cours").select("id").maybeSingle();
  if (error) throw new Error(error.message);
  if (data) await journaliser(sb, null, "conversation_messages", r.id, "reponse_claude");
  return Boolean(data);
}
