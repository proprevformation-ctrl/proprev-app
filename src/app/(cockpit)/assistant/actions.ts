"use server";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { chercher } from "@/lib/assistant/chercher";
import { prevenirAuteur, prevenirDirection } from "@/lib/assistant/mails";
import { enregistrer, synchroniser } from "@/lib/assistant/synchro";
import { moi } from "@/lib/auth";
import { champ } from "@/lib/format";
import { journaliser } from "@/lib/journal";
import { supabaseServeur } from "@/lib/supabase/server";

const QUESTIONS_PAR_JOUR = 50;

async function equipe() {
  const m = await moi();
  if (m.role === "formateur") throw new Error("Réservé à l'équipe administrative.");
  return m;
}

export type EtatQuestion = { erreur?: string; question?: string; id?: string } | undefined;

/** Cherche dans les documents et montre les passages aussitôt. La question attend ensuite la réponse rédigée par Claude. */
export async function poserQuestion(_e: EtatQuestion, f: FormData): Promise<EtatQuestion> {
  const m = await equipe();
  const question = champ(f, "question");
  if (!question) return { erreur: "Écrivez votre question." };
  if (question.length > 2000) return { erreur: "Question trop longue : 2 000 caractères au plus.", question };
  const sb = await supabaseServeur();
  const { count } = await sb.from("assistant_questions").select("id", { count: "exact", head: true })
    .eq("auteur", m.id).gte("created_at", new Date(Date.now() - 864e5).toISOString());
  if ((count ?? 0) >= QUESTIONS_PAR_JOUR) return { erreur: `Limite de ${QUESTIONS_PAR_JOUR} questions par jour atteinte.`, question };

  // les documents sont remis à jour avant chaque recherche
  try { await synchroniser(12_000); } catch (e) { console.error("Assistant, mise à jour :", (e as Error).message); }
  try {
    const extraits = (await chercher(sb, question, 4)).map(({ titre, lien, texte, modifie_le }) => ({ titre, lien, texte, modifie_le }));
    const { data, error } = await sb.from("assistant_questions").insert({ auteur: m.id, question, statut: "en_attente", extraits }).select("id").single();
    if (error) throw new Error(error.message);
    revalidatePath("/assistant");
    return { id: data.id };
  } catch (e) {
    console.error("Assistant :", (e as Error).message);
    return { erreur: "La recherche n'a pas abouti. Réessayez dans une minute.", question };
  }
}

export async function choisirSuite(id: string, suite: "trouve" | "direction") {
  await equipe();
  const sb = await supabaseServeur();
  const { data: fait } = await sb.rpc("choisir_suite", { question_id: id, suite });
  if (fait && suite === "direction") {
    const { data: q } = await sb.from("assistant_questions").select("id, auteur, question, motif").eq("id", id).single();
    // le mail part après l'affichage : une messagerie lente ne bloque pas l'écran
    if (q) after(() => prevenirDirection(sb, q, q.motif));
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
    .eq("id", id).in("statut", ["a_confirmer", "direction", "en_attente"]).select("id, question, auteur").maybeSingle();
  if (error) return { erreur: "La réponse n'a pas pu être enregistrée. Réessayez." };
  if (!q) return { erreur: "Cette question a déjà reçu une réponse." };

  if (f.get("reference") === "on") {
    const maintenant = new Date().toISOString();
    await enregistrer(sb, { cle: `direction:${id}`, source: "direction", titre: `Réponse de la direction : ${q.question.slice(0, 150)}`, lien: null, version: maintenant, modifie_le: maintenant },
      { texte: `Question : ${q.question}\nRéponse de la direction : ${reponse}` });
  }
  await journaliser(sb, m.id, "assistant_questions", id, "reponse_direction", { reference: f.get("reference") === "on" });
  if (q.auteur !== m.id) after(() => prevenirAuteur(sb, q, reponse, "direction"));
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
