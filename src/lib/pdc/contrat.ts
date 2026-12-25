import "server-only";
import type { Donnees } from "@/data/alternance";
import { COORDONNEES, MENTIONS_TVA, MODALITES } from "@/data/pdc";
import { nombre } from "../alternance/calculs";
import { dateFr } from "../format";
import { euros, lignes, nb, periode } from "./convention";
import { nouveauPapier } from "./papier";
import { adresseSociete, civilite, horaires, jours, lieu, nomModele, prix, type Salarie } from "./regles";

/**
 * Contrat de formation professionnelle avec un particulier (code du travail, articles L.6353-3 à L.6353-7).
 * Les mentions de l'article L.6353-4 sont obligatoires : sans elles le contrat est nul. Il est signé à distance,
 * d'où le délai de rétractation de 14 jours du code de la consommation, plus long que les 10 jours du code du travail.
 */
export async function contratParticulier(d: Donnees, stagiaire: Salarie, o: Donnees, jour: string, programme?: Uint8Array) {
  const p = prix(d, 1);
  if (!p) throw new Error("Prix de la formation manquant.");
  const n = jours(d)!, heures = nb(nombre(d.heures)!), acompte = nombre(d.acompte) ?? 0, nom = nomModele(stagiaire.donnees);
  const pdf = await nouveauPapier(`Contrat de formation ${nom}`, o), { texte, article } = pdf;

  pdf.grandTitre("CONTRAT DE FORMATION PROFESSIONNELLE", "(Articles L.6353-3 à L.6353-7 du code du travail)");
  texte([["Entre les soussignés :"]]);
  texte(`1) ${o.denomination}, 2 avenue du 1er Mai 91120 PALAISEAU, Siret ${o.siret}, déclaration d'activité n° ${o.nda} auprès de la DRIEETS ${o.region}, représentée par ${o.representant_nom}, ${o.representant_qualite}, ci-après « l'organisme »,`, { apres: 2 });
  texte(["2) ", [`${civilite(stagiaire.donnees)} ${nom}`], ", ", [adresseSociete(d)], `, ${d.courriel}${d.telephone ? `, ${d.telephone}` : ""}, ci-après « le stagiaire »,`], { apres: 2 });
  texte("est conclu le contrat suivant. Le stagiaire suit la formation à titre individuel et la paie lui-même.");

  article("Article 1er : Objet");
  texte(["L'organisme organise l'action de formation suivante : ", [d.intitule], "."]);

  article("Article 2 : Nature et caractéristiques de la formation");
  texte("- Catégorie (article L.6313-1 du code du travail) : action de formation.");
  texte("- Objectifs :", { apres: 2 });
  pdf.puces(lignes(d.objectifs));
  texte(["- Durée : ", [heures], " heures, soit ", [String(n)], ` jour${n > 1 ? "s" : ""}`]);
  texte("- Programme : joint en annexe 1.");
  texte(["- Sanction de la formation : ", d.certifiante === "oui" ? `préparation à la certification ${d.certification}, et attestation de fin de formation.` : "attestation de fin de formation, avec les résultats de l'évaluation des acquis (article L.6353-1 du code du travail)."]);

  article("Article 3 : Niveau demandé avant l'entrée en formation");
  texte(lignes(d.prerequis).join(" "));

  article("Article 4 : Organisation de la formation");
  texte(["- Dates et horaires : ", ...periode(d), d.debut === d.fin ? ", " : " inclus, ", [horaires(d, true)], d.dates ? ` (${lignes(d.dates).join(" ")})` : ""]);
  texte(["- Lieu : ", [lieu(d)], d.modalite === "distance" ? "" : ` (${MODALITES[d.modalite].toLowerCase()})`]);
  if (nombre(d.distance)) texte(`- Heures à distance : ${nb(nombre(d.distance)!)} heures. Le stagiaire reçoit ses codes d'accès avant le début et peut joindre le formateur pendant les heures de formation.`);
  texte(`- Effectif : ${nb(nombre(d.groupe)!)} stagiaire${nombre(d.groupe)! > 1 ? "s" : ""} au plus.`);
  texte([["- Moyens pédagogiques et techniques :"], ` ${lignes(d.moyens).join(" ")}`]);
  texte([["- Contrôle des connaissances :"], ` ${lignes(d.evaluation).join(" ")}`]);
  texte([["- Formateur, diplômes, titres et références :"], ` ${lignes(d.formateur_titres).join(" ")}`]);
  texte("- Présence : le stagiaire signe une feuille d'émargement à chaque demi-journée.");

  article("Article 5 : Délai de rétractation");
  texte("Le stagiaire a quatorze jours à partir de la signature de ce contrat pour se rétracter, sans donner de motif. Ce délai s'applique aux contrats signés à distance (article L.221-18 du code de la consommation) ; il remplace le délai de dix jours de l'article L.6353-5 du code du travail.");
  texte(`Il prévient l'organisme par lettre recommandée avec avis de réception, avec le formulaire de l'annexe 2 ou par un écrit sans ambiguïté, à ${COORDONNEES.adresse} ou à ${COORDONNEES.courriel}. Aucune somme n'est alors due.`);

  article("Article 6 : Prix et paiement");
  texte(p.forfait ? ["Prix de la formation : ", [euros(p.pedagogique)], ` € pour ${heures} heures.`] : ["Prix de la formation : ", [euros(nombre(d.tarif)!)], " € x ", [heures], " heures = ", [euros(p.pedagogique)], " €"]);
  if (p.frais) texte(["Frais annexes : ", [euros(p.frais)], " €"]);
  texte([["Total à payer par le stagiaire : "], [euros(p.total)], ` € (T.V.A. : ${MENTIONS_TVA[d.mention_tva]})`]);
  texte("Aucun paiement n'est demandé avant la fin du délai de rétractation (article L.6353-6 du code du travail).");
  if (acompte) texte(["À la fin de ce délai, le stagiaire verse ", [euros(acompte)], " €, soit au plus 30 % du prix. Reste à payer : ", [euros(p.total - acompte)], " €."]);
  texte(`Suite du paiement : ${lignes(d.echeancier).join(" ")}`);

  pdf.reserver(300); // les signatures ne restent pas seules sur la dernière page
  article("Article 7 : Arrêt de la formation");
  texte("Si l'organisme arrête la formation, ou si le stagiaire l'arrête pour un autre motif que la force majeure, seules les heures réellement suivies sont dues, au prorata de leur valeur prévue au contrat. Les sommes payées en trop sont rendues.");
  texte("Si le stagiaire est empêché par un cas de force majeure dûment reconnu, il peut rompre le contrat. Seules les heures réellement suivies sont dues, au prorata (article L.6353-7 du code du travail).");
  article("Article 8 : Réclamation, médiation et litige");
  texte(`Le stagiaire écrit d'abord à l'organisme : ${COORDONNEES.courriel}. Sans accord, il peut saisir gratuitement ${o.mediateur ? `le médiateur de la consommation : ${o.mediateur.replace(/\s+/g, " ")}` : "un médiateur de la consommation (article L.612-1 du code de la consommation)"}. À défaut, le tribunal compétent selon la loi est saisi.`);
  texte(["Fait en double exemplaire, à ", [COORDONNEES.ville], ", le ", [dateFr(jour)]], { apres: 8 });
  const [client, organisme] = pdf.signatures([
    { titre: "Le stagiaire", lignes: ["Signature"] },
    { titre: "Pour l'organisme de formation", lignes: ["Cachet de l'organisme et signature"] },
  ]);

  // l'annexe 2 est avant le programme joint : elle ne se perd pas derrière un long PDF
  pdf.nouvellePage();
  pdf.grandTitre("ANNEXE 2 : FORMULAIRE DE RÉTRACTATION", "(À renvoyer seulement si vous voulez vous rétracter)");
  pdf.espace(10);
  for (const t of [`À l'attention de ${o.denomination}, ${COORDONNEES.adresse}, ${COORDONNEES.courriel}`, `Je vous notifie ma rétractation du contrat de formation « ${d.intitule} ».`, "Contrat signé le : ................................................", "Nom et prénom : ................................................", "Adresse : ................................................................................................", "Date : ................................................", "Signature (seulement si ce formulaire est envoyé sur papier) :"]) texte(t, { apres: 14 });
  if (programme) await pdf.joindre(programme);
  else if (d.contenu) {
    pdf.nouvellePage();
    pdf.grandTitre("ANNEXE 1 : PROGRAMME DE LA FORMATION", "");
    texte([[`${d.intitule}, ${heures} heures`]], { apres: 8 });
    d.contenu.split(/\r?\n/).forEach((l) => (l.trim() ? texte(l.trim(), { apres: 2 }) : pdf.espace(6)));
  }
  return { octets: await pdf.doc.save(), zones: { societe: client, organisme } };
}
