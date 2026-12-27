import type { Donnees } from "@/data/alternance";
import { client } from "@/data/pdc";
import { MODELES } from "@/data/qualiopi";
import { circuitAccord, circuits, signe } from "../alternance/dossier";
import { ajouterJours } from "../dates";
import { dateFr } from "../format";
import type { Demande } from "../pdc/demande";
import type { SessionPdc } from "../pdc/emargement";
import type { FactureDossier, Proposition } from "../pdc/facturer";
import { nomSalarie } from "../pdc/regles";

/**
 * Où en est un dossier, du contrat à la facture. Fonctions pures : elles ne lisent pas la base et n'envoient rien.
 * Le moteur (moteur.ts) et l'écran s'appuient sur les mêmes faits : ce qui est affiché est ce qui va se passer.
 */
export type Suite = { dossier_id: string; actif: boolean; facture: "valider" | "auto"; formateur_id: string | null; session_id: string | null; joints: string[]; financeur_email: string | null; motif: string | null; erreur: string | null; verrou: string | null; passe_le: string | null; terminee_le: string | null; created_by: string | null };
export type SignatureS = { id: string; titre: string; statut: string; groupe: string | null; ordre: number; signataire_nom: string; signataire_email: string; expire_le: string; signe_le: string | null; zone: unknown; fichier_signe: string | null };
export type DocumentS = { id: string; modele: string | null; titre: string; statut: string; envoyer_le: string | null; erreur: string | null; apprenant_id: string | null; donnees: { stagiaires?: { id: string; nom: string }[]; suite?: string }; participants_qualiopi: { role: string; reponses: Donnees; recu_le: string | null }[] };
export type EnvoiS = { id: string; cle: string; statut: "envoi" | "envoye" | "erreur" | "fait"; nom: string | null; destinataire: string | null; sujet: string | null; texte: string | null; pieces: string[]; essais: number; erreur: string | null; quand: string };
export type Faits = {
  suite: Suite | null; x: Demande; signatures: SignatureS[]; session: SessionPdc | null; memesDates: boolean; docs: DocumentS[]; envois: EnvoiS[]; factures: FactureDossier[];
  /** réglages de l'organisme repris dans la convocation, à remplir une seule fois */
  reglages: string[]; bloquants: string[]; propositions: { liste: Proposition[]; manques: string[]; alertes: string[] }; representant: string;
  /** pièces jointes choisies pour les stagiaires (règlement intérieur, livret d'accueil) et nom du formateur prévu */
  joints: { id: string; titre: string }[]; formateur: string | null; maintenant: { jour: string; minutes: number };
};
export type Etat = "fait" | "cours" | "action" | "attente";
export type Etape = { cle: "accord" | "information" | "opco" | "avant" | "emargement" | "evaluation" | "documents" | "envois" | "facture"; titre: string; etat: Etat; detail: string; lien?: string };

export const ACCORDES = ["accorde", "realise", "facture", "paye"];
const minutes = (h: string) => { const [a, b] = h.split(":").map(Number); return a * 60 + b; };
export const passee = (s: { date: string; fin: string }, m: Faits["maintenant"]) => s.date < m.jour || (s.date === m.jour && m.minutes >= minutes(s.fin));
const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;

