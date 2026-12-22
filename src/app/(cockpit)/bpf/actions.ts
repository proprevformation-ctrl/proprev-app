"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { NSF } from "@/data/nsf";
import { moi, peutEcrire } from "@/lib/auth";
import { anneeDepot, LIGNES_C, OBJECTIFS_F3, PUBLICS_F1, SOUS_TRAITANCES } from "@/lib/bpf";
import { chargerBpf, lireBpf } from "@/lib/bpfDonnees";
import { ajouterJours, aujourdhuiParis } from "@/lib/dates";
import { champ } from "@/lib/format";
import { journaliser } from "@/lib/journal";
import { supabaseServeur } from "@/lib/supabase/server";

async function acces() {
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) redirect("/");
  return { m, sb: await supabaseServeur() };
}

function erreur(chemin: string, message: string): never {
  redirect(`${chemin}?erreur=${encodeURIComponent(message)}`);
}

const nombre = (f: FormData, k: string) => {
  const v = champ(f, k)?.replace(/\s/g, "").replace(",", ".");
  return v == null || !Number.isFinite(Number(v)) ? null : Number(v);
};
const choix = (f: FormData, k: string, liste: Record<string, string>) => {
  const v = champ(f, k);
  return v && Object.hasOwn(liste, v) ? v : null;
};

/** L'exercice, s'il peut encore être modifié. */
async function ouvert(sb: Awaited<ReturnType<typeof supabaseServeur>>, id: string) {
  const { data } = await sb.from("bpf_exercices").select("id, annee, depose_le").eq("id", id).maybeSingle();
  if (!data) erreur("/bpf", "Cet exercice n'existe plus.");
  if (data.depose_le) erreur(`/bpf/${id}`, "Ce bilan est déposé : ses chiffres sont figés.");
  return data as { id: string; annee: number };
}

export async function ouvrirExercice(f: FormData) {
  const { m, sb } = await acces();
  const organisme_id = champ(f, "organisme_id"), debut = champ(f, "debut"), fin = champ(f, "fin");
  if (!organisme_id || !debut || !fin) erreur("/bpf", "Choisissez l'organisme et les deux dates de l'exercice.");
  if (fin <= debut) erreur("/bpf", "La clôture doit être après le début de l'exercice.");
  const annee = Number(fin.slice(0, 4));
  const { data, error } = await sb.from("bpf_exercices").insert({ organisme_id, annee, debut, fin, created_by: m.id }).select("id, organismes(nom)").single();
  if (error) erreur("/bpf", error.code === "23505" ? "Le bilan de cet exercice est déjà ouvert pour cet organisme." : error.message);
  const nom = (data.organismes as unknown as { nom: string } | null)?.nom ?? "";
  const jour = aujourdhuiParis();
  const auPlusTot = (d: string) => (d < jour ? ajouterJours(jour, 7) : d);
  const { error: e2 } = await sb.from("taches").insert([
    { titre: `BPF ${annee} ${nom} : demander au comptable le chiffre d'affaires, les charges et les salaires des formateurs`, echeance: auPlusTot(ajouterJours(fin, 30)) },
    { titre: `BPF ${annee} ${nom} : relire les factures et les dossiers dans le Cockpit`, echeance: auPlusTot(ajouterJours(fin, 45)) },
    { titre: `BPF ${annee} ${nom} : déposer sur Mon Activité Formation (avant le 30 avril)`, echeance: `${anneeDepot(fin)}-04-15`, priorite: 1 },
  ].map((t) => ({ priorite: 2, ...t, responsable: m.id, created_by: m.id })));
  await journaliser(sb, m.id, "bpf", data.id, "ouverture", { annee });
  if (e2) erreur(`/bpf/${data.id}`, `Le bilan est ouvert, mais pas ses tâches : ${e2.message}`);
  redirect(`/bpf/${data.id}`);
}

export async function enregistrerFactures(id: string, ids: string[], f: FormData) {
  const { m, sb } = await acces();
  await ouvert(sb, id);
  const lignes = [];
  for (const fid of ids) {
    const montant_autre = nombre(f, `autre_${fid}`), annee_autre = nombre(f, `annee_${fid}`);
    if ((montant_autre == null) !== (annee_autre == null)) erreur(`/bpf/${id}`, "Pour une facture sur deux exercices, indiquez le montant et l'année.");
    lignes.push({ facture_id: fid, ligne: choix(f, `ligne_${fid}`, LIGNES_C), montant_autre, annee_autre });
  }
  const { error } = await sb.from("bpf_factures").upsert(lignes);
  if (error) erreur(`/bpf/${id}`, error.message);
  await journaliser(sb, m.id, "bpf", id, "factures relues", { nombre: ids.length });
  revalidatePath(`/bpf/${id}`);
  redirect(`/bpf/${id}?ok=factures`);
}

