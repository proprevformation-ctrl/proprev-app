import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { calculerBpf, type Bilan, type Dossier, type Exercice, type Facture, type Saisie } from "./bpf";

/** Supabase rend 1000 lignes au plus par requête : on lit page par page pour ne rien oublier. */
async function tout<T>(requete: (de: number, a: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const lignes: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await requete(de, de + 999);
    if (error) throw new Error(error.message);
    const page = (data ?? []) as T[];
    lignes.push(...page);
    if (page.length < 1000) return lignes;
  }
}

type LigneD = Omit<Dossier, "entreprise" | "intitule" | "duree_heures" | "certification" | "distanciel" | "nb_apprenants" | "emargement" | "saisie"> & {
  entreprises: { nom: string } | null; formations: { intitule: string; duree_heures: number | null; certification: string | null } | null;
  sessions: { intitule: string; distanciel: boolean } | null; session_id: string | null; dossier_apprenants: { apprenant_id: string }[];
};
type LigneF = Omit<Facture, "saisie" | "dossier"> & { dossiers: { id: string; reference: string | null; type: string; organisme_id: string | null; date_debut: string | null; date_fin: string | null; entreprises: { nom: string } | null } | null };
type SaisieF = { facture_id: string; ligne: string | null; montant_autre: number | null; annee_autre: number | null };

const CHAMPS_F = "id, numero, date_facture, payeur, montant_ht, canal, statut, dossiers(id, reference, type, organisme_id, date_debut, date_fin, entreprises(nom))";

type Seance = {
  session_id: string; debut: string; fin: string; cloturee_le: string | null;
  emargements: { apprenant_id: string | null; formateur_id: string | null; annule_le: string | null; confirme_le: string | null; formateurs: { statut: string } | null }[];
};

const lireSeances = (sb: SupabaseClient, ex: Exercice, organisme?: string) => tout<Seance>((a, b) => {
  const r = sb.from("seances").select("session_id, debut, fin, cloturee_le, emargements(apprenant_id, formateur_id, annule_le, confirme_le, formateurs(statut)), sessions!inner(organisme_id)").gte("date", ex.debut).lte("date", ex.fin);
  return (organisme ? r.eq("sessions.organisme_id", organisme) : r).order("id").range(a, b);
});

const dureeH = (s: Seance) => { const min = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5)); return (min(s.fin) - min(s.debut)) / 60; };

/** Heures signées par les apprenants du dossier et confirmées par le formateur, sur les séances de l'exercice. */
function emargementDossier(d: LigneD, seances: Seance[]) {
  const ici = seances.filter((s) => s.session_id === d.session_id);
  if (!ici.length) return null;
  const inscrits = new Set(d.dossier_apprenants.map((x) => x.apprenant_id));
  const heures = ici.reduce((t, s) => t + dureeH(s) * s.emargements.filter((e) => !e.annule_le && e.confirme_le && e.apprenant_id && inscrits.has(e.apprenant_id)).length, 0);
  return { heures: Math.round(heures * 100) / 100, complet: ici.every((s) => s.cloturee_le) };
}

/** Formateurs ayant signé pendant l'exercice : aide à remplir le cadre E. */
export async function heuresFormateurs(sb: SupabaseClient, ex: Exercice) {
  const r = { salarie: { ids: new Set<string>(), heures: 0 }, prestataire: { ids: new Set<string>(), heures: 0 } };
  for (const s of await lireSeances(sb, ex, ex.organisme_id)) for (const e of s.emargements) {
    if (e.annule_le || !e.formateur_id) continue;
    const g = r[e.formateurs?.statut === "salarie" ? "salarie" : "prestataire"];
    g.ids.add(e.formateur_id);
    g.heures += dureeH(s);
  }
  return { internes: r.salarie.ids.size, heuresInternes: r.salarie.heures, externes: r.prestataire.ids.size, heuresExternes: r.prestataire.heures };
}

/** Lit dossiers, factures et saisies de l'exercice, puis calcule le bilan. */
export async function chargerBpf(sb: SupabaseClient, ex: Exercice): Promise<Bilan> {
  const [dossiers, saisiesD, facturesEx, saisiesF, seances] = await Promise.all([
    // dossiers sans dates compris : ils sont signalés à l'écran
    tout<LigneD>((a, b) => sb.from("dossiers")
      .select("id, reference, type, statut, date_debut, date_fin, organisme_id, session_id, entreprises(nom), formations(intitule, duree_heures, certification), sessions(intitule, distanciel), dossier_apprenants(apprenant_id)")
      .or(`date_debut.is.null,date_debut.lte.${ex.fin}`).or(`date_fin.is.null,date_fin.gte.${ex.debut}`).order("date_debut").order("id").range(a, b)),
    tout<Saisie & { dossier_id: string }>((a, b) => sb.from("bpf_dossiers").select("*").eq("annee", ex.annee).order("dossier_id").range(a, b)),
    tout<LigneF>((a, b) => sb.from("factures").select(CHAMPS_F).gte("date_facture", ex.debut).lte("date_facture", ex.fin).order("date_facture").order("id").range(a, b)),
    tout<SaisieF>((a, b) => sb.from("bpf_factures").select("*").order("facture_id").range(a, b)),
    lireSeances(sb, ex),
  ]);
  const parFacture = new Map(saisiesF.map((s) => [s.facture_id, s]));
  const connues = new Set(facturesEx.map((f) => f.id));
  const reports = saisiesF.filter((s) => s.annee_autre === ex.annee && !connues.has(s.facture_id)).map((s) => s.facture_id);
  const facturesReport: LigneF[] = [];
  for (let i = 0; i < reports.length; i += 100) {
    const { data, error } = await sb.from("factures").select(CHAMPS_F).in("id", reports.slice(i, i + 100));
    if (error) throw new Error(error.message);
    facturesReport.push(...(data as unknown as LigneF[]));
  }
  const parDossier = new Map(saisiesD.map((s) => [s.dossier_id, s]));
  return calculerBpf(
    ex,
    dossiers.map((d) => ({
      ...d, entreprise: d.entreprises?.nom ?? null, intitule: d.formations?.intitule ?? d.sessions?.intitule ?? null,
      duree_heures: d.formations?.duree_heures ?? null, certification: d.formations?.certification ?? null,
      distanciel: !!d.sessions?.distanciel, nb_apprenants: d.dossier_apprenants.length, emargement: emargementDossier(d, seances), saisie: parDossier.get(d.id) ?? null,
    })),
    [...facturesEx, ...facturesReport].map((f) => ({
      ...f, saisie: parFacture.get(f.id) ?? null,
      dossier: f.dossiers && { ...f.dossiers, entreprise: f.dossiers.entreprises?.nom ?? null, recue: parDossier.get(f.dossiers.id)?.sous_traitance === "recue" },
    })),
  );
}

export type LigneExercice = Exercice & { depose_le: string | null; instantane: Bilan | null; organismes: { nom: string; nda: string | null; siret: string | null } | null };

/** L'exercice et son bilan : chiffres figés s'il est déposé, calculés sinon. */
export async function lireBpf(sb: SupabaseClient, id: string): Promise<{ ex: LigneExercice; bilan: Bilan } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await sb.from("bpf_exercices").select("*, organismes(nom, nda, siret)").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const ex = data as unknown as LigneExercice;
  return { ex, bilan: ex.instantane ?? (await chargerBpf(sb, ex)) };
}
