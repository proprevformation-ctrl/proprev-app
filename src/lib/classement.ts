import { opco } from "@/data/opco";
import { STATUTS_DOSSIER, TYPES_DOSSIER } from "./format";

/** Classement des dossiers : type de financement, puis promotion (ou OPCO puis session pour le PDC). Fonctions pures. */
export type Dossier = {
  id: string; reference: string | null; type: string; financeur: string | null; numero_financeur: string | null; statut: string;
  date_debut: string | null; date_fin: string | null; montant_demande: number | null; montant_accorde: number | null;
  session_id: string | null; formation_id: string | null;
  entreprises: { nom: string; opco: string | null } | null;
  formations: { intitule: string } | null;
  sessions: { intitule: string; date_debut: string | null; date_fin: string | null } | null;
  dossier_apprenants: { apprenants: { nom: string; prenom: string | null } | null }[];
};
export type Promotion = { cle: string; nom: string; type: string; debut: string | null; fin: string | null; dossiers: Dossier[] };
export type Groupe = { cle: string; nom: string; debut: string | null; fin: string | null; promotions: Promotion[]; nb: number };
export type Classe = { type: string; nom: string; parOpco: boolean; groupes: Groupe[]; nb: number; personnes: number };
/** `statut` : un statut de dossier, « en_cours » (ni payé, ni refusé, ni annulé) ou « tous ». */
export type Filtres = { statut?: string; type?: string; q?: string; groupe?: string };

export const TYPES_ORDRE = ["alternance", "contrat_pro", "pdc", ...Object.keys(TYPES_DOSSIER).filter((t) => !["alternance", "contrat_pro", "pdc"].includes(t))];
export const NOMS_TYPES: Record<string, string> = { ...TYPES_DOSSIER, alternance: "Contrats d'apprentissage", contrat_pro: "Contrats de professionnalisation" };
const STATUTS_ORDRE = Object.keys(STATUTS_DOSSIER);
/** Dossiers terminés : rangés hors de la vue de tous les jours, toujours visibles dans « Tous ». */
export const CLOS = ["paye", "refuse", "annule"];
/** Étapes proposées en haut de la liste. */
export const ETAPES: Record<string, string> = { en_cours: "En cours", ...STATUTS_DOSSIER, tous: "Tous" };
export const aEtape = (d: Pick<Dossier, "statut">, etape = "tous") => etape === "tous" || (etape === "en_cours" ? !CLOS.includes(d.statut) : d.statut === etape);
/** Types rangés par financeur d'abord : les sessions courtes d'une même branche se suivent ensemble. */
const PAR_OPCO = ["pdc"];
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

export const nomMois = (aaaaMm: string) => `${MOIS[Number(aaaaMm.slice(5, 7)) - 1]} ${aaaaMm.slice(0, 4)}`;
export const personnes = (d: Dossier) => d.dossier_apprenants.flatMap((l) => (l.apprenants ? [`${l.apprenants.nom} ${l.apprenants.prenom ?? ""}`.trim()] : [])).sort((a, b) => a.localeCompare(b, "fr"));
export const nomOpco = (d: Dossier) => {
  const saisi = d.financeur?.trim() || d.entreprises?.opco?.trim();
  return opco(saisi)?.nom ?? saisi ?? "OPCO à préciser";
};
const simple = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const min = (l: (string | null)[]) => l.filter((x): x is string => !!x).sort()[0] ?? null;
const max = (l: (string | null)[]) => l.filter((x): x is string => !!x).sort().at(-1) ?? null;

/** Clé et nom de la promotion d'un dossier. Sans session rattachée, on regroupe la même formation commençant le même mois (le même jour pour le PDC). */
export function promotionDe(d: Dossier) {
  if (d.session_id && d.sessions) return { cle: `${d.type}-${d.session_id}`, nom: d.sessions.intitule };
  const formation = d.formations?.intitule;
  if (!formation && !d.date_debut) return { cle: `${d.type}-sans`, nom: "Session à préciser" };
  const quand = d.date_debut?.slice(0, PAR_OPCO.includes(d.type) ? 10 : 7) ?? "";
  return { cle: `${d.type}-${d.formation_id ?? "x"}-${quand}`, nom: `${formation ?? "Formation à préciser"}${quand.length === 7 ? `, ${nomMois(quand)}` : ""}` };
}
const cleOpco = (d: Dossier) => `${d.type}-opco-${simple(nomOpco(d)).replace(/[^a-z0-9]+/g, "-")}`;

