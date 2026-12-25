import "server-only";
import type { Contrat, Donnees } from "@/data/alternance";
import { dateFr, euros as eurosFr } from "../format";
import { nouveauDocument } from "../pdfTexte";
import { financement, nombre } from "./calculs";
import type { Rubrique } from "./demande";

const euros = (n: number) => eurosFr(n).replace(/[\u202f\u00a0]/g, " ");
const adresse = (d: Donnees, p = "") => [[d[`${p}numero`], d[`${p}voie`]].filter(Boolean).join(" "), d[`${p}complement`], [d[`${p}cp`], d[`${p}commune`]].filter(Boolean).join(" ")].filter(Boolean).join(", ");
const nomApprenti = (a: Donnees) => [a.prenom, a.nom_usage || a.nom].filter(Boolean).join(" ");

/**
 * Convention de formation par apprentissage, sur la trame commune des OPCO
 * (https://www.opcoep.fr/ressources/centre-ressources/modele/modele-convention-formation-apprentissage-opcoep.docx).
 */
export async function convention(x: Contrat, cfa: Donnees, opco: string | null) {
  const { employeur: e, apprenti: a, contrat: c, formation: f } = x, plan = financement(c, f, a);
  if (!plan) throw new Error("Dates du contrat ou montants manquants.");
  const d = await nouveauDocument(`Convention de formation ${nomApprenti(a)}`, `Convention de formation par apprentissage · ${nomApprenti(a)} · ${e.denomination ?? ""}`);
  const contact = (t: string, nom: string, mail: string, tel: string) => d.texte(`${t} : ${nom}, ${mail}, ${tel}`);
  d.texte("CONVENTION DE FORMATION PAR APPRENTISSAGE", { gras: true, taille: 15, apres: 10 });
  d.texte("Entre les soussignés :");
  d.texte(`Le centre de formation d'apprentis, ci-après « CFA », ${cfa.denomination}, ${adresse(cfa)}, SIRET ${cfa.siret}, UAI ${cfa.uai}, enregistré sous le numéro de déclaration d'activité ${cfa.nda} auprès de la préfecture de région ${cfa.region}, représenté par ${cfa.representant_nom}, ${cfa.representant_qualite}.`);
  contact("Contact opérationnel", cfa.contact_nom, cfa.contact_email, cfa.contact_tel);
  d.texte(`Et l'entreprise ${e.denomination}, ${adresse(e)}, SIRET ${e.siret}, IDCC ${e.idcc?.padStart(4, "0")}, représentée par ${e.signataire_nom}, ${e.signataire_qualite}, relevant de l'opérateur de compétences ${opco ?? "à préciser"}.`);
  contact("Contact opérationnel", e.signataire_nom, e.courriel, e.telephone);
  d.texte("est conclue la présente convention, en application des dispositions des Livres II et III de la sixième partie du code du travail.");

  d.titre("Article 1er. Objet de la convention");
  d.texte(`Le CFA ${cfa.denomination} organise une action de formation par apprentissage au sens de l'article L. 6313-6 du code du travail.`);
  d.texte(`Intitulé et objectif de l'action : préparer à l'obtention de « ${f.intitule} » (code diplôme ${f.code_diplome}, RNCP ${f.rncp.replace(/\D/g, "")}).`);
  d.texte(`Contenu de l'action : ${f.contenu}`);
  d.texte(`Durée de l'action de formation : du ${dateFr(f.debut)} au ${dateFr(f.fin)}.`);
  d.texte(`Lieu principal de la formation : ${f.lieu_nom ? `${f.lieu_nom}, ${adresse(f, "lieu_")}, ${f.lieu_siret ? `SIRET ${f.lieu_siret}` : "sans SIRET propre"}${f.lieu_uai ? `, UAI ${f.lieu_uai}` : ""}` : `${cfa.denomination}, ${adresse(cfa)}, SIRET ${cfa.siret}, UAI ${cfa.uai}`}.`);
  d.texte(`Périodes de réalisation en entreprise et en CFA : ${f.rythme}`);

  d.titre("Article 2. Modalités de déroulement, de suivi et d'obtention du diplôme ou du titre");
  d.texte(`Modalités de déroulement : ${cfa.deroulement}`);
  d.texte(`Nombre d'heures total : ${f.heures}. Dont nombre d'heures à distance : ${f.distance}.`);
  d.texte(`Moyens prévus : ${cfa.moyens}`);
  d.texte(`Modalités de suivi : ${cfa.suivi}`);
  d.texte(`Modalités d'obtention du diplôme ou du titre : ${cfa.obtention}`);

  d.titre("Article 3. Bénéficiaire de l'action de formation en apprentissage");
  d.texte(`Prénom et nom : ${a.prenom} ${a.nom}`);
  d.texte(`Contrat du ${dateFr(c.debut)} au ${dateFr(c.fin)}.`);
  if (f.debut < c.debut) d.texte(`La formation a débuté avant le contrat, sous statut de stagiaire de la formation professionnelle, à compter du ${dateFr(f.debut)}.`);

  d.titre("Article 4. Dispositions financières liées à la convention");
  d.texte("Conformément à l'article L. 6211-1 du code du travail, la gratuité de la formation est garantie à l'apprenti et, le cas échéant, à son représentant légal. Dès lors, aucune somme ne peut leur être demandée.");
  d.tableau(
    ["Année d'exécution", "Prix net de taxe [A]", "Prise en charge OPCO [B]", "Participation employeur [C]", "À payer par l'OPCO [D = B - C]", "À verser par l'employeur [E = A - D]"],
    plan.lignes.map((l, i) => [`${i + 1}${i ? "e" : "re"} année`, l.prix, l.priseEnCharge, l.participation, l.opco, l.employeur].map((v) => (typeof v === "number" ? euros(v) : v))),
    [75, 80, 84, 86, 84, 86],
  );
  d.texte("Montants calculés au nombre de jours du contrat. La participation [C] concerne les certifications de niveau 6 et plus. La prise en charge est accordée par l'OPCO dans la limite du niveau en vigueur et du prix de la prestation.", { taille: 8, gris: true });

  d.titre("Article 5. Frais annexes");
  const nuits = nombre(f.nuitees) ?? 0, repas = nombre(f.repas) ?? 0, equip = nombre(f.equipement) ?? 0;
  d.texte(`Hébergement (6 € par nuit) : ${nuits} nuitée(s) envisagée(s), soit ${euros(nuits * 6)}. Restauration (3 € par repas) : ${repas} repas envisagé(s), soit ${euros(repas * 3)}.`);
  d.texte(equip ? `Premier équipement pédagogique : oui, ${euros(equip)}, dans la limite du forfait pris en charge par l'OPCO.` : "Premier équipement pédagogique : non.");
  d.texte("Frais liés à la mobilité internationale : non.");

  d.titre("Article 6. Modalités de règlement");
  d.texte(plan.lignes.some((l) => l.employeur > 0) ? "Les sommes à la charge de l'employeur sont payables à 30 jours à réception de la facture du CFA. La participation obligatoire est facturée après la période probatoire." : "Aucune somme n'est à la charge de l'employeur au titre de la présente convention, sous réserve de l'accord de prise en charge de l'OPCO.");

  d.titre("Article 7. Mandat");
  d.texte("Par la présente convention, l'entreprise signataire donne mandat au CFA signataire, qui l'accepte, pour accomplir toutes formalités nécessaires aux opérations prévues à l'article L. 6224-1 du code du travail.");
  d.texte("Le CFA mandataire ne reçoit aucune rémunération, ledit mandat étant accompli à titre gratuit. Le mandant s'engage à fournir au mandataire l'ensemble des informations nécessaires à la bonne exécution de son mandat. Il lui donne pouvoir aux fins de le représenter, notamment auprès des opérateurs prévus à l'article L. 6332-1 du code du travail.");
  d.texte("Le mandataire s'engage à exécuter personnellement son mandat, dans le meilleur intérêt du mandant, et à l'informer de toute situation le justifiant, de l'état d'exécution du mandat et de sa pleine réalisation. En cas de mauvaise exécution, il engage sa responsabilité devant le mandant. Chacune des parties peut, par voie d'avenant, mettre fin au mandat.");

  d.titre("Article 8. Clause résolutoire");
  d.texte("En cas de refus de prise en charge par l'opérateur de compétences, la présente convention est résolue de plein droit, sauf accord écrit des parties sur un autre financement.");
  d.titre("Article 9. Fin de la convention");
  d.texte("La présente convention se termine : dès la fin d'exécution du contrat d'apprentissage, à l'échéance mentionnée dans le contrat ; en cas de refus de prise en charge par un OPCO, par effet de la clause résolutoire prévue à l'article 8 ; en cas de rupture anticipée du contrat, à la date d'effet de celle-ci.");
  d.titre("Article 10. Différends éventuels");
  d.texte(`Si une contestation ou un différend ne peuvent être réglés à l'amiable, le tribunal de ${cfa.tribunal} sera seul compétent pour régler le litige.`, { apres: 12 });
  d.texte(`Fait à ${cfa.commune}, à la date de la dernière signature.`, { apres: 8 });
  const [employeur, centre] = d.signatures([{ titre: "Pour l'entreprise", detail: `${e.signataire_nom}, ${e.signataire_qualite}` }, { titre: "Pour le CFA", detail: `${cfa.representant_nom}, ${cfa.representant_qualite}` }]);
  return { octets: await d.finir(), zones: { employeur, cfa: centre } };
}

