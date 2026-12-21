"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { moi } from "@/lib/auth";
import { supabaseServeur } from "@/lib/supabase/server";
import { champ } from "@/lib/format";
import { journaliser } from "@/lib/journal";

function nombre(f: FormData, k: string) { const v = champ(f, k); return v ? Number(v) : null; }

function valeurs(f: FormData) {
  return {
    reference: champ(f, "reference"),
    organisme_id: champ(f, "organisme_id"),
    entreprise_id: champ(f, "entreprise_id"),
    type: champ(f, "type") ?? "pdc",
    financeur: champ(f, "financeur"),
    numero_financeur: champ(f, "numero_financeur"),
    statut: champ(f, "statut") ?? "a_preparer",
    date_depot: champ(f, "date_depot"),
    date_debut: champ(f, "date_debut"),
    date_fin: champ(f, "date_fin"),
    montant_demande: nombre(f, "montant_demande"),
    montant_accorde: nombre(f, "montant_accorde"),
    notes: champ(f, "notes"),
  };
}

export async function creerDossier(f: FormData) {
  const m = await moi();
  const sb = await supabaseServeur();
  const { data, error } = await sb.from("dossiers").insert({ ...valeurs(f), responsable: m.id }).select("id").single();
  if (error) throw new Error(error.message);
  await journaliser(sb, m.id, "dossier", data.id, "création");
  redirect(`/dossiers/${data.id}`);
}

export async function modifierDossier(id: string, f: FormData) {
  const m = await moi();
  const sb = await supabaseServeur();
  const v = valeurs(f);
  const { error } = await sb.from("dossiers").update({ ...v, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) throw new Error(error.message);
  await journaliser(sb, m.id, "dossier", id, "modification", { statut: v.statut });
  revalidatePath(`/dossiers/${id}`);
}

export async function ajouterApprenant(dossierId: string, entrepriseId: string | null, f: FormData) {
  const sb = await supabaseServeur();
  const nom = champ(f, "nom");
  if (!nom) return;
  const { data, error } = await sb.from("apprenants").insert({
    nom, prenom: champ(f, "prenom"), email: champ(f, "email"), telephone: champ(f, "telephone"), entreprise_id: entrepriseId,
  }).select("id").single();
  if (error) throw new Error(error.message);
  await sb.from("dossier_apprenants").insert({ dossier_id: dossierId, apprenant_id: data.id });
  revalidatePath(`/dossiers/${dossierId}`);
}

export async function creerFacture(dossierId: string, f: FormData) {
  const m = await moi();
  const sb = await supabaseServeur();
  const { data: numero, error: e1 } = await sb.rpc("prochain_numero_facture");
  if (e1) throw new Error(e1.message);
  const { error } = await sb.from("factures").insert({
    numero, dossier_id: dossierId, date_facture: champ(f, "date_facture"), payeur: champ(f, "payeur"),
    montant_ht: nombre(f, "montant_ht"), canal: champ(f, "canal") ?? "opco",
  });
  if (error) throw new Error(error.message);
  await sb.from("dossiers").update({ statut: "facture" }).eq("id", dossierId);
  await journaliser(sb, m.id, "facture", numero, "création", { dossierId });
  revalidatePath(`/dossiers/${dossierId}`);
}

export async function ajouterTacheDossier(dossierId: string, f: FormData) {
  const m = await moi();
  const sb = await supabaseServeur();
  const titre = champ(f, "titre");
  if (!titre) return;
  await sb.from("taches").insert({ titre, echeance: champ(f, "echeance"), responsable: champ(f, "responsable") ?? m.id, dossier_id: dossierId, created_by: m.id });
  revalidatePath(`/dossiers/${dossierId}`);
}