export function filtrer(dossiers: Dossier[], f: Filtres) {
  const mots = simple(f.q ?? "").split(/\s+/).filter(Boolean);
  return dossiers.filter((d) => {
    if (!aEtape(d, f.statut)) return false;
    if (f.type && d.type !== f.type) return false;
    if (f.groupe && promotionDe(d).cle !== f.groupe && !(PAR_OPCO.includes(d.type) && cleOpco(d) === f.groupe)) return false;
    if (!mots.length) return true;
    const texte = simple([d.reference, d.numero_financeur, d.financeur, d.entreprises?.nom, promotionDe(d).nom, d.formations?.intitule, ...personnes(d)].join(" "));
    return mots.every((x) => texte.includes(x));
  });
}

export function promotions(dossiers: Dossier[]): Promotion[] {
  const par = new Map<string, Promotion>();
  for (const d of dossiers) {
    const { cle, nom } = promotionDe(d);
    if (!par.has(cle)) par.set(cle, { cle, nom, type: d.type, debut: null, fin: null, dossiers: [] });
    par.get(cle)!.dossiers.push(d);
  }
  for (const p of par.values()) {
    const s = p.dossiers.find((d) => d.session_id && d.sessions)?.sessions;
    p.debut = s?.date_debut ?? min(p.dossiers.map((d) => d.date_debut));
    p.fin = s?.date_fin ?? max(p.dossiers.map((d) => d.date_fin)) ?? p.debut;
    if (p.debut && p.fin && p.fin < p.debut) p.fin = p.debut;
    p.dossiers.sort((a, b) => STATUTS_ORDRE.indexOf(a.statut) - STATUTS_ORDRE.indexOf(b.statut) || libelle(a).localeCompare(libelle(b), "fr"));
  }
  // les plus récentes d'abord ; sans date, tout en haut : il y a quelque chose à compléter
  return [...par.values()].sort((a, b) => (b.debut ?? "9999").localeCompare(a.debut ?? "9999") || a.nom.localeCompare(b.nom, "fr"));
}

export const libelle = (d: Dossier) => personnes(d)[0] ?? d.reference ?? d.numero_financeur ?? "Sans référence";
export const nbPersonnes = (l: Dossier[]) => new Set(l.flatMap(personnes)).size;

export function classer(dossiers: Dossier[]): Classe[] {
  return TYPES_ORDRE.flatMap((type) => {
    const l = dossiers.filter((d) => d.type === type);
    if (!l.length) return [];
    const parOpco = PAR_OPCO.includes(type);
    const groupes: Groupe[] = parOpco
      ? [...Map.groupBy(l, cleOpco)].map(([cle, ds]) => ({ cle, nom: nomOpco(ds[0]), debut: null, fin: null, promotions: promotions(ds), nb: ds.length })).sort((a, b) => a.nom.localeCompare(b.nom, "fr"))
      : promotions(l).map((p) => ({ cle: p.cle, nom: p.nom, debut: p.debut, fin: p.fin, promotions: [p], nb: p.dossiers.length }));
    return [{ type, nom: NOMS_TYPES[type], parOpco, groupes, nb: l.length, personnes: nbPersonnes(l) }];
  });
}

/** Nombre de dossiers par statut, dans l'ordre du parcours. */
export const parStatut = (l: Dossier[]) => STATUTS_ORDRE.map((s) => [s, l.filter((d) => d.statut === s).length] as const).filter(([, n]) => n);

// ---------- Calendrier ----------
export type Barre = { p: Promotion; de: number; a: number; ligne: number; debute: boolean; finit: boolean };
export type Semaine = { jours: string[]; barres: Barre[]; lignes: number };

