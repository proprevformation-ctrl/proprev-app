import { MODELES } from "@/data/qualiopi";
import { MODELES_TESTS, testDeFormation } from "@/data/tests";
import { ajouterJours } from "../dates";
import { lireBlocs, lireObjectifs } from "./contenu";
import type { ReglagesNavette } from "./navette";

/**
 * Mails aux candidats d'une session, de la candidature à l'enquête à 6 mois. Fonctions pures.
 * Le moteur (candidats.ts) et l'écran lisent le même calendrier : ce qui est affiché est ce qui va se passer.
 */
export type ReglagesMails = {
  actif?: boolean; /** envoyer le dossier de candidature aux nouveaux inscrits */ candidature?: boolean;
  /** rappeler à chacun ce qui est écrit dans « Ce qui manque » */ pieces?: boolean;
  /** fichier des archives à joindre, par sorte de document */ joints?: Partial<Record<SorteJoint, string>>;
  examen_date?: string; examen_heure?: string; examen_lieu?: string;
  /** dernier jour de chaque bloc, dans l'ordre des blocs */ fins?: string[];
  /** fiche navette de l'alternance, lancée à part (navette.ts) */ navette?: ReglagesNavette;
};
/** Type de parcours d'une personne : c'est son dossier qui le donne, personne ne le choisit. */
export type TypeContrat = "apprentissage" | "pro" | "autre";
export const typeContrat = (dossier?: string | null): TypeContrat => (dossier === "alternance" ? "apprentissage" : dossier === "contrat_pro" ? "pro" : "autre");
/** Accusé de remise des documents d'inscription, selon le type de contrat. */
export const accuse = (t: TypeContrat) => (t === "autre" ? "accuse_inscription" : "livret_recu");
export const ACCUSES = ["livret_recu", "accuse_inscription"];
export const NOMS_TYPES: Record<TypeContrat, string> = { apprentissage: "Contrat d'apprentissage", pro: "Contrat de professionnalisation", autre: "Autre formation" };

/**
 * Pièces jointes. Règle de Prince (27/12/2026) : les documents de l'alternance ne partent qu'aux personnes en contrat d'apprentissage
 * ou de professionnalisation ; toutes les autres reçoivent seulement le règlement intérieur. Le programme part toujours avec l'inscription.
 */
export type SorteJoint = "reglement" | "accueil" | "droits_apprentissage" | "livret_apprentissage" | "droits_pro" | "livret_pro";
const PRO = /professionnalisation|contrat.?pro\b/i, LIVRET_SUIVI = /livret.*(apprentissage|suivi|liaison|professionnalisation)/i, DROITS = /droits.*devoirs/i, ACCUEIL = /livret.*accueil/i;
export const SORTES: Record<SorteJoint, { nom: string; pour: TypeContrat[]; /** dès la candidature si le type de contrat est connu */ tot: boolean; reconnait: (titre: string) => boolean }> = {
  reglement: { nom: "Règlement intérieur", pour: ["apprentissage", "pro", "autre"], tot: true, reconnait: (t) => /r[eè]glement.int[eé]rieur/i.test(t) && !ACCUEIL.test(t) },
  accueil: { nom: "Livret d'accueil", pour: ["apprentissage", "pro"], tot: true, reconnait: (t) => ACCUEIL.test(t) },
  droits_apprentissage: { nom: "Droits et devoirs de l'apprenti", pour: ["apprentissage"], tot: false, reconnait: (t) => DROITS.test(t) && !PRO.test(t) },
  livret_apprentissage: { nom: "Livret d'apprentissage", pour: ["apprentissage"], tot: false, reconnait: (t) => LIVRET_SUIVI.test(t) && !ACCUEIL.test(t) && !PRO.test(t) },
  droits_pro: { nom: "Droits et devoirs, contrat de professionnalisation", pour: ["pro"], tot: false, reconnait: (t) => DROITS.test(t) && PRO.test(t) },
  livret_pro: { nom: "Livret de suivi, contrat de professionnalisation", pour: ["pro"], tot: false, reconnait: (t) => LIVRET_SUIVI.test(t) && !ACCUEIL.test(t) && PRO.test(t) },
};
/** Fichiers à joindre à une personne. À l'inscription, on ne renvoie pas ce qu'elle a déjà reçu. */
export function jointsPour(m: ReglagesMails, type: TypeContrat, etape: "candidature" | "inscription", dejaRecus: string[] = []) {
  return Object.entries(SORTES).flatMap(([k, x]) => { const id = m.joints?.[k as SorteJoint]; return id && x.pour.includes(type) && (etape === "inscription" || x.tot) && !dejaRecus.includes(id) ? [id] : []; });
}
type Infos = Record<string, string | undefined>;

/** Alerte pour inscrire à l'examen : 3 mois avant. Convocation : 15 jours avant. */
export const ALERTE_EXAMEN = -91, CONVOCATION_EXAMEN = -15;
/** Une formation courte n'a pas de questionnaire d'intégration à un mois. */
const LONGUE = 60;
export const estLongue = (debut: string, fin: string) => ajouterJours(debut, LONGUE) <= fin;

/** Dernier jour de formation, ou la veille de l'examen s'il tombe avant. */
export const dateAvisFin = (fin: string, m: ReglagesMails) => (m.examen_date && m.examen_date <= fin ? ajouterJours(m.examen_date, -1) : fin);

