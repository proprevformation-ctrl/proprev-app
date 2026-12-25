import "server-only";
import type { Donnees } from "@/data/alternance";
import { MENTIONS_TVA, MODALITES } from "@/data/pdc";
import { nombre } from "../alternance/calculs";
import { dateFr, euros as eurosFr } from "../format";
import { nouveauDocument } from "../pdfTexte";
import { adresseSociete, jours, lieu, prix, type Salarie } from "./regles";

const euros = (n: number) => eurosFr(n).replace(/[\u202f\u00a0]/g, " ");
const nb = (n: number) => String(n).replace(".", ",");
const lignes = (t = "") => t.split(/\r?\n/).map((l) => l.trim().replace(/^[-•*]\s*/, "")).filter(Boolean);

/**
 * Convention de formation professionnelle : trame des conventions PROPREV déjà acceptées par AKTO, OPCO EP et OPCO Mobilités, et mentions de l'article D. 6353-1
 * du code du travail (intitulé, objectif, contenu, moyens, durée, période, part à distance, déroulement, suivi, sanction, prix et règlement).
 */
export async function conventionPdc(d: Donnees, salaries: Salarie[], o: Donnees, jour: string) {
  const p = prix(d, salaries.length);
  if (!p) throw new Error("Prix de la formation manquant.");
  const n = jours(d)!, distance = d.modalite === "distance" ? nombre(d.heures)! : nombre(d.distance) ?? 0, acompte = nombre(d.acompte) ?? 0;
  const siege = [[o.numero, o.voie].filter(Boolean).join(" "), [o.cp, o.commune].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const pdf = await nouveauDocument(`Convention de formation ${d.denomination}`, [o.denomination, siege, `SIRET ${o.siret}`, o.contact_tel, o.contact_email].filter(Boolean).join(" · "));
  const { texte, titre } = pdf, liste = (t?: string) => lignes(t).forEach((l) => texte(`•  ${l}`, { x: 62, apres: 1 })), gras = (t: string) => texte(t, { gras: true, apres: 2 });

  texte(o.denomination, { gras: true, taille: 12, apres: 8 });
  texte("CONVENTION DE FORMATION PROFESSIONNELLE", { gras: true, taille: 15, apres: 2 });
  texte("Articles L. 6353-1 et D. 6353-1 du code du travail", { gris: true, apres: 10 });
  texte("Entre les soussignés :");
  texte(`1) ${o.denomination}, ${siege}, SIRET ${o.siret}, déclaration d'activité n° ${o.nda} auprès du préfet de région ${o.region} (cet enregistrement ne vaut pas agrément de l'État), représenté par ${o.representant_nom}, ${o.representant_qualite},`);
  texte(`2) ${d.denomination}, ${adresseSociete(d)}, SIRET ${d.siret}, représentée par ${d.signataire_nom}, ${d.signataire_qualite}${d.opco ? `, relevant de l'opérateur de compétences ${d.opco}` : ""},`);
  texte("est conclue la convention suivante, en application des dispositions du Livre III de la sixième partie du code du travail portant organisation de la formation professionnelle.");

  titre("Article 1er : Objet de la convention");
  texte(`L'organisme ${o.denomination} organisera l'action de formation suivante :`);
  texte(`Intitulé de l'action : ${d.intitule}`, { gras: true });
  texte("Catégorie d'action (article L. 6313-1 du code du travail) : action de formation.");
  gras("Objectif professionnel :");
  lignes(d.objectif_pro).forEach((l) => texte(l));
  gras("Objectifs pédagogiques :");
  liste(d.objectifs);
  pdf.espace(4);
  texte(`Contenu de l'action : ${d.contenu ? "voir le programme en annexe 1, qui fait partie de la convention." : "voir le programme joint, qui fait partie de la convention."}`);
  gras("Moyens humains :");
  lignes(d.moyens_humains).forEach((l) => texte(l));
  gras("Moyens pédagogiques et techniques :");
  liste(d.moyens);
  pdf.espace(4);
  texte(`Durée : ${nb(nombre(d.heures)!)} heures par stagiaire, soit ${n} jour${n > 1 ? "s" : ""} de formation. Part à distance : ${distance ? `${nb(distance)} heures` : "aucune"}.`);
  texte(`Période : ${d.debut === d.fin ? `le ${dateFr(d.debut)}` : `du ${dateFr(d.debut)} au ${dateFr(d.fin)} inclus`}${d.dates ? ` (${d.dates})` : ""}, ${d.horaires}.`);
  texte(`Lieu : ${lieu(d)}${d.lieu === "societe" ? " (locaux de l'entreprise)" : ""}. Type : ${d.type === "intra" ? "intra-entreprise" : "inter-entreprises"}.`);

  titre("Article 2 : Effectif formé");
  texte("Public visé au sens de l'article L. 6313-3 du code du travail : 2° De favoriser l'adaptation des travailleurs à leur poste de travail, à l'évolution des emplois ainsi que leur maintien dans l'emploi et de participer au développement de leurs compétences en lien ou non avec leur poste de travail. Elles peuvent permettre à des travailleurs d'acquérir une qualification plus élevée.");
  texte(`L'organisme ${o.denomination} accueillera ${salaries.length > 1 ? "les personnes suivantes" : "la personne suivante"} :`);
  salaries.forEach(({ donnees: s }) => texte(`•  ${s.sexe === "F" ? "Madame" : "Monsieur"} ${(s.nom_usage || s.nom).toUpperCase()} ${s.prenom}${s.poste ? `, ${s.poste}` : ""}`, { x: 62, apres: 1 }));

  titre("Article 3 : Dispositions financières");
  texte("En contrepartie de cette action de formation, l'employeur s'acquittera des coûts suivants :");
  pdf.tableau(["Désignation", "Montant HT"], [
    [p.forfait ? `Frais de formation : forfait pour ${nb(nombre(d.heures)!)} h et ${salaries.length} stagiaire${salaries.length > 1 ? "s" : ""}` : `Frais de formation : ${euros(nombre(d.tarif)!)} x ${nb(nombre(d.heures)!)} h x ${salaries.length} stagiaire${salaries.length > 1 ? "s" : ""}`, euros(p.pedagogique)],
    ...(p.frais ? [["Frais annexes (repas, transport, hébergement)", euros(p.frais)]] : []),
    ["Total", euros(p.total)],
  ], [375, 120], true);
  texte(`Sommes versées par l'entreprise à titre d'acomptes : ${euros(acompte)}. Sommes restant dues : ${euros(p.total - acompte)}.`);
  texte(`${MENTIONS_TVA[d.mention_tva]}. TOTAL GÉNÉRAL : ${euros(p.total)} TTC.`, { gras: true });

  titre("Article 4 : Modalités de déroulement et de suivi");
  texte(`Modalité : ${MODALITES[d.modalite].toLowerCase()}. Le formateur accompagne et assiste le stagiaire tout au long de la formation. Le stagiaire peut le solliciter à tout moment pendant les heures de formation pour une question pédagogique et obtenir une aide immédiate.`);
  if (distance) texte("À distance : assistance du formateur pendant les séances, relevés de connexion conservés.");
  texte("Suivi : feuilles d'émargement signées par demi-journée par les stagiaires et le formateur, évaluations réalisées au cours de la formation, certificat de réalisation remis à la fin.");

  titre("Article 5 : Modalités de sanction");
  texte(d.certifiante === "oui" ? `La formation prépare à la certification suivante : ${d.certification}.` : "En application de l'article L. 6313-7 du code du travail, cette formation, qui ne prépare pas à une certification, peut faire l'objet d'une attestation dont le titulaire peut se prévaloir.");
  texte("Une attestation mentionnant les objectifs, la nature et la durée de l'action ainsi que les résultats de l'évaluation des acquis sera remise à chaque stagiaire à l'issue de la formation.");

  titre("Article 6 : Modalités de règlement");
  texte(`Le coût de la formation, objet de la présente, s'élève à ${euros(p.total)} HT, soit ${euros(p.total)} TTC. Cette somme couvre l'intégralité des frais engagés par l'organisme de formation pour cette session.`);
  texte(d.subrogation === "oui"
    ? `En cas de prise en charge par l'opérateur de compétences${d.opco ? ` ${d.opco}` : ""}, le règlement sera effectué par celui-ci dans la limite de l'accord de prise en charge ; le solde éventuel restera à la charge de l'entreprise. À régler à réception de la facture sous 30 jours.`
    : `L'entreprise règle l'organisme à réception de la facture, sous 30 jours. Elle demande ensuite son remboursement à ${d.opco || "son opérateur de compétences"}, dans la limite de l'accord de prise en charge.`);

  titre("Article 7 : Dédit ou abandon");
  texte(`En cas de dédit par l'entreprise à moins de ${d.dedit} jours francs avant le début de l'action mentionnée à l'article 1er, ou d'abandon en cours de formation par un ou plusieurs stagiaires, l'organisme remboursera sur le coût total les sommes qu'il n'aura pas réellement dépensées ou engagées pour la réalisation de ladite action.`);
  titre("Article 8 : Différends éventuels");
  texte(`Si une contestation ou un différend ne peuvent être réglés à l'amiable, le tribunal de ${o.tribunal || "Paris"} sera seul compétent pour régler le litige.`, { apres: 10 });
  texte(`Fait en double exemplaire, à ${o.commune}, le ${dateFr(jour)}.`, { apres: 8 });
  const [societe, organisme] = pdf.signatures([
    { titre: "Pour l'entreprise (cachet et signature)", detail: `${d.denomination}\n${d.signataire_nom}, ${d.signataire_qualite}` },
    { titre: "Pour l'organisme (cachet et signature)", detail: `${o.denomination}\n${o.representant_nom}, ${o.representant_qualite}` },
  ]);
  if (d.contenu) {
    pdf.nouvellePage();
    texte("ANNEXE 1 : PROGRAMME DE LA FORMATION", { gras: true, taille: 13, apres: 4 });
    texte(`${d.intitule}, ${nb(nombre(d.heures)!)} heures`, { gras: true, apres: 8 });
    d.contenu.split(/\r?\n/).forEach((l) => (l.trim() ? texte(l.trim(), { apres: 2 }) : pdf.espace(6)));
  }
  return { octets: await pdf.finir(), zones: { societe, organisme } };
}
