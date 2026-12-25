import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Donnees } from "@/data/alternance";
import { client } from "@/data/pdc";
import { nombre } from "../alternance/calculs";
import { circuits, TITRES } from "../alternance/dossier";
import { lancerCircuit } from "../circuit";
import { aujourdhuiParis } from "../dates";
import { champ } from "../format";
import { contratParticulier } from "./contrat";
import { conventionPdc } from "./convention";
import { lireOrganisme, lireProgramme, parOrdre, stagiairesFormes, type Demande } from "./demande";
import { attestationsPdc, certificatsPdc } from "./fin";
import { controlerDemande, demiJournees, horaires, jours, lieu } from "./regles";

/**
 * Étapes d'un dossier, faites d'un clic (écran de la demande) ou par l'enchaînement automatique (src/lib/suite).
 * `sb` : base au nom de la personne connectée, ou base du système pour l'enchaînement.
 */
type Lancee = { echec: string | null; signataire: string; organisme: string };

/** Tout ce qui empêche de valider la demande (signature et dépôt). */
export const aCorriger = (x: Demande, jour: string) => [...new Set(controlerDemande(x.donnees, parOrdre(x.salaries_pdc), lireOrganisme(x.dossiers.organismes).manques, jour, !!x.dossiers.formations?.programme).filter((v) => v.niveau === "bloquant").map((v) => `${v.titre} : ${v.detail}`))];

/** Convention avec la société, ou contrat avec un particulier. */
export async function documentClient(x: Demande, jour: string) {
  const d = x.donnees, { organisme: o } = lireOrganisme(x.dossiers.organismes), salaries = parOrdre(x.salaries_pdc), programme = await lireProgramme(x);
  return client(d) === "particulier" ? contratParticulier(d, salaries[0], o, jour, programme) : conventionPdc(d, salaries, o, jour, programme);
}

/** Envoie la convention ou le contrat à signer : le client d'abord, l'organisme ensuite. */
export async function demanderAccord(x: Demande, par: string | null): Promise<Lancee> {
  const d = x.donnees, { organisme: o } = lireOrganisme(x.dossiers.organismes), jour = aujourdhuiParis(), bloquants = aCorriger(x, jour);
  if (bloquants.length) throw new Error(`La demande ne peut pas partir. À corriger :\n${bloquants.join("\n")}`);
  if (!d.signataire_email) throw new Error("Il manque l'e-mail du dirigeant qui signe (rubrique La société).");
  if (!o.representant_email) throw new Error("Il manque l'e-mail du représentant de l'organisme (fiche de l'organisme).");
  const { octets, zones } = await documentClient(x, jour);
  const echec = await lancerCircuit({ titre: `${client(d) === "particulier" ? TITRES.contrat : TITRES.convention} · ${d.denomination} · ${d.intitule}`, octets, dossierId: x.dossier_id, par, signataires: [
    { nom: d.signataire_nom, email: d.signataire_email, zone: zones.societe }, { nom: o.representant_nom, email: o.representant_email, zone: zones.organisme },
  ] });
  return { echec, signataire: d.signataire_nom, organisme: o.representant_nom };
}

const cle = (l: { date: string; debut: string; fin: string }[]) => l.map((s) => `${s.date} ${s.debut.slice(0, 5)} ${s.fin.slice(0, 5)}`).join();
/** Les demi-journées de la session sont bien celles qui sont écrites dans la convention. */
export const memesSeances = (seances: { date: string; debut: string; fin: string }[], d: Donnees) => cle(seances) === cle(demiJournees(d) ?? []);

/** Informations de la session reprises dans la convocation et les questionnaires. */
const infosDocuments = (d: Donnees): Donnees => {
  const n = jours(d);
  return {
    formation: d.intitule, heures: d.heures, objectifs: d.objectifs ?? "", horaires: horaires(d), rythme: d.dates ? d.dates.replace(/\s*\r?\n\s*/g, ", ") : `${n} jour${n! > 1 ? "s" : ""}`,
    ...(d.lieu === "centre" ? {} : { acces: d.lieu === "distance" ? "Le lien de connexion vous est envoyé avant le début." : d.lieu === "societe" ? "Dans les locaux de votre employeur." : lieu(d) }),
  };
};

