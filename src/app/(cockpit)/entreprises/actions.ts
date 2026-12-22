"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { moi } from "@/lib/auth";
import { supabaseServeur } from "@/lib/supabase/server";
import { champ } from "@/lib/format";
import { journaliser } from "@/lib/journal";
import { chercherSiret } from "@/lib/annuaire";

function valeurs(f: FormData) {
  const eff = champ(f, "effectif");
  return {
    nom: champ(f, "nom"),
    siret: champ(f, "siret"),
    opco: champ(f, "opco"),
    effectif: eff ? Number(eff) : null,
    dirigeant: champ(f, "dirigeant"),
    activite: champ(f, "activite"),
    apporteur: champ(f, "apporteur"),
    compte_opco: champ(f, "compte_opco"),
    idcc: champ(f, "idcc"),
    adresse: champ(f, "adresse"),
    notes: champ(f, "notes"),
  };
}

export async function creerEntreprise(f: FormData) {
  const m = await moi();
  const sb = await supabaseServeur();
  const v = valeurs(f);
  if (!v.nom) throw new Error("Le nom est obligatoire.");
  const { data, error } = await sb.from("entreprises").insert({ ...v, created_by: m.id }).select("id").single();
  if (error) throw new Error(error.message);
  await journaliser(sb, m.id, "entreprise", data.id, "création");
  redirect(`/entreprises/${data.id}`);
}

export async function modifierEntreprise(id: string, f: FormData) {
  const m = await moi();
  const sb = await supabaseServeur();
  const { error } = await sb.from("entreprises").update({ ...valeurs(f), updated_at: new Date().toISOString() }).eq("id", id);
  if (error) throw new Error(error.message);
  await journaliser(sb, m.id, "entreprise", id, "modification");
  revalidatePath(`/entreprises/${id}`);
}

export async function ajouterContact(entrepriseId: string, f: FormData) {
  const sb = await supabaseServeur();
  const nom = champ(f, "nom");
  if (!nom) return;
  await sb.from("contacts").insert({
    entreprise_id: entrepriseId, nom, fonction: champ(f, "fonction"), email: champ(f, "email"),
    telephone: champ(f, "telephone"), consentement_prospection: f.get("consentement") === "on",
  });
  revalidatePath(`/entreprises/${entrepriseId}`);
}

/** Remplit les champs vides de la fiche avec l'annuaire officiel. Ne remplace jamais une valeur saisie. */
export async function completerDepuisAnnuaire(id: string): Promise<{ message?: string; erreur?: string }> {
  const m = await moi();
  const sb = await supabaseServeur();
  const { data: e } = await sb.from("entreprises").select("siret, adresse, activite, dirigeant, idcc").eq("id", id).maybeSingle();
  const siret = e?.siret?.replace(/\s/g, "") ?? "";
  if (!e || !/^\d{14}$/.test(siret)) return { erreur: "Saisissez d'abord un SIRET de 14 chiffres dans la fiche." };
  let f;
  try { f = await chercherSiret(siret); } catch { return { erreur: "L'annuaire officiel ne répond pas. Réessayez plus tard." }; }
  if (!f) return { erreur: "Ce SIRET n'est pas dans l'annuaire officiel." };
  const v = { adresse: e.adresse ?? f.adresse, activite: e.activite ?? f.activite, dirigeant: e.dirigeant ?? f.dirigeant, idcc: e.idcc ?? f.idcc };
  const { error } = await sb.from("entreprises").update({ ...v, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) return { erreur: error.message };
  await journaliser(sb, m.id, "entreprise", id, "complétée par l'annuaire officiel");
  revalidatePath(`/entreprises/${id}`);
  return { message: `Fiche complétée d'après ${f.nom}. Vérifiez que c'est la bonne entreprise.` };
}