const plus = (iso: string, n: number) => new Date(Date.parse(iso + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
export const moisVoisin = (mois: string, n: number) => new Date(Date.UTC(Number(mois.slice(0, 4)), Number(mois.slice(5, 7)) - 1 + n, 1)).toISOString().slice(0, 7);
export const datees = (l: Promotion[]) => l.filter((p): p is Promotion & { debut: string; fin: string } => !!p.debut && !!p.fin);

/** Semaines (lundi à dimanche) d'un mois, chaque promotion occupant une barre sans chevauchement. */
export function semaines(mois: string, l: Promotion[]): Semaine[] {
  const premier = `${mois}-01`, suivant = `${moisVoisin(mois, 1)}-01`;
  const res: Semaine[] = [];
  const triees = datees(l).sort((a, b) => a.debut.localeCompare(b.debut) || b.fin.localeCompare(a.fin));
  for (let lundi = plus(premier, -((new Date(premier + "T00:00:00Z").getUTCDay() + 6) % 7)); lundi < suivant; lundi = plus(lundi, 7)) {
    const jours = Array.from({ length: 7 }, (_, i) => plus(lundi, i));
    const occupe: number[] = [], barres: Barre[] = [];
    for (const p of triees) {
      if (p.fin < jours[0] || p.debut > jours[6]) continue;
      const de = Math.max(0, jours.indexOf(p.debut)), a = p.fin > jours[6] ? 6 : jours.indexOf(p.fin);
      let ligne = occupe.findIndex((fin) => fin < de);
      if (ligne < 0) ligne = occupe.length;
      occupe[ligne] = a;
      barres.push({ p, de, a, ligne, debute: p.debut >= jours[0], finit: p.fin <= jours[6] });
    }
    res.push({ jours, barres, lignes: occupe.length });
  }
  return res;
}

/** Part d'une année occupée par chaque promotion : position et largeur entre 0 et 1. */
export function annee(an: string, l: Promotion[]) {
  const debut = Date.parse(`${an}-01-01T00:00:00Z`), total = Date.parse(`${Number(an) + 1}-01-01T00:00:00Z`) - debut;
  return datees(l).filter((p) => p.debut <= `${an}-12-31` && p.fin >= `${an}-01-01`)
    .sort((a, b) => TYPES_ORDRE.indexOf(a.type) - TYPES_ORDRE.indexOf(b.type) || a.debut.localeCompare(b.debut))
    .map((p) => {
      const x = Math.max(0, (Date.parse(p.debut + "T00:00:00Z") - debut) / total);
      return { p, x, l: Math.min(1, (Date.parse(p.fin + "T00:00:00Z") + 864e5 - debut) / total) - x };
    });
}

export const nomBarre = (p: Promotion) => {
  const n = nbPersonnes(p.dossiers);
  return `${p.nom} (${n ? `${n} pers.` : `${p.dossiers.length} dossier${p.dossiers.length > 1 ? "s" : ""}`})`;
};

/** Fichier d'agenda (RFC 5545) pour Google Agenda, Outlook ou le téléphone. Sans nom de personne : un agenda se partage facilement. */
export function agenda(l: Promotion[], maintenant: Date) {
  const texte = (t: string) => t.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");
  const jour = (iso: string) => iso.replaceAll("-", "");
  // 75 octets au plus par ligne, sans couper un caractère accentué
  const plier = (t: string) => {
    const lignes: string[] = [];
    let ligne = "", octets = 0;
    for (const c of t) {
      const n = Buffer.byteLength(c);
      if (octets + n > 74) { lignes.push(ligne); ligne = " "; octets = 1; }
      ligne += c; octets += n;
    }
    return [...lignes, ligne].join("\r\n");
  };
  const estampille = maintenant.toISOString().replace(/[-:]|\.\d+/g, "");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Proprev Formation//Cockpit//FR", "CALSCALE:GREGORIAN",
    ...datees(l).flatMap((p) => ["BEGIN:VEVENT", `UID:${p.cle}@cockpit-proprev`, `DTSTAMP:${estampille}`, `DTSTART;VALUE=DATE:${jour(p.debut)}`, `DTEND;VALUE=DATE:${jour(plus(p.fin, 1))}`,
      `SUMMARY:${texte(nomBarre(p))}`, `DESCRIPTION:${texte(`${NOMS_TYPES[p.type]} : ${parStatut(p.dossiers).map(([s, n]) => `${n} ${STATUTS_DOSSIER[s].toLowerCase()}`).join(", ")}`)}`, "TRANSP:TRANSPARENT", "END:VEVENT"]),
    "END:VCALENDAR", ""].map(plier).join("\r\n");
}