/** Formateur de la liste, ou nouveau formateur écrit à la main. */
export async function formateurChoisi(sb: SupabaseClient, f: FormData): Promise<string | null> {
  const choisi = champ(f, "formateur_id"), nom = champ(f, "formateur_nom"), email = champ(f, "formateur_email")?.toLowerCase() ?? null;
  if (choisi || !nom) return choisi;
  const { data: connu } = await sb.from("formateurs").select("id").eq("nom", nom).limit(1);
  if (connu?.[0]) return connu[0].id;
  const { data, error } = await sb.from("formateurs").insert({ nom, email }).select("id").single();
  if (error) throw new Error(error.message);
  return data.id;
}

/** Crée la session avec les dates de la demande (ou rejoint une session existante), puis y inscrit ceux qui manquent. Renvoie son identifiant. */
export async function ouvrirSession(sb: SupabaseClient, x: Demande, o: { formateur: string | null; demandeMail: boolean; existante?: string | null }) {
  const d = x.donnees, seances = demiJournees(d);
  if (!x.salaries_pdc.length || !d.intitule || !seances) throw new Error("Complétez d'abord l'intitulé, les dates, les horaires, la durée et les personnes à former.");
  let session = x.dossiers.session_id;
  if (!session && o.existante) {
    const { data, error } = await sb.from("dossiers").update({ session_id: o.existante }).eq("id", x.dossier_id).is("session_id", null).select("id");
    if (error || !data.length) throw new Error(error?.message ?? "La session vient d'être choisie par quelqu'un d'autre. Rechargez la page.");
    if (o.demandeMail) await sb.from("sessions").update({ demande_mail: true }).eq("id", o.existante);
    session = o.existante;
  }
  if (!session) {
    if (!o.formateur) throw new Error("Choisissez le formateur.");
    const particulier = client(d) === "particulier";
    const { data: s, error } = await sb.from("sessions").insert({
      intitule: (particulier ? d.intitule : `${d.intitule} · ${d.denomination}`).slice(0, 200), formation_id: x.dossiers.formations?.id ?? null, organisme_id: x.dossiers.organismes?.id ?? null, date_debut: d.debut, date_fin: d.fin,
      lieu: lieu(d), distanciel: d.modalite === "distance", formateur_id: o.formateur, demande_mail: o.demandeMail, qualiopi_infos: infosDocuments(d),
    }).select("id").single();
    if (error) throw new Error(error.message);
    const { error: e2 } = await sb.from("seances").insert(seances.map((q) => ({ ...q, session_id: s.id })));
    const { data: relie, error: e3 } = e2 ? { data: null, error: e2 } : await sb.from("dossiers").update({ session_id: s.id }).eq("id", x.dossier_id).is("session_id", null).select("id");
    if (e3 || !relie?.length) { await sb.from("sessions").delete().eq("id", s.id); throw new Error(e3?.message ?? "La session vient d'être créée par quelqu'un d'autre. Rechargez la page."); }
    session = s.id as string;
  }
  const { error } = await sb.from("session_apprenants").upsert(x.salaries_pdc.map((s) => ({ session_id: session, apprenant_id: s.apprenant_id })), { onConflict: "session_id,apprenant_id", ignoreDuplicates: true });
  if (error) throw new Error(error.message);
  return session;
}

/** Le représentant de l'organisme signe une fois les certificats, une fois les attestations : sa signature est posée sur chaque page. */
export async function demanderFin(x: Demande, signatures: { titre: string; statut: string; groupe: string | null }[], par: string | null): Promise<Lancee> {
  const d = x.donnees, { organisme: o } = lireOrganisme(x.dossiers.organismes), formes = stagiairesFormes(parOrdre(x.salaries_pdc));
  if (!formes.length) throw new Error("Enregistrez d'abord les heures suivies et les résultats.");
  if (!o.representant_email) throw new Error("Il manque l'e-mail du représentant de l'organisme (fiche de l'organisme).");
  let echec: string | null = null;
  for (const [doc, creer] of [["certificats", certificatsPdc], ["attestations", attestationsPdc]] as const) {
    if (circuits(signatures, doc)) continue;
    const { octets, zones } = await creer(d, formes, o);
    echec = await lancerCircuit({ titre: `${TITRES[doc]} · ${d.denomination} · ${d.intitule}`, octets, dossierId: x.dossier_id, par, signataires: [{ nom: o.representant_nom, email: o.representant_email, zone: zones }] }) ?? echec;
  }
  return { echec, signataire: o.representant_nom, organisme: o.representant_nom };
}

export const heuresPrevues = (d: Donnees) => nombre(d.heures) ?? 0;
