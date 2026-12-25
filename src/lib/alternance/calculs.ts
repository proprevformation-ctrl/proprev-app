import type { Donnees } from "@/data/alternance";
import { ajouterJours, joursFeries } from "../dates";

const arrondi = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
/** Nombre saisi librement (« 1 250,50 »), ou null. */
export function nombre(v?: string | number | null) {
  if (v == null || v === "") return null;
  const n = Number(String(v).replace(/[\s\u00a0\u202f€%]/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/** Même jour, n mois plus tard ; ramené au dernier jour si le mois est plus court. */
export function ajouterMois(iso: string, mois: number) {
  const [a, m, j] = iso.split("-").map(Number);
  const fin = new Date(Date.UTC(a, m - 1 + mois + 1, 0));
  return `${fin.getUTCFullYear()}-${String(fin.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(j, fin.getUTCDate())).padStart(2, "0")}`;
}
/** Jours du premier au dernier inclus. */
export const nbJours = (du: string, au: string) => Math.round((Date.parse(au) - Date.parse(du)) / 864e5) + 1;
export function age(naissance: string, le: string) {
  return Number(le.slice(0, 4)) - Number(naissance.slice(0, 4)) - (le.slice(5) < naissance.slice(5) ? 1 : 0);
}

/** Dernier jour pour transmettre le contrat à l'OPCO : 5 jours ouvrables après le début (dimanches et jours fériés exclus). */
export function limiteDepot(debut: string) {
  let d = debut, reste = 5;
  while (reste) {
    d = ajouterJours(d, 1);
    if (new Date(d + "T00:00:00Z").getUTCDay() !== 0 && !joursFeries(Number(d.slice(0, 4))).includes(d)) reste--;
  }
  return d;
}

// ---------- Rémunération ----------
/** Minimum légal en % du SMIC : lignes = moins de 18 ans, 18 à 20, 21 à 25, 26 et plus ; colonnes = 1re, 2e, 3e année. */
const GRILLE = [[27, 39, 55], [43, 51, 67], [53, 61, 78], [100, 100, 100]];
const tranche = (a: number) => (a < 18 ? 0 : a < 21 ? 1 : a < 26 ? 2 : 3);
/** SMIC à compter d'une date. À compléter à chaque hausse (décret publié au Journal officiel). */
const SMIC = [{ des: "2026-12-01", horaire: 12.51, mensuel: 1897.35 }];

export type Periode = { annee: number; du: string; au: string; taux: number; minimum: number };

/** Une période par année d'exécution, coupée en deux quand l'anniversaire fait changer de tranche (premier jour du mois suivant). */
export function periodesRemuneration(naissance: string, c: Donnees): Periode[] {
  if (!naissance || !c.debut || !c.fin || c.fin < c.debut) return [];
  const p: Periode[] = [], depart = Number(c.annee_remuneration || 1), choisi = nombre(c.taux) ?? 0;
  for (let annee = 1; annee <= 4; annee++) {
    const du = ajouterMois(c.debut, 12 * (annee - 1));
    if (du > c.fin) break;
    const terme = ajouterJours(ajouterMois(c.debut, 12 * annee), -1), au = terme < c.fin ? terme : c.fin;
    const col = Math.min(annee + depart - 2, 2);
    const ajouter = (a: string, b: string, t: number) => p.push({ annee, du: a, au: b, minimum: GRILLE[t][col], taux: Math.max(GRILLE[t][col], choisi) });
    const bascules = [18, 21, 26].map((n) => {
      const anniv = ajouterMois(naissance, 12 * n);
      return { jour: anniv.endsWith("-01") ? anniv : ajouterMois(anniv.slice(0, 8) + "01", 1), t: tranche(n) };
    });
    const t = bascules.filter((b) => b.jour <= du).at(-1)?.t ?? 0;
    const b = bascules.find((x) => x.jour > du && x.jour <= au);
    if (b) { ajouter(du, ajouterJours(b.jour, -1), t); ajouter(b.jour, au, b.t); } else ajouter(du, au, t);
  }
  return p;
}

/** Salaire brut mensuel à l'embauche : la valeur saisie, sinon le pourcentage du SMIC (null si le SMIC de la date n'est pas connu ici). */
export function salaireEmbauche(periodes: Periode[], c: Donnees, heures: number | null) {
  const saisi = nombre(c.salaire);
  if (saisi != null) return saisi;
  const smic = [...SMIC].reverse().find((s) => c.debut >= s.des);
  if (!smic || !periodes.length || !heures || c.base === "SMC") return null;
  // au-delà de 35 h, heures majorées de 25 %
  const base = heures <= 35 ? (smic.mensuel * heures) / 35 : smic.mensuel + ((heures - 35) * 1.25 * smic.horaire * 52) / 12;
  return arrondi((base * periodes[0].taux) / 100);
}

// ---------- Financement ----------
/** Certification de niveau 6 ou plus : l'employeur paie une participation. */
export const niveau6 = (diplome?: string) => /^[678]/.test(diplome ?? "");

/** Participation de l'employeur : 750 €, ou 200 € après une rupture si la certification reste la même. */
export function participation(formation: Donnees, contrat: Donnees, apprenti: Donnees) {
  if (!niveau6(formation.diplome)) return 0;
  return contrat.type === "23" && ["4", "8"].includes(apprenti.situation) ? 200 : 750;
}

/** Au moins 80 % des heures à distance : prise en charge réduite de 20 %, sans descendre sous 4 000 €. */
export function npecRetenu(f: Donnees) {
  const npec = nombre(f.npec);
  if (npec == null) return null;
  const h = nombre(f.heures), d = nombre(f.distance);
  return h && d && d / h >= 0.8 ? Math.min(npec, Math.max(4000, arrondi(npec * 0.8))) : npec;
}

export const montantDu = (npec: number, jours: number) => arrondi((npec / 365) * jours);

export type Echeance = { type: "opco" | "employeur" | "frais"; libelle: string; montant: number; exigible_le: string; periode_debut: string | null; periode_fin: string | null };

/** Montant de chaque année d'exécution. La somme est exactement celle due pour le nombre total de jours. */
export function annees(npec: number, debut: string, fin: string) {
  const l: { du: string; au: string; montant: number }[] = [];
  let reste = montantDu(npec, nbJours(debut, fin));
  for (let k = 0; ; k++) {
    const du = ajouterMois(debut, 12 * k);
    if (du > fin) return l;
    const terme = ajouterJours(ajouterMois(debut, 12 * (k + 1)), -1), au = terme < fin ? terme : fin;
    const montant = au === fin ? reste : Math.min(reste, montantDu(npec, nbJours(du, au)));
    l.push({ du, au, montant }); reste = arrondi(reste - montant);
  }
}

/**
 * Échéancier de l'OPCO (contrats conclus depuis le 1er juillet 2025) :
 * moins d'un an : 50 % puis le solde ; un an et plus : 40 %, 30 % au 7e mois, 20 % au 10e mois, puis le solde,
 * facturé avec la première échéance de l'année suivante, ou à la fin du contrat pour la dernière année.
 * C'est une proposition : l'échéancier joint à l'accord de l'OPCO fait foi.
 */
export function echeancier(npec: number, debut: string, fin: string, part: number): Echeance[] {
  const l: Echeance[] = [];
  let couvert = debut; // premier jour qui n'est pas encore justifié par un certificat
  const ajouter = (libelle: string, montant: number, le: string, jusquA?: string) => {
    if (montant <= 0) return;
    const justifie = jusquA && jusquA >= couvert;
    l.push({ type: "opco", libelle: libelle[0].toUpperCase() + libelle.slice(1), montant: arrondi(montant), exigible_le: le, periode_debut: justifie ? couvert : null, periode_fin: justifie ? jusquA : null });
    if (justifie) couvert = ajouterJours(jusquA, 1);
  };
  const an = annees(npec, debut, fin);
  if (fin < ajouterJours(ajouterMois(debut, 12), -1)) {
    const avance = Math.max(0, arrondi(an[0].montant / 2 - part));
    ajouter("Première échéance (50 %)", avance, debut);
    ajouter("Solde de fin de contrat", an[0].montant - part - avance, fin, fin);
  } else {
    let solde = 0;
    an.forEach((a, k) => {
      const n = an.length > 1 ? `Année ${k + 1}, ` : "", derniere = k === an.length - 1;
      const dernierSolde = Math.min(arrondi(npec * 0.1), a.montant);
      let reste = arrondi(a.montant - dernierSolde);
      const prendre = (t: number) => { const m = Math.min(arrondi(npec * t), reste); reste = arrondi(reste - m); return m; };
      const veille = (d: string) => ajouterJours(d, -1);
      ajouter(k ? `${n}première échéance, avec le solde de l'année ${k}` : `${n}première échéance (40 %)`, prendre(0.4) + solde - (k ? 0 : part), a.du, k ? veille(a.du) : undefined);
      const m7 = ajouterMois(a.du, 6), m10 = ajouterMois(a.du, 9);
      if (m7 <= a.au) ajouter(`${n}7e mois (30 %)`, prendre(0.3), m7, veille(m7));
      if (m10 <= a.au) ajouter(`${n}10e mois (20 %)`, prendre(0.2), m10, veille(m10));
      solde = arrondi(dernierSolde + reste);
      if (derniere) ajouter("Solde de fin de contrat", solde, fin, fin);
    });
  }
  // la participation se facture après la période probatoire (45 jours de présence en entreprise) : date à ajuster
  if (part) l.push({ type: "employeur", libelle: "Participation de l'employeur", montant: part, exigible_le: ajouterMois(debut, 3), periode_debut: null, periode_fin: null });
  return l.sort((a, b) => a.exigible_le.localeCompare(b.exigible_le));
}

/**
 * Après une rupture : ce que l'OPCO doit pour les jours réalisés, moins ce qui lui a déjà été facturé (négatif = avoir),
 * et la participation de l'employeur (moitié du dû pendant la période probatoire, dans la limite prévue).
 */
export function soldeRupture(o: { npec: number; debut: string; rupture: string; part: number; probatoire: boolean; factureOpco: number; factureEmployeur: number }) {
  const du = montantDu(o.npec, nbJours(o.debut, o.rupture));
  const part = o.part && o.probatoire ? Math.min(o.part, arrondi(du / 2)) : Math.min(o.part, du);
  return { du, opco: arrondi(du - part - o.factureOpco), employeur: arrondi(part - o.factureEmployeur) };
}

/** Plan de financement complet : tableau de la convention et échéancier proposé. */
export function financement(contrat: Donnees, formation: Donnees, apprenti: Donnees) {
  const npec = npecRetenu(formation), prix = nombre(formation.prix) ?? npec;
  if (npec == null || prix == null || !contrat.debut || !contrat.fin || contrat.fin <= contrat.debut) return null;
  const annuel = Math.min(npec, prix), part = participation(formation, contrat, apprenti);
  const a = annees(prix, contrat.debut, contrat.fin), b = annees(annuel, contrat.debut, contrat.fin);
  const lignes = a.map((x, k) => {
    const c = k ? 0 : part, opco = arrondi(b[k].montant - c);
    return { du: x.du, au: x.au, prix: x.montant, priseEnCharge: b[k].montant, participation: c, opco, employeur: arrondi(x.montant - opco) };
  });
  const echeances = echeancier(annuel, contrat.debut, contrat.fin, part);
  lignes.forEach((l, k) => {
    const reste = arrondi(l.prix - l.priseEnCharge);
    if (reste > 0) echeances.push({ type: "employeur", libelle: `Reste à charge de l'employeur${lignes.length > 1 ? `, année ${k + 1}` : ""}`, montant: reste, exigible_le: l.du, periode_debut: null, periode_fin: null });
  });
  return { annuel, part, lignes, echeances: echeances.sort((x, y) => x.exigible_le.localeCompare(y.exigible_le)) };
}
