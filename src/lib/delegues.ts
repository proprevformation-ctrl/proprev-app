import { LES_POSTES, SEUIL_HEURES, VOTE_AVANT, VOTE_DES, type Poste } from "@/data/delegues";
import { heureParis } from "./dates";

/** Règles de l'élection des délégués : fonctions pures, sans base ni horloge. */
export type Creneau = { date: string; debut: string; fin: string };
export type Candidat = { id: string; nom: string };
export type Choix = Record<Poste, Candidat[]>;
/** Un bulletin : la personne choisie pour chaque poste, ou null pour un vote blanc. */
export type Bulletin = Partial<Record<Poste, string | null>>;
export type Decompte = { voix: { id: string; nom: string; voix: number }[]; blancs: number; nuls: number; exprimes: number; elu: Candidat | null; egalite: Candidat[] };
export type ResultatTour = Partial<Record<Poste, Decompte>>;
export type Issue = { id: string | null; nom: string | null; tour: number | null; note?: string };
export type Resultat = Record<Poste, Issue>;

const bornes = (c: Creneau) => [c.date + "T" + c.debut.slice(0, 5), c.date + "T" + c.fin.slice(0, 5)].map((x) => new Date(heureParis(x)).getTime());
const trier = (l: Creneau[]) => [...l].sort((a, b) => (a.date + a.debut).localeCompare(b.date + b.debut));

/** Heures de formation déjà faites à cet instant, d'après les demi-journées de la session. */
export function heuresFaites(l: Creneau[], instant: number) {
  return l.reduce((t, c) => { const [d, f] = bornes(c); return t + Math.max(0, Math.min(instant, f) - d) / 36e5; }, 0);
}
export const enCours = (l: Creneau[], instant: number) => l.some((c) => { const [d, f] = bornes(c); return instant >= d && instant <= f; });

/** Moment où la n-ième heure de formation est atteinte, ou null si la session est plus courte. */
export function instantHeure(l: Creneau[], heures: number): number | null {
  let reste = heures * 36e5;
  for (const c of trier(l)) { const [d, f] = bornes(c); if (reste <= f - d) return d + reste; reste -= f - d; }
  return null;
}
/** Ce que la loi demande pour cette session : une élection au-delà de 500 heures, entre la 20e et la 40e heure. */
export function obligation(l: Creneau[], dureePrevue: number | null, instant: number) {
  const total = Math.max(heuresFaites(l, Infinity), dureePrevue ?? 0), faites = heuresFaites(l, instant);
  const des = instantHeure(l, VOTE_DES), avant = instantHeure(l, VOTE_AVANT);
  return { total, faites, due: total > SEUIL_HEURES, des, avant, retard: total > SEUIL_HEURES && faites > VOTE_AVANT, tot: faites < VOTE_DES };
}

/** Lit un bulletin déchiffré. Null s'il est illisible. */
export function lireBulletin(texte: string | null): Bulletin | null {
  try {
    const b = JSON.parse(texte ?? "");
    return b && typeof b === "object" && LES_POSTES.every((p) => b[p] === undefined || b[p] === null || typeof b[p] === "string") ? b : null;
  } catch { return null; }
}

/** 1er tour : majorité absolue des voix exprimées. 2e tour : le plus de voix ; une égalité reste à départager. Blancs et nuls ne sont pas des voix exprimées. */
export function depouiller(numero: number, choix: Choix, bulletins: (Bulletin | null)[]): ResultatTour {
  const r: ResultatTour = {};
  for (const p of LES_POSTES) {
    if (!choix[p].length) continue;
    const voix = choix[p].map((c) => ({ ...c, voix: bulletins.filter((b) => b?.[p] === c.id).length })).sort((a, b) => b.voix - a.voix || a.nom.localeCompare(b.nom, "fr"));
    const exprimes = voix.reduce((t, v) => t + v.voix, 0), blancs = bulletins.filter((b) => b && b[p] === null).length, tete = voix[0];
    const enTete = tete.voix ? voix.filter((v) => v.voix === tete.voix).map(({ id, nom }) => ({ id, nom })) : [];
    const elu = numero === 1 ? (tete.voix * 2 > exprimes ? enTete[0] : null) : enTete.length === 1 ? enTete[0] : null;
    r[p] = { voix, blancs, exprimes, nuls: bulletins.length - blancs - exprimes, elu, egalite: numero === 2 && enTete.length > 1 ? enTete : [] };
  }
  return r;
}

/** Où en est chaque poste après les tours dépouillés. `ouverts` : postes qui demandent encore un tour ; `egalites` : à départager. */
export function bilan(tours: { numero: number; choix: Choix; resultats: ResultatTour }[]) {
  const issues = {} as Resultat, ouverts: Poste[] = [], egalites: { poste: Poste; entre: Candidat[] }[] = [];
  const premier = tours.find((t) => t.numero === 1), second = tours.find((t) => t.numero === 2);
  for (const p of LES_POSTES) {
    const d1 = premier?.resultats[p], d2 = second?.resultats[p];
    if (!d1) issues[p] = { id: null, nom: null, tour: null, note: "aucun candidat" };
    else if (d1.elu) issues[p] = { ...d1.elu, tour: 1 };
    else if (!second) { ouverts.push(p); issues[p] = { id: null, nom: null, tour: null }; }
    else if (d2?.elu) issues[p] = { ...d2.elu, tour: 2 };
    else if (d2?.egalite.length) { egalites.push({ poste: p, entre: d2.egalite }); issues[p] = { id: null, nom: null, tour: 2 }; }
    else issues[p] = { id: null, nom: null, tour: 2, note: "aucune voix exprimée" };
  }
  return { issues, ouverts, egalites, carence: !ouverts.length && !egalites.length && LES_POSTES.every((p) => !issues[p].id) };
}

export function phraseResultat(r: Resultat | null) {
  if (!r || LES_POSTES.every((p) => !r[p].id)) return "Aucun délégué n'a pu être élu. Un procès-verbal de carence est établi.";
  const un = (p: Poste, l: string) => r[p].id ? `${r[p].nom} (${l})` : null;
  const vide = LES_POSTES.filter((p) => !r[p].id).map((p) => p === "titulaire" ? "Le poste de titulaire" : "Le poste de suppléant");
  return `Votre classe a élu : ${[un("titulaire", "délégué titulaire"), un("suppleant", "délégué suppléant")].filter(Boolean).join(" et ")}.${vide.length ? ` ${vide[0]} n'est pas pourvu.` : ""}`;
}
/** 52.75 -> « 52 h 45 » */
export function h(n: number) { const m = Math.round(n * 60); return `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, "0")}` : ""}`; }
/** « mardi 5 janvier 2027 à 13 h 45 », heure de Paris. */
export function quand(iso: string) {
  const d = new Date(iso), f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", ...o }).format(d);
  return `${f({ weekday: "long", day: "numeric", month: "long", year: "numeric" }).replace(" 1 ", " 1er ")} à ${f({ hour: "2-digit", minute: "2-digit" }).replace(":", " h ").replace(/^0/, "")}`;
}