/** Test envoyé avec la candidature : celui de la formation s'il existe. Pour le titre FPA, les blocs sont vus en plus le premier jour. */
export function testCandidature(i: Infos): string | null {
  const propre = testDeFormation(i.formation);
  if (propre) return propre;
  if (i.rncp?.replace(/\D/g, "") === MODELES.prerequis_fpa.rncp) return "prerequis_fpa";
  return lireBlocs(i.blocs, i.rncp).length ? "positionnement" : lireObjectifs(i.objectifs).length ? "positionnement_court" : null;
}

/** Les tests qui peuvent accompagner la candidature. */
export const TESTS: readonly string[] = ["positionnement", "positionnement_court", "prerequis_fpa", ...Object.keys(MODELES_TESTS)];
/** Tests qui remplacent le positionnement du premier jour : on ne redemande pas la même chose. */
export const remplaceJour1 = (cle: string | null) => !!cle && TESTS.includes(cle) && cle !== "prerequis_fpa" && cle !== "test_fpa";
/** Motif d'un document reçu autrement (papier, mail, Drive) : il garde sa place, donc aucun envoi automatique ne le redemande. */
export const DEJA_RECU = "Déjà reçu en dehors du Cockpit : ne pas le redemander.";
export const dejaRecu = (d: { statut: string; motif: string | null }) => d.statut === "annule" && d.motif === DEJA_RECU;
/** La personne a répondu dans le Cockpit. « À traiter » ne suffit pas : c'est aussi l'état d'un envoi raté. */
export const rempli = (d: { statut: string; participants_qualiopi: { recu_le: string | null }[] }) => ["archive", "en_signature"].includes(d.statut) || (d.statut !== "annule" && d.participants_qualiopi.some((p) => p.recu_le));

export type Moment = { cle: string; quand: string; /** tri et affichage ; vide si l'envoi dépend d'un geste */ le: string | null; quoi: string; qui: string; auto: boolean };
const liste = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} et ${l.at(-1)}`);
/** `types` : les types de contrat présents dans la session. */
export function calendrier(s: { date_debut: string; date_fin: string }, m: ReglagesMails, i: Infos, types: TypeContrat[]): Moment[] {
  const { date_debut: debut, date_fin: fin } = s, blocs = lireBlocs(i.blocs, i.rncp), app = types.includes("apprentissage"), autres = types.some((t) => t !== "apprentissage") || !types.length, l: Moment[] = [], test = testCandidature(i);
  const vu = m.candidature && remplaceJour1(test), sorte = (t: TypeContrat, tot: boolean) => Object.values(SORTES).filter((x) => x.pour.includes(t) && x.tot === tot).map((x) => x.nom.split(",")[0].toLowerCase());
  const mettre = (cle: string, quand: string, le: string | null, quoi: string, qui: string, auto = true) => l.push({ cle, quand, le, quoi, qui, auto });
  if (m.candidature) mettre("candidature", "Dès l'arrivée dans la session", null, `Dossier de candidature${test ? ", test de positionnement" : ""}, règlement intérieur${types.some((t) => t !== "autre") ? ". En alternance : livret d'accueil aussi" : ""}`, "Candidat");
  mettre("inscription", "Le jour où le contrat ou la convention part à signer", null, `Programme et règlement intérieur${(["apprentissage", "pro"] as const).filter((t) => types.includes(t)).map((t) => `. ${NOMS_TYPES[t]} : ${liste([...sorte(t, true).slice(1), ...sorte(t, false)])} en plus`).join("")}. Le document à signer arrive dans son propre mail`, "Candidat", types.some((t) => t !== "autre"));
  mettre("convocation", "7 jours avant le début", ajouterJours(debut, MODELES.convocation.parcours!.jours), "Convocation : dates, horaires, adresse, contacts", "Candidat et employeur");
  if (!vu && (blocs.length || lireObjectifs(i.objectifs).length)) mettre("positionnement", "Le premier jour", debut, "Positionnement", "Apprenant");
  if (app) mettre("missions", "7 jours après le début", ajouterJours(debut, 7), "Missions confiées en entreprise", "Apprenti et entreprise");
  if (app || (autres && estLongue(debut, fin))) mettre("integration", "1 mois après la rentrée", ajouterJours(debut, 30), "Questionnaire d'intégration", app ? "Apprenant, et entreprise en apprentissage" : "Apprenant");
  blocs.forEach((_, n) => { const le = m.fins?.[n]; if (le) mettre(`bloc${n + 1}`, `Fin du bloc ${n + 1}`, le, `Questionnaire de fin de bloc${app ? ", avec l'évaluation des enseignements en apprentissage" : ""}`, "Apprenant"); });
  if (m.examen_date) {
    mettre("alerte", "3 mois avant l'examen", ajouterJours(m.examen_date, ALERTE_EXAMEN), "Alerte pour inscrire les candidats à l'examen, et information du candidat à lire et à signer", "Équipe et apprenant");
    mettre("examen", "15 jours avant l'examen", ajouterJours(m.examen_date, CONVOCATION_EXAMEN), "Convocation à l'examen", "Apprenant");
  }
  mettre("fin", dateAvisFin(fin, m) < fin ? "La veille de l'examen" : "Le dernier jour, après le cours", dateAvisFin(fin, m), "Questionnaire de fin de formation", "Apprenant");
  mettre("attestation", "Le dernier jour", fin, "Attestation préparée : elle part quand vous l'avez signée. Questionnaire de l'entreprise", "Apprenant et entreprise");
  mettre("froid", "6 mois après la fin", ajouterJours(fin, MODELES.avis_froid.parcours!.jours), "Questionnaire à froid, avec la question sur l'emploi", "Apprenant");
  return l.toSorted((x, y) => (x.le ?? "").localeCompare(y.le ?? "")); // sans date : ils dépendent d'un geste et restent en tête
}