/** Certificat de réalisation d'une période, à joindre aux factures à partir de la deuxième échéance. */
export async function certificat(o: { cfa: Donnees; x: Contrat; numeroDossier: string | null; du: string; au: string; heures: string; absences: string; le: string }) {
  const { cfa, x: { employeur: e, apprenti: a, contrat: c, formation: f } } = o;
  const d = await nouveauDocument("Certificat de réalisation", `${cfa.denomination} · SIRET ${cfa.siret} · N° de déclaration d'activité ${cfa.nda}`);
  d.texte("CERTIFICAT DE RÉALISATION", { gras: true, taille: 16, apres: 14 });
  d.texte(`Je soussigné(e) ${cfa.representant_nom}, ${cfa.representant_qualite}, représentant légal du dispensateur de l'action concourant au développement des compétences ${cfa.denomination}, ${adresse(cfa)}, UAI ${cfa.uai}, atteste que :`, { apres: 10 });
  d.texte(`${a.prenom} ${a.nom}`, { gras: true, taille: 12, apres: 8 });
  d.texte(`en contrat d'apprentissage dans l'entreprise ${e.denomination} (SIRET ${e.siret}) du ${dateFr(c.debut)} au ${dateFr(c.fin)}${o.numeroDossier ? `, dossier n° ${o.numeroDossier}` : ""},`);
  d.texte(`a suivi l'action de formation par apprentissage « ${f.intitule} » (RNCP ${f.rncp?.replace(/\D/g, "")}).`, { apres: 10 });
  d.texte(`Période concernée : du ${dateFr(o.du)} au ${dateFr(o.au)}.`, { gras: true });
  d.texte(`Heures de formation réalisées au CFA sur la période : ${o.heures}.`);
  if (o.absences) d.texte(`Suspension, absence ou rupture à signaler : ${o.absences}`);
  d.espace(8);
  d.texte("Sans préjudice des délais imposés par les règles fiscales, comptables ou commerciales, je m'engage à conserver l'ensemble des pièces justificatives qui ont permis d'établir le présent certificat pendant une durée de 3 ans à compter de la fin de l'année du dernier paiement. En cas de cofinancement des fonds européens, la durée de conservation est étendue conformément aux obligations conventionnelles spécifiques.", { apres: 14 });
  d.texte(`Fait à ${cfa.commune}, le ${dateFr(o.le)}`, { apres: 10 });
  d.signatures([{ titre: "Cachet et signature du responsable", detail: `${cfa.representant_nom}, ${cfa.representant_qualite}` }]);
  return d.finir();
}

