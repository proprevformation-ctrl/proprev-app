"use server";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { moi, type Moi } from "@/lib/auth";
import { champ } from "@/lib/format";
import { journaliser } from "@/lib/journal";
import { envoyerMail } from "@/lib/mail";
import { supabaseServeur } from "@/lib/supabase/server";
import { repondre } from "@/lib/assistant/repondre";
import { enregistrer, synchroniser } from "@/lib/assistant/synchro";
import type { Verdict } from "@/lib/assistant/verdict";

const QUESTIONS_PAR_JOUR = 80;
const lien = () => `${(process.env.APP_URL ?? "").replace(/\/$/, "")}/assistant`;

async function equipe() {
  const m = await moi();
  if (m.role === "formateur") throw new Error("Réservé à l'équipe administrative.");
  return m;
}

/** Prévient la direction par mail. Un échec d'envoi n'efface rien : la question reste affichée « à traiter » dans le Cockpit. */
async function prevenirDirection(sb: SupabaseClient, m: Moi, id: string, question: string, motif: string | null) {
  const { data } = await sb.from("profils").select("email").eq("role", "direction").eq("actif", true).neq("id", m.id);
  const a = (data ?? []).map((p) => p.email).join(",");
  if (!a) return;
  try {
    await envoyerMail({
      a, sujet: `Cockpit : question de ${m.nom} à valider`,
      texte: `Bonjour,\n\n${m.nom} a posé une question à l'assistant du Cockpit, qui préfère votre avis.\n\nQuestion : ${question}\n${motif ? `Pourquoi : ${motif}\n` : ""}\nRépondre dans le Cockpit : ${lien()}\n`,
    });
  } catch (e) {
    await journaliser(sb, m.id, "assistant_questions", id, "mail_direction_echec", { erreur: String((e as Error).message).slice(0, 300) });
  }
}

async function prevenirAuteur(sb: SupabaseClient, m: Moi, id: string, q: { question: string; auteur: string }, reponse: string) {
  const { data: p } = await sb.from("profils").select("email").eq("id", q.auteur).eq("actif", true).maybeSingle();
  if (!p?.email) return;
  try {
    await envoyerMail({ a: p.email, sujet: "Cockpit : la direction a répondu à votre question", texte: `Bonjour,\n\nVotre question : ${q.question}\n\nRéponse de la direction : ${reponse}\n\n${lien()}\n` });
  } catch (e) {
    await journaliser(sb, m.id, "assistant_questions", id, "mail_reponse_echec", { erreur: String((e as Error).message).slice(0, 300) });
  }
}

export type EtatQuestion = { erreur?: string; question?: string; resultat?: Verdict & { id: string } } | undefined;

export async function poserQuestion(_e: EtatQuestion, f: FormData): Promise<EtatQuestion> {
  const depart = Date.now();
  const m = await equipe();
  const question = champ(f, "question");
  if (!question) return { erreur: "Écrivez votre question." };
  if (question.length > 2000) return { erreur: "Question trop longue : 2 000 caractères au plus.", question };
  const sb = await supabaseServeur();
  const { count } = await sb.from("assistant_questions").select("id", { count: "exact", head: true })
    .eq("auteur", m.id).gte("created_at", new Date(depart - 864e5).toISOString());
  if ((count ?? 0) >= QUESTIONS_PAR_JOUR) return { erreur: `Limite de ${QUESTIONS_PAR_JOUR} questions par jour atteinte.`, question };

  // les documents sont remis à jour avant chaque réponse
  try { await synchroniser(12_000); } catch (e) { console.error("Assistant, mise à jour :", (e as Error).message); }
  const { data: etat } = await sb.from("assistant_etat").select("fin, complet").eq("id", 1).maybeSingle();
  const aJour = Boolean(etat?.complet && etat.fin && Date.parse(etat.fin) > depart - 120_000);

  // dernière question de la conversation, pour comprendre « et pour un CDD ? »
  const { data: avant } = await sb.from("assistant_questions").select("question, reponse").eq("auteur", m.id)
    .gte("created_at", new Date(depart - 15 * 60_000).toISOString()).order("created_at", { ascending: false }).limit(1).maybeSingle();

  let v: Verdict;
  try {
    v = await repondre(sb, question, avant?.reponse ? { question: avant.question, reponse: avant.reponse } : null, aJour, 52_000 - (Date.now() - depart));
  } catch (e) {
    console.error("Assistant :", (e as Error).message);
    return { erreur: "L'assistant ne répond pas pour le moment. Réessayez dans une minute.", question };
  }
  const { data, error } = await sb.from("assistant_questions")
    .insert({ auteur: m.id, question, statut: v.statut, reponse: v.reponse, sources: v.sources, motif: v.motif }).select("id").single();
  if (error) {
    console.error("Assistant, enregistrement :", error.message);
    return { erreur: "La question n'a pas pu être enregistrée. Réessayez.", question };
  }
  // le mail part après l'affichage : une messagerie lente ne retarde pas la réponse
  if (v.statut === "a_confirmer" || v.statut === "direction") after(() => prevenirDirection(sb, m, data.id, question, v.motif));
  revalidatePath("/assistant");
  return { question, resultat: { ...v, id: data.id } };
}

export async function demanderDirection(id: string) {
  const m = await equipe();
  const sb = await supabaseServeur();
  const { data: fait } = await sb.rpc("demander_direction", { question_id: id });
  if (fait) {
    const { data: q } = await sb.from("assistant_questions").select("question, motif").eq("id", id).single();
    if (q) after(() => prevenirDirection(sb, m, id, q.question, q.motif));
  }
  revalidatePath("/assistant");
}

export type EtatReponse = { erreur?: string } | undefined;

export async function repondreDirection(id: string, _e: EtatReponse, f: FormData): Promise<EtatReponse> {
  const m = await moi();
  if (m.role !== "direction") return { erreur: "Réservé à la direction." };
  const reponse = champ(f, "reponse");
  if (!reponse) return { erreur: "Écrivez votre réponse." };
  const sb = await supabaseServeur();
  const { data: q, error } = await sb.from("assistant_questions")
    .update({ statut: "traite", reponse_direction: reponse, traite_par: m.id, traite_le: new Date().toISOString() })
    .eq("id", id).in("statut", ["a_confirmer", "direction"]).select("question, auteur").maybeSingle();
  if (error) return { erreur: "La réponse n'a pas pu être enregistrée. Réessayez." };
  if (!q) return { erreur: "Cette question a déjà reçu une réponse." };

  if (f.get("reference") === "on") {
    const maintenant = new Date().toISOString();
    await enregistrer(sb, { cle: `direction:${id}`, source: "direction", titre: `Réponse de la direction : ${q.question.slice(0, 150)}`, lien: null, version: maintenant, modifie_le: maintenant },
      { texte: `Question : ${q.question}\nRéponse de la direction : ${reponse}` });
  }
  await journaliser(sb, m.id, "assistant_questions", id, "reponse_direction", { reference: f.get("reference") === "on" });
  if (q.auteur !== m.id) after(() => prevenirAuteur(sb, m, id, q, reponse));
  revalidatePath("/assistant");
}

/** Retire une réponse de la direction devenue fausse : l'assistant ne s'en sert plus. */
export async function retirerReference(id: string) {
  const m = await moi();
  if (m.role !== "direction") return;
  const sb = await supabaseServeur();
  await sb.from("assistant_documents").delete().eq("id", id).eq("source", "direction");
  await journaliser(sb, m.id, "assistant_documents", id, "reference_retiree");
  revalidatePath("/assistant");
}
