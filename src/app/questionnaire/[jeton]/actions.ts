"use server";
import { revalidatePath } from "next/cache";
import type { Donnees } from "@/data/alternance";
import type { Etat } from "@/components/FormEtat";
import { erreurs, manques } from "@/lib/alternance/controles";
import { COLONNES, lirePartie, modifiable, nomApprenti, sansAttestation, type Ligne } from "@/lib/alternance/dossier";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { lireQuestionnaire } from "./lire";

/** L'employeur a répondu pour un alternant : ses réponses remplissent les cases vides de ses autres contrats en préparation. */
async function completerAutres(sb: ReturnType<typeof supabaseAdmin>, id: string, d: Donnees) {
  const { data: c } = await sb.from("contrats_alternance").select("dossiers!inner(entreprise_id)").eq("id", id).single();
  const entreprise = (c?.dossiers as unknown as { entreprise_id: string | null } | undefined)?.entreprise_id;
  if (!entreprise) return;
  const { data } = await sb.from("contrats_alternance").select(COLONNES).eq("dossiers.entreprise_id", entreprise).neq("id", id);
  for (const o of ((data ?? []) as unknown as Ligne[]).filter(modifiable)) {
    const { error } = await sb.from("contrats_alternance").update({ employeur: { ...sansAttestation(d), ...o.employeur }, updated_at: new Date().toISOString() }).eq("id", o.id);
    if (error) console.error("Réponse de l'employeur non recopiée :", error.message);
  }
}

export async function repondre(jeton: string, _: Etat, f: FormData): Promise<Etat> {
  const q = await lireQuestionnaire(jeton);
  if (!q || q.etat !== "ouvert") return { erreur: "Ce lien n'est plus valable. Contactez Proprev Formation." };
  const sb = supabaseAdmin(), d = lirePartie(q.partie, f), maintenant = new Date().toISOString();
  const { error } = await sb.from("contrats_alternance").update({ [q.partie]: d, updated_at: maintenant }).eq("id", q.contrat_id);
  if (error) { console.error("Questionnaire non enregistré :", error.message); return { erreur: "Un problème est survenu. Réessayez dans quelques minutes." }; }
  revalidatePath(`/questionnaire/${jeton}`);
  if (f.get("intention") === "brouillon") return { message: "C'est enregistré. Revenez avec le même lien pour terminer." };
  const vides = manques(q.partie, d), faux = erreurs(q.partie, d);
  if (vides.length || faux.length) return { erreur: `Vos réponses sont enregistrées, mais il reste à corriger :\n${[...vides.map((x) => `${x} : à remplir.`), ...faux].join("\n")}` };
  const { data: fini } = await sb.from("questionnaires_alternance").update({ recu_le: maintenant }).eq("id", q.id).is("recu_le", null).select("id");
  if (fini?.length) {
    if (q.partie === "employeur") await completerAutres(sb, q.contrat_id, d);
    const c = q.contrat, apprenti = q.partie === "apprenti" ? d : c.apprenti;
    await sb.from("taches").insert({ titre: `Informations reçues (${q.partie === "employeur" ? "employeur" : "apprenti"}) : contrat de ${nomApprenti(apprenti)}`, dossier_id: c.dossier_id, responsable: c.dossiers.responsable, echeance: maintenant.slice(0, 10) });
    await sb.from("journal").insert({ qui: null, objet: "contrat d'apprentissage", objet_id: q.contrat_id, action: `questionnaire reçu : ${q.partie}` });
  }
  return { message: "Merci, vos informations sont bien reçues." };
}
