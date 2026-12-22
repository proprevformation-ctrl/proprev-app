import * as XLSX from "xlsx";
import { STATUTS_DOSSIER, STATUTS_TACHE, TYPES_DOSSIER } from "./format";

/**
 * Import de données : lit un classeur Excel ou un texte collé, compare avec la base et prépare les écritures.
 * Règle : on crée ce qui manque et on complète les cases vides. On n'écrase jamais une valeur déjà saisie.
 */

export type Ligne = Record<string, string>;
export type Feuilles = Record<string, Ligne[]>;
type Valeur = string | number | boolean | null;
export type Enreg = Record<string, Valeur> & { id: string };
export type Base = Record<string, Enreg[]>;
export type Refus = { feuille: string; ligne: number; raison: string };
export type Plan = {
  creations: { table: string; lignes: Record<string, Valeur>[] }[];
  complements: { table: string; id: string; valeurs: Record<string, Valeur> }[];
  liens: { dossier_id: string; apprenant_id: string }[];
  bilan: { feuille: string; crees: number; completes: number; inchanges: number }[];
  refus: Refus[];
};

type Genre = "texte" | "nombre" | "date" | "oui_non" | "siret" | Record<string, string>;
type Colonne = { champ: string; genre?: Genre; ref?: string; defaut?: Valeur };
type Def = { feuille: string; table: string; obligatoire: string; colonnes: Record<string, Colonne>; cles: (v: Record<string, Valeur>) => (string | null)[] };

/** Minuscules, sans accents ni ponctuation : « Tâches » et « taches » se valent. */
export const cle = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const t = (champ: string): Colonne => ({ champ });
const n = (champ: string): Colonne => ({ champ, genre: "nombre" });
const d = (champ: string): Colonne => ({ champ, genre: "date" });
const r = (champ: string, ref: string): Colonne => ({ champ, ref });
const k = (...p: Valeur[]) => (p.every((x) => x !== null && x !== undefined && x !== "") ? p.map((x) => cle(x)).join("|") : null);

/** L'ordre compte : une feuille ne renvoie qu'à celles qui la précèdent. */
export const FEUILLES: Def[] = [
  { feuille: "Entreprises", table: "entreprises", obligatoire: "nom", cles: (v) => [k("s", v.siret), k("n", v.nom)],
    colonnes: { nom: t("nom"), siret: { champ: "siret", genre: "siret" }, opco: t("opco"), effectif: n("effectif"), dirigeant: t("dirigeant"), activite: t("activite"), apporteur: t("apporteur"), "compte opco": t("compte_opco"), adresse: t("adresse"), notes: t("notes") } },
  { feuille: "Contacts", table: "contacts", obligatoire: "nom", cles: (v) => [k(v.entreprise_id, v.nom)],
    colonnes: { entreprise: r("entreprise_id", "entreprises"), nom: t("nom"), fonction: t("fonction"), email: t("email"), telephone: t("telephone"), consentement: { champ: "consentement_prospection", genre: "oui_non", defaut: false } } },
  { feuille: "Affaires", table: "affaires", obligatoire: "titre", cles: (v) => [k(v.entreprise_id ?? "aucune", v.titre)],
    colonnes: { entreprise: r("entreprise_id", "entreprises"), titre: t("titre"), etape: { champ: "etape", defaut: "prospect", genre: { prospect: "Prospect", contact: "Contact", devis: "Devis", financement: "Financement", gagnee: "Gagnée", perdue: "Perdue" } }, montant: n("montant"), probabilite: n("probabilite"), "prochaine action": t("prochaine_action"), "prochaine date": d("prochaine_date") } },
  { feuille: "Formations", table: "formations", obligatoire: "intitule", cles: (v) => [k(v.intitule)],
    colonnes: { intitule: t("intitule"), "duree heures": n("duree_heures"), "prix ht": n("prix_ht"), certification: t("certification"), "code certification": t("code_certification"), objectifs: t("objectifs"), prerequis: t("prerequis"), modalites: t("modalites") } },
  { feuille: "Formateurs", table: "formateurs", obligatoire: "nom", cles: (v) => [k(v.nom)],
    colonnes: { nom: t("nom"), email: t("email"), telephone: t("telephone"), statut: { champ: "statut", defaut: "prestataire", genre: { salarie: "Salarié", prestataire: "Prestataire" } }, siret: { champ: "siret", genre: "siret" }, nda: t("nda"), "tarif jour": n("tarif_jour"), specialites: t("specialites") } },
  { feuille: "Sessions", table: "sessions", obligatoire: "intitule", cles: (v) => [k(v.intitule)],
    colonnes: { intitule: t("intitule"), formation: r("formation_id", "formations"), organisme: r("organisme_id", "organismes"), formateur: r("formateur_id", "formateurs"), "date debut": d("date_debut"), "date fin": d("date_fin"), lieu: t("lieu"), distanciel: { champ: "distanciel", genre: "oui_non", defaut: false } } },
  { feuille: "Dossiers", table: "dossiers", obligatoire: "reference", cles: (v) => [k(v.reference)],
    colonnes: { reference: t("reference"), entreprise: r("entreprise_id", "entreprises"), organisme: r("organisme_id", "organismes"), session: r("session_id", "sessions"), formation: r("formation_id", "formations"), type: { champ: "type", genre: TYPES_DOSSIER, defaut: "pdc" }, financeur: t("financeur"), "numero financeur": t("numero_financeur"), statut: { champ: "statut", genre: STATUTS_DOSSIER, defaut: "a_preparer" }, "date depot": d("date_depot"), "date debut": d("date_debut"), "date fin": d("date_fin"), "montant demande": n("montant_demande"), "montant accorde": n("montant_accorde"), notes: t("notes") } },
  { feuille: "Apprenants", table: "apprenants", obligatoire: "nom", cles: (v) => [k("m", v.email), k("n", v.nom, v.prenom ?? "-")],
    colonnes: { nom: t("nom"), prenom: t("prenom"), email: t("email"), telephone: t("telephone"), entreprise: r("entreprise_id", "entreprises"), "etat dossier": { champ: "etat_dossier", defaut: "Rien reçu", genre: { Complet: "Complet", "À compléter": "À compléter", "Rien reçu": "Rien reçu", Abandon: "Abandon" } }, "pieces manquantes": t("pieces_manquantes") } },
  { feuille: "Factures", table: "factures", obligatoire: "numero", cles: (v) => [k(v.numero)],
    colonnes: { numero: t("numero"), dossier: r("dossier_id", "dossiers"), "date facture": d("date_facture"), payeur: t("payeur"), "montant ht": n("montant_ht"), canal: { champ: "canal", defaut: "opco", genre: { opco: "Portail OPCO", chorus_pro: "Chorus Pro", entreprise: "Entreprise", france_travail: "France Travail", cdc: "Caisse des Dépôts" } }, statut: { champ: "statut", defaut: "emise", genre: { brouillon: "Brouillon", emise: "Émise", payee: "Payée", annulee: "Annulée" } } } },
  { feuille: "Tâches", table: "taches", obligatoire: "titre", cles: (v) => [k(v.titre)],
    colonnes: { titre: t("titre"), echeance: d("echeance"), priorite: n("priorite"), statut: { champ: "statut", genre: STATUTS_TACHE, defaut: "a_faire" }, dossier: r("dossier_id", "dossiers"), entreprise: r("entreprise_id", "entreprises") } },
];