export const accordOk = (f: Faits) => ACCORDES.includes(f.x.dossiers.statut);
export const arrete = (f: Faits) => ["refuse", "annule"].includes(f.x.dossiers.statut);
export const inscrits = (f: Faits) => !!f.session && f.x.salaries_pdc.every((s) => f.session!.session_apprenants.some((i) => i.apprenant_id === s.apprenant_id));
export const terminee = (f: Faits) => !!f.session?.seances.length && f.session.seances.every((s) => passee(s, f.maintenant));
export const toutClos = (f: Faits) => terminee(f) && f.session!.seances.every((s) => s.cloturee_le);
export const finNotee = (f: Faits) => f.x.salaries_pdc.length > 0 && f.x.salaries_pdc.every((s) => s.fin);
/** Fiche d'évaluation du groupe, signée par le formateur. */
export const ficheAcquis = (f: Faits) => f.docs.find((d) => d.modele === "acquis" && d.statut === "archive") ?? null;
const RESULTAT: Record<string, string> = { "Acquis": "acquis", "Partiellement acquis": "partiel", "Non acquis": "non", "Absent": "absent" };
/** Résultat donné par le formateur à un stagiaire : acquis, partiel, non, absent. */
export function resultat(doc: DocumentS, apprenantId: string) {
  const i = doc.donnees.stagiaires?.findIndex((s) => s.id === apprenantId) ?? -1;
  return i < 0 ? null : RESULTAT[doc.participants_qualiopi.find((p) => p.role === "formateur")?.reponses[`resultats.${i}`] ?? ""] ?? null;
}
export const finSignee = (f: Faits) => signe(circuits(f.signatures, "certificats")) && signe(circuits(f.signatures, "attestations"));
/** Le financeur paie l'organisme : c'est à nous de lui remettre les justificatifs et la facture. */
export const subrogation = (f: Faits) => client(f.x.donnees) === "opco" && f.x.donnees.subrogation === "oui";
export const depotPortail = (f: Faits) => subrogation(f) && !f.suite?.financeur_email;
export const envoi = (f: Faits, cle: string) => f.envois.find((e) => e.cle === cle);
const parti = (e?: EnvoiS) => e?.statut === "envoye" || e?.statut === "fait";
/** Une panne au milieu d'un envoi : on ne sait pas s'il est parti, une personne vérifie. */
const incertain = (e: EnvoiS) => e.statut === "envoi" && Date.now() - new Date(e.quand).getTime() > 15 * 6e4;
export const emailStagiaire = (s: Demande["salaries_pdc"][number]) => s.donnees.courriel || null;

export const estReglement = (titre: string) => /r[eè]glement.int[eé]rieur/i.test(titre);
/**
 * Information de chaque stagiaire avant son inscription définitive (article L.6353-8 du code du travail), le jour où le document part à signer.
 * La clé suit le document : s'il est refait, avec d'autres dates par exemple, chacun reçoit la nouvelle version.
 */
export function envoisAvant(f: Faits): { cle: string; nom: string; email: string | null; apprenant: string }[] {
  const accord = circuitAccord(f.signatures);
  if ((!accord && f.x.dossiers.statut === "a_preparer") || accord?.some((s) => s.statut === "refuse") || arrete(f)) return [];
  return f.x.salaries_pdc.map((s) => ({ cle: `avant:${accord?.[0].groupe?.slice(0, 8) ?? "hors"}:${s.apprenant_id}`, nom: nomSalarie(s.donnees), email: emailStagiaire(s) ?? (client(f.x.donnees) === "particulier" ? f.x.donnees.courriel || null : null), apprenant: s.apprenant_id }));
}
/** Une fois la formation commencée, l'information préalable n'a plus de sens : elle n'est jamais envoyée après coup. */
export const avantDebut = (f: Faits) => !!f.x.donnees.debut && f.x.donnees.debut > f.maintenant.jour;

/** Envois de fin de formation attendus : la société, chaque stagiaire, le financeur s'il a une adresse. */
export function envoisFin(f: Faits): { cle: string; nom: string; email: string | null }[] {
  const d = f.x.donnees, formes = f.x.salaries_pdc.filter((s) => s.fin?.heures);
  return [
    ...(client(d) === "particulier" ? [] : [{ cle: "fin:entreprise", nom: d.signataire_nom || d.denomination, email: d.signataire_email || d.courriel || null }]),
    ...formes.map((s) => ({ cle: `fin:stagiaire:${s.apprenant_id}`, nom: nomSalarie(s.donnees), email: emailStagiaire(s) })),
    ...(subrogation(f) && f.suite?.financeur_email ? [{ cle: "fin:financeur", nom: d.opco, email: f.suite.financeur_email }] : []),
  ];
}
export const facturesFaites = (f: Faits) => f.factures.filter((x) => x.statut !== "annulee");
/** Facture enregistrée à la main dans le dossier : l'enchaînement n'en crée pas une deuxième. */
export const factureManuelle = (f: Faits) => facturesFaites(f).some((x) => !x.cle);
export const aFacturer = (f: Faits) => (factureManuelle(f) ? [] : f.propositions.liste.filter((p) => p.montant > 0 && !facturesFaites(f).some((x) => x.cle === p.cle)));