/** Facture (ou avoir si le montant est négatif), nette de TVA. */
export async function facture(o: { cfa: Donnees; numero: string; date: string; payeur: string; payeurDetail: string[]; designation: string; details: string[]; montant: number }) {
  const { cfa } = o, avoir = o.montant < 0;
  const d = await nouveauDocument(`${avoir ? "Avoir" : "Facture"} ${o.numero}`, [cfa.denomination, cfa.forme, `SIRET ${cfa.siret}`, `N° de déclaration d'activité ${cfa.nda} (ne vaut pas agrément de l'État)`].filter(Boolean).join(" · "));
  d.texte(cfa.denomination, { gras: true, taille: 14, apres: 2 });
  d.texte([adresse(cfa), `SIRET ${cfa.siret}${cfa.uai ? ` · UAI ${cfa.uai}` : ""}`, [cfa.contact_email, cfa.contact_tel].filter(Boolean).join(" · ")].join("\n"), { apres: 18 });
  d.texte(`${avoir ? "AVOIR" : "FACTURE"} n° ${o.numero}`, { gras: true, taille: 16, apres: 2 });
  d.texte(`Date : ${dateFr(o.date)}`, { apres: 14 });
  d.texte(`Client : ${o.payeur}`, { gras: true, x: 300, apres: 1 });
  if (o.payeurDetail.length) d.texte(o.payeurDetail.join("\n"), { x: 300 });
  d.espace(14);
  d.tableau(["Désignation", "Montant net de taxe"], [[[o.designation, ...o.details].join("\n"), euros(o.montant)], [avoir ? "Total de l'avoir" : "Total à payer", euros(o.montant)]], [375, 120], true);
  d.texte(cfa.mention_tva);
  if (!avoir) {
    d.texte("Paiement à 30 jours à réception, par virement. Pas d'escompte pour paiement anticipé.");
    if (cfa.iban) d.texte(`IBAN : ${cfa.iban}${cfa.bic ? ` · BIC : ${cfa.bic}` : ""}`, { gras: true });
    d.texte("En cas de retard de paiement : pénalités au taux de trois fois l'intérêt légal et indemnité forfaitaire de 40 € pour frais de recouvrement (articles L. 441-10 et D. 441-5 du code de commerce).", { taille: 8, gris: true });
  }
  return d.finir();
}