/** Une facture importée sans dossier n'a pas d'organisme : on la relie pour pouvoir la compter. */
export async function relierFacture(id: string, factureId: string, f: FormData) {
  const { m, sb } = await acces();
  await ouvert(sb, id);
  const dossier_id = champ(f, "dossier_id");
  if (!dossier_id) erreur(`/bpf/${id}`, "Choisissez le dossier de cette facture.");
  const { error } = await sb.from("factures").update({ dossier_id }).eq("id", factureId).is("dossier_id", null);
  if (error) erreur(`/bpf/${id}`, error.message);
  await journaliser(sb, m.id, "facture", factureId, "reliée à un dossier", { dossier_id });
  revalidatePath(`/bpf/${id}`);
  redirect(`/bpf/${id}?ok=facture`);
}

export async function enregistrerDossiers(id: string, ids: string[], f: FormData) {
  const { m, sb } = await acces();
  const ex = await ouvert(sb, id);
  const lignes = [];
  for (const did of ids) {
    const nb = nombre(f, `nb_${did}`), distance = nombre(f, `distance_${did}`);
    if (nb != null && distance != null && distance > nb) erreur(`/bpf/${id}`, "Il y a plus de stagiaires à distance que de stagiaires sur un dossier.");
    lignes.push({
      dossier_id: did, annee: ex.annee, nb_stagiaires: nb, nb_distance: distance, heures_stagiaires: nombre(f, `heures_${did}`),
      type_stagiaire: choix(f, `public_${did}`, PUBLICS_F1), objectif: choix(f, `objectif_${did}`, OBJECTIFS_F3),
      specialite: choix(f, `specialite_${did}`, NSF), sous_traitance: choix(f, `st_${did}`, SOUS_TRAITANCES) ?? "non",
    });
  }
  const { error } = await sb.from("bpf_dossiers").upsert(lignes);
  if (error) erreur(`/bpf/${id}`, error.message);
  await journaliser(sb, m.id, "bpf", id, "dossiers relus", { nombre: ids.length });
  revalidatePath(`/bpf/${id}`);
  redirect(`/bpf/${id}?ok=dossiers`);
}

export async function enregistrerCharges(id: string, f: FormData) {
  const { m, sb } = await acces();
  await ouvert(sb, id);
  const champs = ["ca_total", "charges_total", "salaires_formateurs", "achats_formation", "formateurs_internes", "heures_internes", "formateurs_externes", "heures_externes"];
  const { error } = await sb.from("bpf_exercices").update(Object.fromEntries(champs.map((k) => [k, nombre(f, k)]))).eq("id", id);
  if (error) erreur(`/bpf/${id}`, error.message);
  await journaliser(sb, m.id, "bpf", id, "charges et formateurs");
  revalidatePath(`/bpf/${id}`);
  redirect(`/bpf/${id}?ok=charges`);
}

/** Fige les chiffres : en cas de contrôle, on doit retrouver exactement ce qui a été déclaré. */
export async function marquerDepose(id: string, f: FormData) {
  const { m, sb } = await acces();
  await ouvert(sb, id);
  const date = champ(f, "depose_le");
  if (!date || date > aujourdhuiParis()) erreur(`/bpf/${id}`, "Indiquez la date réelle du dépôt.");
  const lu = await lireBpf(sb, id);
  if (!lu) erreur("/bpf", "Cet exercice n'existe plus.");
  const bilan = await chargerBpf(sb, lu.ex);
  if (bilan.alertes.some((a) => a.niveau === "bloquant")) erreur(`/bpf/${id}`, "Il reste des points bloquants à corriger avant de figer le bilan.");
  const { error } = await sb.from("bpf_exercices").update({ depose_le: date, instantane: bilan }).eq("id", id).is("depose_le", null);
  if (error) erreur(`/bpf/${id}`, error.message);
  await journaliser(sb, m.id, "bpf", id, "dépôt", { date });
  revalidatePath(`/bpf/${id}`);
  redirect(`/bpf/${id}`);
}

export async function rouvrir(id: string) {
  const { m, sb } = await acces();
  if (m.role !== "direction") erreur(`/bpf/${id}`, "Seule la direction peut rouvrir un bilan déposé.");
  const { data } = await sb.from("bpf_exercices").select("depose_le, instantane").eq("id", id).maybeSingle();
  // l'ancienne version reste dans le journal
  await journaliser(sb, m.id, "bpf", id, "réouverture", data);
  const { error } = await sb.from("bpf_exercices").update({ depose_le: null, instantane: null }).eq("id", id);
  if (error) erreur(`/bpf/${id}`, error.message);
  revalidatePath(`/bpf/${id}`);
  redirect(`/bpf/${id}`);
}
