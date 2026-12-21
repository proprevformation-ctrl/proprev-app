"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { moi } from "@/lib/auth";
import { supabaseServeur } from "@/lib/supabase/server";
import { champ } from "@/lib/format";
import { journaliser } from "@/lib/journal";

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