/** Fiches de demande d'une société : une page par alternant, pour relire et recopier sur l'espace de l'OPCO. */
export async function fichesDemande(o: { societe: string; le: string; fiches: { nom: string; venuPar: string; formation: string; rubriques: Rubrique[] }[] }) {
  const n = o.fiches.length, d = await nouveauDocument(`Demandes de contrat d'apprentissage ${o.societe}`, `Document interne, données personnelles · ${dateFr(o.le)}`);
  const formations = [...new Set(o.fiches.map((f) => f.formation).filter(Boolean))];
  o.fiches.forEach((f, i) => {
    if (i) d.nouvellePage();
    d.texte(n > 1 ? "DEMANDES DE CONTRAT D'APPRENTISSAGE" : "DEMANDE DE CONTRAT D'APPRENTISSAGE", { gras: true, taille: 13, apres: 0 });
    d.texte(`${n} alternant${n > 1 ? "s" : ""} · Société ${o.societe}${formations.length === 1 ? ` · ${formations[0]}` : ""}`, { taille: 8.5, gris: true, apres: 3 });
    d.texte(`Fiche ${i + 1} / ${n} : ${f.nom}${f.venuPar ? ` (candidat venu par ${f.venuPar})` : ""}`, { gras: true, taille: 10, apres: 0 });
    for (const r of f.rubriques) {
      d.espace(2);
      d.texte(r.titre, { gras: true, taille: 8.5, apres: 0 });
      for (const [l, v] of r.lignes) d.texte(`${l} : ${v || "à compléter"}`, { taille: 6.9, apres: 0, x: 60 });
    }
  });
  return d.finir();
}