/** Tables à lire avant de préparer l'import. */
export const TABLES_LUES = ["organismes", ...FEUILLES.map((f) => f.table)];

const nomDe: Record<string, string> = { organismes: "nom", entreprises: "nom", formations: "intitule", formateurs: "nom", sessions: "intitule", dossiers: "reference" };

function ranger(brut: Record<string, unknown[][]>): Feuilles {
  const sortie: Feuilles = {};
  for (const [nom, lignes] of Object.entries(brut)) {
    const def = FEUILLES.find((f) => cle(f.feuille) === cle(nom));
    if (!def || !lignes.length) continue;
    const entetes = lignes[0].map(cle);
    sortie[def.feuille] = lignes.slice(1).map((l) => Object.fromEntries(entetes.map((e, i) => [e, String(l[i] ?? "").trim()]).filter(([e]) => e)));
  }
  return sortie;
}

export function lireClasseur(octets: ArrayBuffer): Feuilles {
  const wb = XLSX.read(octets, { cellDates: false });
  return ranger(Object.fromEntries(wb.SheetNames.map((s) => [s, XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[s], { header: 1, raw: false, dateNF: "yyyy-mm-dd", defval: "" })])));
}

/** Texte collé : « # Entreprises », puis une ligne d'en-têtes et les lignes, colonnes séparées par des tabulations ou des barres |. */
export function lireTexte(texte: string): Feuilles {
  const brut: Record<string, unknown[][]> = {};
  let courant = "";
  for (const l of texte.split(/\r?\n/)) {
    if (!l.trim()) continue;
    if (l.startsWith("#")) { courant = l.slice(1).trim(); brut[courant] ??= []; continue; }
    if (courant) brut[courant].push(l.split(l.includes("\t") ? "\t" : "|"));
  }
  return ranger(brut);
}

function dateIso(s: string) {
  const fr = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  const iso = fr ? `${fr[3]}-${fr[2].padStart(2, "0")}-${fr[1].padStart(2, "0")}` : s;
  const x = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(iso + "T00:00:00Z") : null;
  if (!x || Number.isNaN(x.getTime()) || x.toISOString().slice(0, 10) !== iso) throw new Error(`date illisible « ${s} »`);
  return iso;
}

