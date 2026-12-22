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

type LigneD = Omit<Dossier, "entreprise" | "intitule" | "duree_heures" | "certification" | "distanciel" | "nb_apprenants" | "saisie"> & {
  entreprises: { nom: string } | null; formations: { intitule: string; duree_heures: number | null; certification: string | null } | null;
  sessions: { intitule: string; distanciel: boolean } | null; dossier_apprenants: { count: number }[];
};
type LigneF = Omit<Facture, "saisie" | "dossier"> & { dossiers: { id: string; reference: string | null; type: string; organisme_id: string | null; date_debut: string | null; date_fin: string | null; entreprises: { nom: string } | null } | null };
type SaisieF = { facture_id: string; ligne: string | null; montant_autre: number | null; annee_autre: number | null };

const CHAMPS_F = "id, numero, date_facture, payeur, montant_ht, canal, statut, dossiers(id, reference, type, organisme_id, date_debut, date_fin, entreprises(nom))";

/** Lit dossiers, factures et saisies de l'exercice, puis calcule le bilan. */
export async function chargerBpf(sb: SupabaseClient, ex: Exercice): Promise<Bilan> {
  const [dossiers, saisiesD, facturesEx, saisiesF] = await Promise.all([
    // dossiers sans dates compris : ils sont signalés à l'écran
    tout<LigneD>((a, b) => sb.from("dossiers")
      .select("id, reference, type, statut, date_debut, date_fin, organisme_id, entreprises(nom), formations(intitule, duree_heures, certification), sessions(intitule, distanciel), dossier_apprenants(count)")
      .or(`date_debut.is.null,date_debut.lte.${ex.fin}`).or(`date_fin.is.null,date_fin.gte.${ex.debut}`).order("date_debut").order("id").range(a, b)),
    tout<Saisie & { dossier_id: string }>((a, b) => sb.from("bpf_dossiers").select("*").eq("annee", ex.annee).order("dossier_id").range(a, b)),
    tout<LigneF>((a, b) => sb.from("factures").select(CHAMPS_F).gte("date_facture", ex.debut).lte("date_facture", ex.fin).order("date_facture").order("id").range(a, b)),
    tout<SaisieF>((a, b) => sb.from("bpf_factures").select("*").order("facture_id").range(a, b)),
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
      distanciel: !!d.sessions?.distanciel, nb_apprenants: d.dossier_apprenants[0]?.count ?? 0, saisie: parDossier.get(d.id) ?? null,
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