/** Attente d'une signature : qui doit signer, et si c'est à nous. */
function attenteSignature(f: Faits, l: SignatureS[]): { etat: Etat; detail: string } {
  const refus = l.find((s) => s.statut === "refuse"), s = l.find((y) => y.statut === "en_attente");
  if (refus) return { etat: "action", detail: `${refus.signataire_nom} a refusé de signer. Appelez cette personne.` };
  if (!s) return { etat: "cours", detail: "Signature en cours." };
  if (new Date(s.expire_le) < new Date()) return { etat: "action", detail: `Le lien de ${s.signataire_nom} a expiré. Annulez la signature et recommencez.` };
  return s.signataire_email === f.representant ? { etat: "action", detail: `${s.signataire_nom} doit signer : le lien est dans ses mails.` } : { etat: "cours", detail: `On attend la signature de ${s.signataire_nom}. Rappel tout seul tous les 3 jours.` };
}

export function etapes(f: Faits): Etape[] {
  const { x, session } = f, d = x.donnees, type = client(d), statut = x.dossiers.statut, fiche = `/dossiers/pdc/${x.id}`, l: Etape[] = [], jour = f.maintenant.jour;
  const nom = type === "particulier" ? "Contrat" : "Convention";
  const mettre = (cle: Etape["cle"], titre: string, etat: Etat, detail: string, lien?: string) => l.push({ cle, titre, etat, detail, lien });

  // 1. Contrat ou convention
  const accord = circuitAccord(f.signatures);
  if (signe(accord)) mettre("accord", nom, "fait", `Signé${type === "particulier" ? "" : "e"} par les deux parties.`, `${fiche}#convention`);
  else if (statut !== "a_preparer" && !accord) mettre("accord", nom, "fait", `Signé${type === "particulier" ? "" : "e"} hors du Cockpit.`, `${fiche}#convention`);
  else if (accord) { const a = attenteSignature(f, accord); mettre("accord", nom, a.etat, a.detail, `${fiche}#convention`); }
  else if (f.bloquants.length) mettre("accord", nom, "action", `À compléter avant l'envoi : ${f.bloquants[0]}${f.bloquants.length > 1 ? ` (et ${f.bloquants.length - 1} autre${f.bloquants.length > 2 ? "s" : ""})` : ""}`, `${fiche}#convention`);
  else if (envoi(f, "accord")) mettre("accord", nom, "action", "La signature a été annulée ou interrompue. Relisez, puis reprenez l'enchaînement.", `${fiche}#convention`);
  else mettre("accord", nom, "cours", "Prêt à partir en signature, avec le programme.", `${fiche}#convention`);

  // 2. Information des stagiaires : programme, formateur, horaires, évaluation, règlement intérieur
  const info = envoisAvant(f), informes = info.filter((e) => parti(envoi(f, e.cle))), titreInfo = type === "particulier" ? "Information du stagiaire" : "Information des stagiaires";
  const infoRates = info.filter((e) => { const y = envoi(f, e.cle); return y && ((y.statut === "erreur" && y.essais >= 5) || incertain(y)); }), infoSans = info.filter((e) => !e.email && !parti(envoi(f, e.cle)));
  const convoque = f.docs.some((y) => y.modele === "convocation" && y.donnees.suite === x.dossier_id && y.statut === "archive");
  if (info.length && !avantDebut(f)) mettre("information", titreInfo, "fait", informes.length === info.length ? "Programme et informations envoyés." : `${informes.length} sur ${info.length} : rien ne part une fois la formation commencée.`, "#envois");
  else if (!info.length) mettre("information", titreInfo, "attente", `Le programme part le même jour que ${type === "particulier" ? "le contrat" : "la convention"}.`);
  else if (infoRates.length) mettre("information", titreInfo, "action", `Envoi à vérifier pour ${infoRates.map((e) => e.nom).join(", ")}.`, "#envois");
  else if (infoSans.length) mettre("information", titreInfo, "action", `Pas d'e-mail pour ${infoSans.map((e) => e.nom).join(", ")} : remettez le programme et le règlement intérieur en main propre.`, "#envois");
  else if (informes.length < info.length) mettre("information", titreInfo, "cours", `${informes.length} sur ${info.length} envoyés.`, "#envois");
  else if (f.suite && !convoque && !f.joints.some((y) => estReglement(y.titre))) mettre("information", titreInfo, "action", "Programme envoyé, sans règlement intérieur. Choisissez-le dans « Réglages de ce dossier » : il partira avec la convocation.", "#reglages");
  else mettre("information", titreInfo, "fait", "Programme et informations envoyés.", "#envois");

  // 3. OPCO : le dépôt et la réponse passent par son portail
  if (type === "opco") {
    const o = d.opco ?? "l'OPCO", lien = `${fiche}#depot`;
    if (accordOk(f)) mettre("opco", "Accord de l'OPCO", "fait", `Accordé${x.dossiers.montant_accorde == null ? "" : ` : ${Number(x.dossiers.montant_accorde).toLocaleString("fr-FR")} €`}.`, lien);
    else if (statut === "refuse") mettre("opco", "Accord de l'OPCO", "action", `${o} a refusé la demande.`, lien);
    else if (["depose", "en_analyse"].includes(statut)) mettre("opco", "Accord de l'OPCO", "action", `Dès que ${o} répond, notez sa réponse.`, lien);
    else mettre("opco", "Accord de l'OPCO", signe(accord) ? "action" : "attente", signe(accord) ? `À déposer sur l'espace ${o} avec la convention signée.` : "Après la signature de la convention.", lien);
  }

  // 4. Convocation et documents d'avant formation
  const miens = f.docs.filter((y) => y.donnees.suite === x.dossier_id), panne = miens.filter((y) => y.erreur && y.statut !== "annule"), convocations = miens.filter((y) => y.modele === "convocation");
  const qualiopi = `/qualiopi${session ? `?session=${session.id}` : ""}`;
  const prevue = d.debut ? ajouterJours(d.debut, MODELES.convocation.parcours!.jours) : null;
  if (!accordOk(f)) mettre("avant", "Convocation", "attente", `Après ${type === "opco" ? "l'accord de l'OPCO" : `la signature ${type === "particulier" ? "du contrat" : "de la convention"}`}${prevue && prevue > jour ? `, le ${dateFr(prevue)}` : ""}.`);
  else if (panne.length) mettre("avant", "Convocation", "action", `${pluriel(panne.length, "document")} à corriger : ${panne[0].erreur}`, qualiopi);
  else if (convocations.length && convocations.every((y) => y.statut === "archive")) mettre("avant", "Convocation", "fait", "Envoyée.", qualiopi);
  else if (convocations.length) mettre("avant", "Convocation", "cours", `Part le ${dateFr(convocations.find((y) => y.statut !== "archive")!.envoyer_le)}.`, qualiopi);
  else if (session && terminee(f)) mettre("avant", "Convocation", "fait", "Formation déjà passée.", qualiopi);
  else if (f.reglages.length) mettre("avant", "Convocation", "action", `À remplir une seule fois dans les réglages : ${f.reglages.join(", ")}.`, "/qualiopi/reglages");
  else if (!session && !f.suite?.formateur_id && !f.suite?.session_id) mettre("avant", "Convocation", "action", "Choisissez le formateur pour préparer la session.", `${fiche}#emargement`);
  else mettre("avant", "Convocation", "cours", "Session et convocations en préparation.", qualiopi);

  // 5. Émargement
  const seances = session?.seances ?? [], attendues = seances.length * (x.salaries_pdc.length + 1), signees = seances.reduce((t, s) => t + x.salaries_pdc.filter((y) => s.emargements.some((e) => e.apprenant_id === y.apprenant_id && e.confirme_le)).length + (s.emargements.some((e) => e.formateur_id) ? 1 : 0), 0);
  const aRevoir = seances.filter((s) => passee(s, f.maintenant) && s.date < jour && !s.cloturee_le), lienSession = session ? `/sessions/${session.id}` : undefined;
  if (session && !f.memesDates && !finNotee(f)) mettre("emargement", "Émargement", "action", "Les demi-journées de la session ne sont plus celles du document signé. Corrigez la session, ou refaites le document.", lienSession);
  else if (toutClos(f)) mettre("emargement", "Émargement", "fait", signees === attendues ? "Signé par tout le monde, présences confirmées." : `Clôturé, ${signees} sur ${attendues} signatures validées.`, lienSession);
  else if (finNotee(f)) mettre("emargement", "Émargement", "fait", "Heures notées d'après les feuilles signées.", `${fiche}#fin`);
  else if (aRevoir.length) mettre("emargement", "Émargement", "action", `${pluriel(aRevoir.length, "demi-journée")} à terminer : le formateur confirme les présents depuis son lien, ajoutez la feuille papier si besoin, puis clôturez.`, lienSession);
  else if (!seances.length) mettre("emargement", "Émargement", "attente", d.debut ? `Le ${dateFr(d.debut)}.` : "Pendant la formation.");
  else mettre("emargement", "Émargement", seances[0].date <= jour ? "cours" : "attente", seances[0].date <= jour ? `${signees} sur ${attendues} signatures validées. Chacun reçoit son lien à chaque demi-journée.` : `Chacun reçoit son lien par mail à chaque demi-journée, à partir du ${dateFr(seances[0].date)}.`, lienSession);

  // 6. Évaluations
  const acquis = f.docs.find((y) => y.modele === "acquis" && y.statut !== "annule"), fini = terminee(f);
  const lienAcquis = acquis ? `/qualiopi/${acquis.id}` : `${fiche}#fin`;
  if (finNotee(f) || ficheAcquis(f)) mettre("evaluation", "Évaluations", "fait", ficheAcquis(f) ? "Résultats donnés et signés par le formateur." : "Résultats notés dans la demande.", ficheAcquis(f) ? lienAcquis : `${fiche}#fin`);
  else if (acquis?.erreur) mettre("evaluation", "Évaluations", "action", acquis.erreur, lienAcquis);
  else if (fini && (!acquis || (session && ajouterJours(session.seances.at(-1)!.date, 3) < jour))) mettre("evaluation", "Évaluations", "action", acquis ? "Le formateur n'a pas encore rendu l'évaluation. Appelez-le, ou notez les résultats vous-même." : "Notez les résultats de l'évaluation.", acquis ? lienAcquis : `${fiche}#fin`);
  else mettre("evaluation", "Évaluations", fini ? "cours" : "attente", fini ? "On attend la fiche du formateur. Rappel tout seul." : `Le formateur reçoit la fiche du groupe${d.fin ? ` le ${dateFr(d.fin)}` : ""}, les stagiaires leur questionnaire.`, lienAcquis);

  // 7. Certificats et attestations
  const c1 = circuits(f.signatures, "certificats"), c2 = circuits(f.signatures, "attestations"), enCours = [c1, c2].find((c) => c && !signe(c));
  const ecart = f.x.salaries_pdc.filter((s) => ficheAcquis(f) && !s.fin && resultat(ficheAcquis(f)!, s.apprenant_id) === null);
  if (finSignee(f)) mettre("documents", "Certificats et attestations", "fait", "Signés.", `${fiche}#fin`);
  else if (enCours) { const a = attenteSignature(f, enCours); mettre("documents", "Certificats et attestations", a.etat, a.detail, `${fiche}#fin`); }
  else if (finNotee(f) && !f.x.salaries_pdc.some((s) => s.fin!.heures)) mettre("documents", "Certificats et attestations", "action", "Personne n'a suivi la formation : aucun document à faire. Vérifiez l'émargement.", `${fiche}#fin`);
  else if (ecart.length) mettre("documents", "Certificats et attestations", "action", `Pas de résultat pour ${ecart.map((s) => nomSalarie(s.donnees)).join(", ")}. Notez les heures et les résultats.`, `${fiche}#fin`);
  else if (toutClos(f) && ficheAcquis(f)) { const p = incoherences(f); mettre("documents", "Certificats et attestations", p.length ? "action" : "cours", p.length ? p.join(" ") : "En préparation.", `${fiche}#fin`); }
  else mettre("documents", "Certificats et attestations", "attente", "Après l'émargement et l'évaluation.");

  // 8. Envois
  const attendus = envoisFin(f), partis = attendus.filter((e) => parti(envoi(f, e.cle)));
  if (!finSignee(f)) mettre("envois", "Envoi aux intéressés", "attente", { opco: "À la société et à chaque stagiaire.", entreprise: "À la société et à chaque stagiaire.", particulier: "Au stagiaire." }[type]);
  else if (partis.length === attendus.length) mettre("envois", "Envoi aux intéressés", "fait", `Parti : ${pluriel(partis.length, "envoi")}.`, "#envois");
  else {
    const sans = attendus.filter((e) => !e.email && !parti(envoi(f, e.cle))), rates = f.envois.filter((e) => e.cle.startsWith("fin:") && ((e.statut === "erreur" && e.essais >= 5) || incertain(e)));
    if (rates.length) mettre("envois", "Envoi aux intéressés", "action", `Envoi à vérifier pour ${rates.map((e) => e.nom).join(", ")}.`, "#envois");
    else if (sans.length) mettre("envois", "Envoi aux intéressés", "action", `Pas d'e-mail pour ${sans.map((e) => e.nom).join(", ")} : remettez les documents en main propre.`, "#envois");
    else mettre("envois", "Envoi aux intéressés", "cours", `${partis.length} sur ${attendus.length} envoyés.`, "#envois");
  }

  // 9. Facture
  const faites = facturesFaites(f), reste = aFacturer(f), portail = depotPortail(f) && !parti(envoi(f, "depot"));
  const rates = f.envois.filter((e) => e.cle.startsWith("facture:") && ((e.statut === "erreur" && e.essais >= 5) || incertain(e)));
  if (factureManuelle(f)) mettre("facture", "Facture", "fait", `${faites.map((y) => y.numero).join(", ")}, enregistrée dans le dossier.`, `/dossiers/${x.dossier_id}`);
  else if (!finSignee(f)) mettre("facture", "Facture", "attente", "Après la signature des certificats.");
  else if (reste.length && f.propositions.manques.length) mettre("facture", "Facture", "action", `Il manque ${f.propositions.manques.join(", ")}.`, "#facture");
  else if (reste.length && (f.suite?.facture !== "auto" || f.propositions.alertes.length)) mettre("facture", "Facture", "action", "Prête : relisez le montant, puis envoyez-la d'un clic.", "#facture");
  else if (reste.length) mettre("facture", "Facture", "cours", "En préparation.", "#facture");
  else if (rates.length) mettre("facture", "Facture", "action", "Le mail de la facture n'est pas parti.", "#envois");
  else if (portail) mettre("facture", "Facture", "action", `À déposer sur l'espace ${d.opco} : la facture et les certificats.`, "#facture");
  else if (faites.some((y) => !y.envoyee_le)) mettre("facture", "Facture", "cours", "Envoi en cours.", "#facture");
  else mettre("facture", "Facture", "fait", faites.length ? `${faites.map((y) => y.numero).join(", ")} envoyée${faites.length > 1 ? "s" : ""}.` : "Rien à facturer.", "#facture");
  return l;
}

/** Le formateur et l'émargement ne disent pas la même chose : une personne tranche. */
export function incoherences(f: Faits): string[] {
  const doc = ficheAcquis(f);
  if (!doc || !f.session) return [];
  return f.x.salaries_pdc.flatMap((s) => {
    const r = resultat(doc, s.apprenant_id), present = f.session!.seances.some((q) => q.emargements.some((e) => e.apprenant_id === s.apprenant_id && e.confirme_le)), n = nomSalarie(s.donnees);
    return r === "absent" && present ? [`${n} a des présences confirmées, mais le formateur l'a noté absent dans l'évaluation.`] : r !== "absent" && !present ? [`${n} a un résultat, mais aucune présence signée et confirmée.`] : [];
  });
}
