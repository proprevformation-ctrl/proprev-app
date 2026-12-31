import { ajouterJours, joursFeries } from "../dates";

/**
 * Fiche navette de l'alternance : dates, textes et signaux. Fonctions pures.
 * Le dossier Qualiopi du CFA fixe le rythme : une fiche de liaison à chaque fin de bloc, puis un bilan à trois dans les dix jours
 * (livret d'apprentissage, partie 1 « Comment fonctionne l'alternance »). C'est le réglage par défaut ; la fiche mensuelle est un plus.
 */
export type Rythme = "mois" | "deux_mois" | "bloc";
export const RYTHMES: Record<Rythme, string> = { bloc: "À chaque fin de bloc (rythme du dossier Qualiopi)", mois: "À chaque fin de bloc, avec une fiche courte chaque fin de mois en plus", deux_mois: "À chaque fin de bloc, avec une fiche courte tous les deux mois en plus" };
export const RYTHME_DEFAUT: Rythme = "bloc";
/** Bilan à trois : dans les dix jours qui suivent la fin du bloc. */
export const DELAI_BILAN = 10;
export type ReglagesNavette = {
  actif?: boolean; rythme: Rythme; /** jour du lancement : rien n'est rattrapé avant */ depuis?: string;
  /** maître d'apprentissage ou tuteur de chaque alternant, saisi par l'équipe */ tuteurs: Record<string, { nom: string; email: string }>;
};
export type Echeance = { cle: string; periode: string; le: string; /** fiche de liaison de ce bloc, signée à trois */ bloc?: number };

/** Une fiche en retard part encore pendant dix jours ; après, on attend la suivante. */
export const RATTRAPAGE = 10;
/** Pas de fiche avant trois semaines de contrat, ni juste avant la fin. Sans date de fin, on prévoit un an. */
const DEBUT_MIN = 21, FIN_MIN = 10, PROCHE = 10, SANS_FIN = 365;

export const moisFr = (iso: string) => new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "Europe/Paris" }).format(new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso));
/** Dernier jour ouvré du mois « AAAA-MM ». */
export function finDeMois(mois: string) {
  const [a, m] = mois.split("-").map(Number), feries = joursFeries(a);
  let j = new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
  while ([0, 6].includes(new Date(`${j}T00:00:00Z`).getUTCDay()) || feries.includes(j)) j = ajouterJours(j, -1);
  return j;
}

/** Toutes les fiches d'une session, dans l'ordre. `fins` : dernier jour de chaque bloc. */
export function echeances(debut: string, fin: string | null, rythme: Rythme, fins: string[] = []): Echeance[] {
  const blocs = fins.flatMap((le, i): Echeance[] => (le ? [{ cle: `bloc${i + 1}`, periode: `bloc ${i + 1}`, le, bloc: i + 1 }] : [])), mois: Echeance[] = [], limite = fin ? ajouterJours(fin, -FIN_MIN) : ajouterJours(debut, SANS_FIN);
  if (rythme !== "bloc") {
    let [a, m] = debut.split("-").map(Number);
    for (let n = 0; n < 48; n++) {
      const cle = `${a}-${String(m).padStart(2, "0")}`, le = finDeMois(cle);
      if (le > limite) break;
      if (le >= ajouterJours(debut, DEBUT_MIN)) mois.push({ cle, periode: moisFr(le), le });
      if (++m > 12) { m = 1; a++; }
    }
  }
  // la fiche de liaison d'un bloc remplace celle du mois quand elles tombent ensemble
  const gardes = mois.filter((_, i) => rythme === "mois" || i % 2 === 0).filter((x) => !blocs.some((b) => b.le >= ajouterJours(x.le, -PROCHE) && b.le <= ajouterJours(x.le, PROCHE)));
  return [...gardes, ...blocs].sort((x, y) => x.le.localeCompare(y.le));
}
/** Ce qui doit partir aujourd'hui, retards récents compris. */
export const aEnvoyer = (l: Echeance[], depuis: string, jour: string) => l.filter((x) => x.le >= depuis && x.le <= jour && jour <= ajouterJours(x.le, RATTRAPAGE));

const RIEN = /^\W*(aucune?s?|non|ras|r\.a\.s\.?|rien|n[ée]ant|pas de (probl[èe]me|difficult[ée])s?|aucune? (probl[èe]me|difficult[ée])s?|tout va bien|rien [àa] signaler|jamais)?\W*$/i;
/** Ce qui demande un appel ou une lecture, en clair. Vide : la fiche s'archive seule. */
export function aSignaler(role: string, r: Record<string, string>): string[] {
  const s: string[] = [], un = (prefixe: string, v: string) => Object.entries(r).some(([k, x]) => k.startsWith(`${prefixe}.`) && x === v);
  if (r.rappel === "Oui") s.push("demande à être rappelé(e)");
  if (!RIEN.test(r.difficultes ?? "")) s.push("signale une difficulté");
  if (role === "apprenant" && un("mois", "Non")) s.push("a répondu « Non » à une question");
  if (role === "entreprise") {
    if (r.progression === "Ne progresse pas") s.push("ne voit pas de progrès");
    if (un("comportement", "Insuffisant")) s.push("a noté un point « Insuffisant »");
    if (r.absences === "Oui, non justifiées") s.push("signale des absences non justifiées");
  }
  return s;
}

export const texteLiaison = (role: string, bloc: number | null, alternants: string[]) => role === "entreprise"
  ? `Le bloc ${bloc} de la formation se termine. Voici la fiche de liaison pour faire le point sur l'alternance de ${new Intl.ListFormat("fr").format(alternants)}. S'il vous plaît, donnez-nous votre appréciation : nous vous proposerons ensuite un court bilan à trois. Merci pour votre accompagnement.`
  : `Le bloc ${bloc} de votre formation se termine. Voici votre fiche de liaison. S'il vous plaît, racontez-nous ce que vous avez appliqué en entreprise et ce qui reste difficile : nous préparons ensuite un court bilan à trois avec votre maître d'apprentissage ou tuteur.`;
/** Début du mail, selon la personne. Le lien et la formule de fin sont ajoutés par l'envoi. */
export const texteNavette = (role: string, periode: string, alternants: string[]) => role === "entreprise"
  ? `Voici la fiche navette de ${periode}, pour faire le point sur l'alternance de ${new Intl.ListFormat("fr").format(alternants)}. S'il vous plaît, dites-nous en trois minutes les missions confiées, les progrès et ce qu'il serait utile de revoir au centre. Merci pour votre accompagnement.`
  : `Voici votre fiche navette de ${periode}, pour faire le point sur votre alternance. S'il vous plaît, racontez-nous en trois minutes ce que vous avez fait en entreprise et dites-nous si quelque chose vous bloque : nous vous rappelons si vous le souhaitez.`;