function convertir(s: string, genre: Genre = "texte"): Valeur {
  if (genre === "texte") return s;
  if (genre === "date") return dateIso(s);
  if (genre === "oui_non") return ["oui", "x", "1", "true"].includes(cle(s));
  if (genre === "siret") {
    const c = s.replace(/\D/g, "");
    if (c.length !== 14 && c.length !== 9) throw new Error(`SIRET à 14 chiffres attendu, lu « ${s} »`);
    return c;
  }
  if (genre === "nombre") {
    const x = Number(s.replace(/[\s\u00a0\u202f€]/g, "").replace(",", "."));
    if (Number.isNaN(x)) throw new Error(`nombre illisible « ${s} »`);
    return x;
  }
  const code = Object.keys(genre).find((c) => cle(c) === cle(s) || cle(genre[c]) === cle(s));
  if (!code) throw new Error(`valeur inconnue « ${s} »`);
  return code;
}

export function preparer(feuilles: Feuilles, base: Base, liensExistants: Set<string>, nouvelId: () => string = () => crypto.randomUUID()): Plan {
  const plan: Plan = { creations: [], complements: [], liens: [], bilan: [], refus: [] };
  const parNom: Record<string, Map<string, string>> = {};
  for (const [table, champ] of Object.entries(nomDe)) parNom[table] = new Map((base[table] ?? []).map((e) => [cle(e[champ]), e.id]));
  const liens = new Set(liensExistants);

  for (const def of FEUILLES) {
    const lignes = feuilles[def.feuille];
    if (!lignes) continue;
    const index = new Map<string, Enreg>();
    const indexer = (e: Enreg) => { for (const c of def.cles(e)) if (c && !index.has(c)) index.set(c, e); };
    (base[def.table] ?? []).forEach(indexer);
    const nouveaux = new Map<string, Enreg>();
    const complets = new Map<string, Record<string, Valeur>>();
    let inchanges = 0;

    lignes.forEach((l, i) => {
      if (Object.values(l).every((v) => !v)) return;
      try {
        const lu: Record<string, Valeur> = {};
        for (const [entete, col] of Object.entries(def.colonnes)) {
          const s = l[entete];
          if (!s) continue;
          if (col.ref) {
            const id = parNom[col.ref].get(cle(s));
            if (!id) throw new Error(`« ${s} » est introuvable (${entete})`);
            lu[col.champ] = id;
          } else lu[col.champ] = convertir(s, col.genre);
        }
        if (!lu[def.obligatoire]) throw new Error(`la colonne « ${def.obligatoire} » est vide`);
        if (def.table === "factures" && lu.montant_ht == null) throw new Error("le montant HT est vide");
        if (def.table === "factures" && !lu.date_facture) throw new Error("la date de facture est vide");
        let e = def.cles(lu).filter((c): c is string => !!c).map((c) => index.get(c)).find(Boolean);
        if (!e) {
          const defauts = Object.fromEntries(Object.values(def.colonnes).filter((c) => c.defaut !== undefined).map((c) => [c.champ, c.defaut as Valeur]));
          e = { ...defauts, ...lu, id: nouvelId() } as Enreg;
          nouveaux.set(e.id, e);
        } else {
          const ajout: Record<string, Valeur> = {};
          for (const [champ, v] of Object.entries(lu)) if (e[champ] === null || e[champ] === undefined || e[champ] === "") ajout[champ] = v;
          if (!Object.keys(ajout).length) inchanges++;
          Object.assign(e, ajout);
          if (Object.keys(ajout).length && !nouveaux.has(e.id)) complets.set(e.id, { ...complets.get(e.id), ...ajout });
        }
        indexer(e);
        if (nomDe[def.table]) parNom[def.table].set(cle(e[nomDe[def.table]]), e.id);
        if (def.table === "apprenants" && l.dossier) for (const ref of l.dossier.split(";").map((x) => x.trim()).filter(Boolean)) {
          const dossier_id = parNom.dossiers.get(cle(ref));
          if (!dossier_id) { plan.refus.push({ feuille: def.feuille, ligne: i + 2, raison: `dossier « ${ref} » introuvable : la personne est gardée, sans ce lien` }); continue; }
          const c = `${dossier_id}|${e.id}`;
          if (!liens.has(c)) { liens.add(c); plan.liens.push({ dossier_id, apprenant_id: e.id }); }
        }
      } catch (err) {
        plan.refus.push({ feuille: def.feuille, ligne: i + 2, raison: (err as Error).message });
      }
    });

    if (nouveaux.size) {
      // PostgREST exige les mêmes colonnes sur toutes les lignes d'un envoi groupé
      const champs = ["id", ...Object.values(def.colonnes).map((c) => c.champ)];
      plan.creations.push({ table: def.table, lignes: [...nouveaux.values()].map((e) => Object.fromEntries(champs.map((c) => [c, e[c] ?? null]))) });
    }
    for (const [id, valeurs] of complets) plan.complements.push({ table: def.table, id, valeurs });
    plan.bilan.push({ feuille: def.feuille, crees: nouveaux.size, completes: complets.size, inchanges });
  }
  return plan;
}
