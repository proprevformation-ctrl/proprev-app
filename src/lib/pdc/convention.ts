import "server-only";
import type { Donnees } from "@/data/alternance";
import { COORDONNEES, MENTIONS_TVA, MODALITES } from "@/data/pdc";
import { nombre } from "../alternance/calculs";
import { dateFr } from "../format";
import { nouveauPapier } from "./papier";
import { adresseSociete, horaires, jours, lieu, nomModele, prix, type Salarie } from "./regles";

const euros = (n: number) => n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/[\u202f\u00a0]/g, " ");
export const nb = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");
export const lignes = (t = "") => t.split(/\r?\n/).map((l) => l.trim().replace(/^[-•*]\s*/, "")).filter(Boolean);
export const periode = (d: Donnees) => (d.debut === d.fin ? ["le ", [dateFr(d.debut)]] : ["du ", [dateFr(d.debut)], " au ", [dateFr(d.fin)]]) as (string | [string])[];

/**
 * Convention de formation professionnelle : texte et présentation du modèle vierge PROPREV du 25/12/2026. Les seuls ajouts, absents du modèle,
 * n'apparaissent que si la demande en a besoin : jours non consécutifs, distance, forfait, frais annexes, certification, paiement sans subrogation.
 */
export async function conventionPdc(d: Donnees, salaries: Salarie[], o: Donnees, jour: string, programme?: Uint8Array) {
  const p = prix(d, salaries.length);
  if (!p) throw new Error("Prix de la formation manquant.");
  const n = jours(d)!, heures = nb(nombre(d.heures)!), distance = d.modalite === "distance" ? nombre(d.heures)! : nombre(d.distance) ?? 0, acompte = nombre(d.acompte) ?? 0;
  const s = salaries.length > 1 ? "s" : "", opco = d.opco ? `l'OPCO ${d.opco.replace(/^OPCO /i, "")}` : "l'OPCO";
  const pdf = await nouveauPapier(`Convention de formation ${d.denomination}`, o), { texte, article } = pdf;

  pdf.grandTitre("CONVENTION DE FORMATION PROFESSIONNELLE", "(Article L.6353-1 du code du travail — Décret n° 2018-1341 du 28 décembre 2018)");
  texte([["Entre les soussignés :"]]);
  texte(`1) ${o.denomination}, 2 avenue du 1er Mai 91120 PALAISEAU, Siret ${o.siret}, déclaration d'activité n° ${o.nda} auprès de la DRIEETS ${o.region},`, { apres: 2 });
  texte(["2) ", [d.denomination], ", ", [adresseSociete(d)], ", Siret ", [d.siret.replace(/\s/g, "")], ", représentée par ", [d.signataire_nom], ", ", [d.signataire_qualite], ","], { apres: 2 });
  texte("est conclue la convention suivante, en application des dispositions du Livre III de la sixième partie du code du travail portant organisation de la formation professionnelle.");

  article("Article 1er : Objet de la convention");
  texte(`L'organisme ${o.denomination} organisera l'action de formation suivante :`);
  texte(["- Intitulé de l'action : ", [d.intitule]]);
  texte("- Catégorie d'action de formation (article L.6313-1 du code du travail) : Les actions de formation.");
  texte("- Objectifs pédagogiques :", { apres: 2 });
  pdf.puces(lignes(d.objectifs));
  texte(["- Objectif professionnel : ", [lignes(d.objectif_pro).join(" ")]]);
  texte("- Contenu de l'action de formation : programme joint en annexe 1.");
  texte([["Moyens humains :"], ` un formateur qualifié en ${d.domaine}, désigné par ${o.denomination}. En cas de question pédagogique, le formateur répondra immédiatement au besoin du stagiaire.`]);
  texte([["Moyens pédagogiques :"]], { apres: 2 });
  pdf.puces(["Apport théorique du formateur", `Réflexion collective et études de cas propres à ${d.secteur}`, "QCM en entrée et en sortie de formation", "Ressources pédagogiques PDF fournies au stagiaire en entrée de formation"]);
  texte([["Moyens techniques :"], " ressources pédagogiques en format papier et PDF, ordinateur et support de projection."]);
  texte(["- Durée : ", [heures], " heures soit ", [String(n)], ` jour${n > 1 ? "s" : ""} de formation${distance && d.modalite === "mixte" ? `, dont ${nb(distance)} heures à distance` : ""}`]);
  texte(["- Lieu : ", [lieu(d)], d.modalite === "distance" ? "" : ` (${MODALITES[d.modalite].toLowerCase()})`]);
  texte(["- Dates et horaires : ", ...periode(d), d.debut === d.fin ? ", " : " inclus, ", [horaires(d)], d.dates ? ` (${lignes(d.dates).join(" ")})` : ""]);

  article("Article 2 : Effectif formé");
  texte("- Public visé au sens de l'article L.6313-3 du code du travail : 2° De favoriser l'adaptation des travailleurs à leur poste de travail, à l'évolution des emplois ainsi que leur maintien dans l'emploi et de participer au développement de leurs compétences en lien ou non avec leur poste de travail. Elles peuvent permettre à des travailleurs d'acquérir une qualification plus élevée.");
  texte(`L'organisme ${o.denomination} accueillera ${s ? "les personnes suivantes" : "la personne suivante"} :`, { apres: 2 });
  pdf.puces(salaries.map((x) => nomModele(x.donnees)), true);

  article("Article 3 : Dispositions financières");
  texte("En contrepartie de cette action de formation, l'employeur s'acquittera des coûts suivants :");
  texte(p.forfait ? ["Frais de formation : forfait pour ", [heures], " heures et ", [String(salaries.length)], ` stagiaire${s} = `, [euros(p.pedagogique)], " € HT"]
    : ["Frais de formation : ", [euros(nombre(d.tarif)!)], " € HT / heure / stagiaire x ", [heures], " heures x ", [String(salaries.length)], ` stagiaire${s} = `, [euros(p.pedagogique)], " € HT"]);
  if (p.frais) texte(["Frais annexes (repas, transport, hébergement) : ", [euros(p.frais)], " € HT"]);
  texte(["Sommes versées par l'entreprise à titre d'acomptes : ", [euros(acompte)], " € HT"]);
  texte(["Sommes restant dues : ", [euros(p.total - acompte)], " € HT"]);
  texte(`T.V.A. : ${MENTIONS_TVA[d.mention_tva]}`);
  texte([["TOTAL GÉNÉRAL : "], [euros(p.total)], " € TTC"]);

  article("Article 4 : Modalités de déroulement et de suivi");
  texte(`Le formateur accompagne et assiste les stagiaires tout au long de la formation, qui sera dispensée ${{ presentiel: "en présentiel", distance: "à distance", mixte: "en présentiel et à distance" }[d.modalite]}. Les stagiaires pourront le solliciter à tout moment pendant les heures de formation pour une question pédagogique afin d'obtenir une aide immédiate en vue du bon déroulement de l'action de formation.`);
  pdf.puces(["Feuilles d'émargement signées par les stagiaires et le formateur par demi-journée", ...(distance ? ["À distance : assistance du formateur pendant les séances et relevés de connexion"] : [])]);

  article("Article 5 : Modalités de sanction (diplôme, titre professionnel, certification, attestation de fin de formation ou autres)");
  texte(`${d.certifiante === "oui" ? `La formation prépare à la certification suivante : ${d.certification}.` : "En application de l'article L.6313-7 du Code du travail, les autres formations peuvent faire l'objet d'une attestation dont le titulaire peut se prévaloir."} Une attestation mentionnant les objectifs, la nature et la durée de l'action et les résultats de l'évaluation des acquis de la formation sera remise à l'issue de la formation.`);

  article("Article 6 : Modalités de règlement");
  texte(["Le coût de la formation, objet de la présente, s'élève à : ", [euros(p.total)], " euros HT soit ", [euros(p.total)], ` euros TTC. Cette somme couvre l'intégralité des frais engagés par l'organisme de formation pour cette session. ${d.subrogation === "oui"
    ? `En cas de prise en charge par ${opco}, le règlement sera effectué par l'OPCO dans la limite de l'accord de prise en charge ; le solde éventuel restera à la charge de l'entreprise. À régler à réception de la facture sous 30 jours.`
    : `À régler par l'entreprise à réception de la facture sous 30 jours. L'entreprise demande ensuite son remboursement à ${opco}, dans la limite de l'accord de prise en charge.`}`]);

  pdf.reserver(270); // les signatures ne restent pas seules sur la dernière page
  article("Article 7 : Dédit ou abandon");
  texte(`En cas de dédit par l'entreprise à moins de ${d.dedit} jours francs avant le début de l'action mentionnée à l'article 1, ou d'abandon en cours de formation par un ou plusieurs stagiaires, l'organisme remboursera sur le coût total les sommes qu'il n'aura pas réellement dépensées ou engagées pour la réalisation de ladite action.`);
  article("Article 8 : Différends éventuels");
  texte(`Si une contestation ou un différend ne peuvent être réglés à l'amiable, le ${COORDONNEES.tribunal} sera seul compétent pour régler le litige.`);
  texte(["Fait en double exemplaire, à ", [COORDONNEES.ville], ", le ", [dateFr(jour)]], { apres: 8 });
  const [societe, organisme] = pdf.signatures([
    { titre: "Pour l'entreprise", lignes: ["Cachet de l'entreprise et signature"] },
    { titre: "Pour l'organisme de formation", lignes: ["Cachet de l'organisme et signature"] },
  ]);
  if (programme) await pdf.joindre(programme);
  else if (d.contenu) {
    pdf.nouvellePage();
    pdf.grandTitre("ANNEXE 1 : PROGRAMME DE LA FORMATION", "");
    texte([[`${d.intitule}, ${heures} heures`]], { apres: 8 });
    d.contenu.split(/\r?\n/).forEach((l) => (l.trim() ? texte(l.trim(), { apres: 2 }) : pdf.espace(6)));
  }
  return { octets: await pdf.doc.save(), zones: { societe, organisme } };
}
