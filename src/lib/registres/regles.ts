import { ETAPES_NIVEAU, REGISTRES, type Delai, type Etape, type Registre } from "@/data/registres";
import { ajouterJours, heureParis, joursFeries } from "../dates";

/** Règles des registres. Fonctions pures : ni base, ni mail. */
export type EtapeR = { id: string; etape: string; rang: number; echeance: string | null; reponses: Record<string, string>; fait_le: string | null; fait_par: string | null; alerte_le: string | null; created_at: string };

export const jourParis = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(d);
export const ouvre = (jour: string) => ![0, 6].includes(new Date(`${jour}T00:00:00Z`).getUTCDay()) && !joursFeries(Number(jour.slice(0, 4))).includes(jour);

/** Un délai en jours finit à la fin de la journée, un délai en heures à l'heure près. */
export function echeance(depuis: Date, d?: Delai): string | null {
  if (!d) return null;
  if (d.heures) return new Date(depuis.getTime() + d.heures * 36e5).toISOString();
  let jour = jourParis(depuis);
  if (d.jours) jour = ajouterJours(jour, d.jours);
  for (let n = d.ouvres ?? 0; n > 0;) { jour = ajouterJours(jour, 1); if (ouvre(jour)) n--; }
  return heureParis(`${jour}T23:59`);
}

export const defEtape = (r: Registre, k: string): Etape | undefined => REGISTRES[r].etapes.find((e) => e.k === k);
/** Étapes posées à l'ouverture d'une fiche. */
export function etapesDepart(r: Registre, recu: Date, o: { niveau?: number; employeur?: boolean } = {}) {
  const ks = r === "absence" ? [...(ETAPES_NIVEAU[o.niveau ?? 1] ?? []), "conclusion"].filter((k) => o.employeur !== false || !["employeur", "maitre"].includes(k)) : REGISTRES[r].etapes.filter((e) => !e.apres).map((e) => e.k);
  return ks.map((k) => ({ etape: k, rang: 1, echeance: echeance(recu, defEtape(r, k)!.delai) }));
}
/** Étapes à ajouter quand une étape vient d'être faite. */
export function etapesSuivantes(r: Registre, faite: { etape: string; rang: number }, reponses: Record<string, string>, le: Date) {
  const d = defEtape(r, faite.etape);
  return [
    ...(d?.hebdo && reponses.continuer === "Oui" ? [{ etape: d.k, rang: faite.rang + 1, echeance: echeance(le, d.delai) }] : []),
    ...REGISTRES[r].etapes.filter((e) => e.apres === faite.etape).map((e) => ({ etape: e.k, rang: 1, echeance: echeance(le, e.delai) })),
  ];
}
export type EtatEtape = "faite" | "faite_tard" | "sans_objet" | "retard" | "bientot" | "a_faire";
/** Une étape faite est jugée sur l'heure réelle d'enregistrement ; si la personne déclare une autre heure, les deux sont montrées. */
export function etatEtape(e: Pick<EtapeR, "echeance" | "fait_le" | "reponses">, maintenant = new Date()): EtatEtape {
  if (e.fait_le) return e.reponses.sans_objet ? "sans_objet" : e.echeance && e.fait_le > new Date(e.echeance).toISOString() ? "faite_tard" : "faite";
  if (!e.echeance) return "a_faire";
  const reste = new Date(e.echeance).getTime() - maintenant.getTime();
  return reste < 0 ? "retard" : reste < 24 * 36e5 ? "bientot" : "a_faire";
}
export const ETATS_ETAPE: Record<EtatEtape, [string, string]> = { faite: ["fait", "ok"], faite_tard: ["fait après le délai", "warn"], sans_objet: ["sans objet", ""], retard: ["en retard", "crit"], bientot: ["à faire vite", "warn"], a_faire: ["à faire", "info"] };
export const prochaine = (l: EtapeR[]) => l.filter((e) => !e.fait_le && e.etape !== "mention").sort((a, b) => (a.echeance ?? "9").localeCompare(b.echeance ?? "9"))[0];

/** Des jours d'absence qui se suivent forment un seul épisode : deux jours de cours manqués pour une même grippe ne sont pas une répétition. */
export function episodes(jours: string[]) {
  return [...new Set(jours)].sort().filter((j, i, l) => !i || ajouterJours(l[i - 1], 1) < j).length;
}
export const REPETITION = { jours: 30, episodes: 2 };

/** Dernière période terminée : « 2026-12 » ou « 2026-T4 ». */
export function dernierePeriode(type: "mois" | "trimestre", jour: string) {
  const a = Number(jour.slice(0, 4)), m = Number(jour.slice(5, 7));
  if (type === "mois") return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`;
  const t = Math.ceil(m / 3) - 1;
  return t ? `${a}-T${t}` : `${a - 1}-T4`;
}
export function nomPeriode(p: string) {
  const [a, x] = p.split("-");
  return x.startsWith("T") ? `${["1er", "2e", "3e", "4e"][Number(x[1]) - 1]} trimestre ${a}` : new Date(`${p}-01T00:00:00Z`).toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
}
export function finPeriode(p: string) {
  const [a, x] = p.split("-"), m = x.startsWith("T") ? Number(x[1]) * 3 : Number(x);
  return new Date(Date.UTC(Number(a), m, 0)).toISOString().slice(0, 10);
}
