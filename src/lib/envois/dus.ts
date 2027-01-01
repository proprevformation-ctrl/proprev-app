import { MODELES, remplissentOuRecoivent } from "@/data/qualiopi";
import { ajouterJours } from "../dates";
import { ALERTE_EXAMEN, CONVOCATION_EXAMEN, dateAvisFin, dejaRecu, estLongue, remplaceJour1, type ReglagesMails } from "../qualiopi/calendrier";
import { emailValide } from "../qualiopi/contenu";
import type { FaitsCandidat } from "../qualiopi/candidats";
import { RETIRE } from "../qualiopi/parcours";

/**
 * Documents qu'une session devrait envoyer aujourd'hui, quand ses « Mails aux candidats » ne sont pas lancés. Fonctions pures.
 * Mêmes dates que src/lib/qualiopi/calendrier.ts : le Cockpit propose, une personne clique.
 */
export type Du = { modele: string; bloc: number | null; prevu: string };
/** Un envoi oublié reste proposé deux semaines ; un positionnement n'a plus de sens après trois jours. */
const RETARD = 14, RETARD_POSITIONNEMENT = 3;

export function envoisDus(s: { date_debut: string; date_fin: string; mails: ReglagesMails }, infos: { blocs: number; objectifs: number }, jour: string): Du[] {
  const l: Du[] = [], m = s.mails;
  const mettre = (modele: string, prevu: string, limite = ajouterJours(prevu, RETARD), bloc: number | null = null) => { if (prevu <= jour && jour <= limite) l.push({ modele, bloc, prevu }); };
  for (const [cle, x] of Object.entries(MODELES)) {
    // l'attestation se signe d'abord, le reste (formateur) ne concerne pas les candidats
    if (!x.parcours || x.pour !== "apprenant" || cle === "attestation") continue;
    if (cle === "positionnement" ? !infos.blocs : cle === "positionnement_court" && (infos.blocs || !infos.objectifs)) continue;
    const prevu = cle === "avis_fin" ? dateAvisFin(s.date_fin, m) : ajouterJours(x.parcours.base === "debut" ? s.date_debut : s.date_fin, x.parcours.jours);
    mettre(cle, prevu, cle === "convocation" ? ajouterJours(s.date_debut, -1) : cle.startsWith("positionnement") ? ajouterJours(prevu, RETARD_POSITIONNEMENT) : undefined);
  }
  if (estLongue(s.date_debut, s.date_fin)) mettre("avis_entree", ajouterJours(s.date_debut, 30));
  for (const [i, le] of (m.fins ?? []).slice(0, infos.blocs).entries()) if (le) { mettre("avis_bloc", le, undefined, i + 1); mettre("enseignements", le, undefined, i + 1); }
  if (m.examen_date) {
    mettre("examen", ajouterJours(m.examen_date, ALERTE_EXAMEN), ajouterJours(m.examen_date, CONVOCATION_EXAMEN));
    mettre("convocation_examen", ajouterJours(m.examen_date, CONVOCATION_EXAMEN), ajouterJours(m.examen_date, -1));
  }
  return l;
}

/** Cette personne suit la session et devrait recevoir ce document. */
function concerne(d: Du, f: FaitsCandidat) {
  if (!f.inscrit || f.rompu || f.suite) return false; // un dossier automatique envoie déjà les siens
  if ((MODELES[d.modele].alternance || d.modele === "enseignements") && f.type !== "apprentissage") return false;
  if (d.modele === "avis_entree" && f.type === "apprentissage") return false; // elle a le questionnaire d'intégration de l'apprenti
  if (d.modele.startsWith("positionnement") && f.docs.some((x) => remplaceJour1(x.modele) && (x.statut !== "annule" || dejaRecu(x)))) return false;
  return !entreprise(d) || !!f.a.entreprise_id;
}
/** Le document n'intéresse que l'employeur. */
const entreprise = (d: Du) => remplissentOuRecoivent(MODELES[d.modele]).every((r) => r === "entreprise");
/** Déjà envoyé, programmé, reçu autrement ou annulé par quelqu'un : on ne le repropose pas. */
const fait = (d: Du, f: FaitsCandidat) => f.docs.some((x) => x.modele === d.modele && (x.bloc ?? null) === d.bloc && !(x.statut === "annule" && x.motif === RETIRE));

export function repartir(d: Du, candidats: FaitsCandidat[]) {
  const l = candidats.filter((f) => concerne(d, f)), reste = l.filter((f) => !fait(d, f));
  return { faits: l.length - reste.length, pour: reste.filter((f) => entreprise(d) || emailValide(f.a.email)), sansMail: reste.filter((f) => !entreprise(d) && !emailValide(f.a.email)) };
}
