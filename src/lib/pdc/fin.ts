import "server-only";
import type { PDFImage } from "pdf-lib";
import type { Donnees } from "@/data/alternance";
import { client, COORDONNEES, RESULTATS } from "@/data/pdc";
import { dateFr } from "../format";
import type { Zone } from "../pdfTexte";
import { lignes, nb, periode } from "./convention";
import type { Fin } from "./demande";
import { BLEU, LARGEUR_UTILE, MARGE, nouveauPapier, ROUGE, VERT_VIF } from "./papier";
import { adresseSociete, civilite, dureeMinutes, heureFr, horaires, lieu, nomModele, type Demi, type Salarie } from "./regles";

export type Stagiaire = Salarie & { fin: Fin };
/** Séance à émarger ; `signatures` : images des signatures faites dans le Cockpit, par personne ; `nonConfirmes` : signatures sans présence confirmée par le formateur. */
export type SeanceFeuille = Demi & { formateur?: string; signatures?: Map<string, Uint8Array | "papier">; nonConfirmes?: Set<string>; close?: boolean };

/** Feuille d'émargement du modèle : une page par jour, matin et après-midi. Vide pour signer sur papier, ou avec les signatures du Cockpit. */
export async function feuillePdc(d: Donnees, salaries: (Salarie & { apprenant_id: string })[], o: Donnees, seances: SeanceFeuille[]) {
  const pdf = await nouveauPapier(`Émargement ${d.denomination}`, o), { texte } = pdf;
  const dates = [...new Set(seances.map((s) => s.date))].sort(), PAR_PAGE = 6;
  let premiere = true;
  for (const [i, date] of dates.entries()) {
    const jour = seances.filter((s) => s.date === date), matin = jour.filter((s) => s.debut < "13:00"), aprem = jour.filter((s) => s.debut >= "13:00");
    const total = nb(jour.reduce((t, s) => t + dureeMinutes(s), 0) / 60), quand = (l: SeanceFeuille[]) => l.map((s) => `de ${heureFr(s.debut)} à ${heureFr(s.fin)}`).join(", ") || "—";
    // une fois la journée clôturée, le total ne compte que les demi-journées signées et confirmées par le formateur
    const suivies = (a: string) => nb(jour.filter((q) => !q.close || (q.signatures?.has(`a:${a}`) && !q.nonConfirmes?.has(`a:${a}`))).reduce((t, q) => t + dureeMinutes(q), 0) / 60);
    const cellule = async (l: SeanceFeuille[], cle: string) => {
      const images: PDFImage[] = [], mots: string[] = [];
      for (const s of l) {
        const x = s.signatures?.get(cle);
        if (x instanceof Uint8Array) images.push(await pdf.doc.embedPng(x)); else if (x) mots.push("Voir feuille papier"); else if (s.close) mots.push("Absent");
      }
      return { images, t: l.length ? [...new Set(mots)].join("\n") : "—" };
    };
    for (let k = 0; k < salaries.length; k += PAR_PAGE) {
      if (!premiere) pdf.nouvellePage();
      premiere = false;
      pdf.grandTitre("FEUILLE D'ÉMARGEMENT", "");
      texte(["Nom de l'organisme de formation : ", [o.denomination]]);
      texte(["Intitulé de la formation : ", [d.intitule]]);
      texte(["Date : JOUR ", [String(i + 1)], " / ", [String(dates.length)], " — ", [dateFr(date)], " — soit ", [total], " heures"]);
      texte(["Lieu de la formation : ", [lieu(d)]], { apres: 16 });
      // signé par le stagiaire, mais le formateur n'a pas confirmé qu'il était là : dit à côté du nom, pour ne pas couvrir la signature
      const sansConfirmation = (a: string) => { const l = [matin, aprem].flatMap((m, j) => (m.some((q) => q.nonConfirmes?.has(`a:${a}`)) ? [j ? "après-midi" : "matin"] : [])); return l.length ? `\nPrésence non confirmée : ${l.join(", ")}` : ""; };
      const rangs = [];
      for (const s of salaries.slice(k, k + PAR_PAGE)) rangs.push([
        { t: nomModele(s.donnees) + sansConfirmation(s.apprenant_id), gras: true }, { t: client(d) === "particulier" ? "Particulier" : `${d.denomination}\n${d.siret.replace(/\s/g, "")}`, gras: true },
        await cellule(matin, `a:${s.apprenant_id}`), await cellule(aprem, `a:${s.apprenant_id}`), { t: `${suivies(s.apprenant_id)} h`, gras: true },
      ]);
      pdf.tableau(["Prénom et nom du stagiaire", "Entreprise", `Signature matin\n${quand(matin)}`, `Signature après-midi\n${quand(aprem)}`, "Total\nheures"], rangs, [203, 143, 162, 162, 83], 50);
      pdf.tableau(["Prénom et nom du formateur", "Signature matin", "Signature après-midi"], [[{ t: [...new Set(jour.map((s) => s.formateur).filter(Boolean))].join("\n"), gras: true }, await cellule(matin, "formateur"), await cellule(aprem, "formateur")]], [255, 249, 249], 50);
      texte("Signature et cachet de l'organisme de formation", { droite: true });
    }
  }
  return pdf.doc.save();
}

/** Certificats de réalisation : une page par stagiaire. */
export async function certificatsPdc(d: Donnees, stagiaires: Stagiaire[], o: Donnees) {
  const pdf = await nouveauPapier(`Certificats de réalisation ${d.denomination}`, o), { texte } = pdf, zones: Zone[] = [];
  stagiaires.forEach((s, i) => {
    if (i) pdf.nouvellePage();
    pdf.grandTitre("CERTIFICAT DE RÉALISATION", "(Article L.6353-1 du code du travail — Arrêté du 21 décembre 2018)", VERT_VIF);
    pdf.espace(20);
    texte(`Je soussigné, Monsieur ${o.representant_nom},`, { apres: 9 });
    texte(["Représentant légal du dispensateur de formation ", [o.denomination]], { apres: 9 });
    texte("Atteste que :", { apres: 9 });
    texte([[`${civilite(s.donnees)} ${nomModele(s.donnees)}`], ","], { apres: 9 });
    if (client(d) === "particulier") texte([`Inscrit${s.donnees.sexe === "F" ? "e" : ""} à titre individuel, `, [adresseSociete(d)], ","], { apres: 9 });
    else texte([`${s.donnees.sexe === "F" ? "Salariée" : "Salarié"} de l'entreprise `, [d.denomination], " — ", [adresseSociete(d)], " — Siret : ", [d.siret.replace(/\s/g, "")], ","], { apres: 9 });
    texte("A suivi la formation :", { apres: 12 });
    texte([[d.intitule]], { taille: 11, centre: true, apres: 12 });
    texte(["Qui s'est déroulée ", ...periode(d), ", pour une durée totale de ", [nb(s.fin.heures)], " heures."], { apres: 4 });
    texte("(Nombre d'heures réalisées ou, s'agissant d'une formation par apprentissage, nombre de mois réalisés)", { taille: 8, italique: true, apres: 8 });
    texte("Sans préjudice des délais imposés par les règles fiscales, comptables ou commerciales, je m'engage à conserver l'ensemble des pièces justificatives qui ont permis d'établir le présent certificat pendant une durée de 3 ans à compter de la fin de l'année du dernier paiement. En cas de cofinancement des fonds européens, la durée de conservation est étendue conformément aux obligations conventionnelles spécifiques.", { taille: 8, italique: true, apres: 26 });
    texte(["Fait à : ", [COORDONNEES.ville]], { apres: 2 });
    texte(["Le : ", [dateFr(s.fin.le)]], { apres: 8 });
    texte("Cachet et signature", { droite: true, apres: 1 });
    texte("du responsable du dispensateur de formation", { droite: true, apres: 1 });
    texte(`${o.representant_nom}, ${o.representant_qualite}`, { droite: true });
    zones.push(pdf.zone(MARGE + LARGEUR_UTILE - 190, 190, 80));
  });
  return { octets: await pdf.doc.save(), zones };
}

/** Attestations de formation : une page par stagiaire, avec les objectifs et le résultat de l'évaluation. */
export async function attestationsPdc(d: Donnees, stagiaires: Stagiaire[], o: Donnees) {
  const pdf = await nouveauPapier(`Attestations de formation ${d.denomination}`, o), { texte } = pdf, zones: Zone[] = [];
  stagiaires.forEach((s, i) => {
    if (i) pdf.nouvellePage();
    pdf.grandTitre("ATTESTATION DE FORMATION", "");
    texte(["Fait à ", [COORDONNEES.ville], ", le ", [dateFr(s.fin.le)]], { centre: true, apres: 18 });
    texte(["Je soussigné, ", [`${o.representant_nom}, ${o.representant_qualite}`], " de la société ", [o.denomination], ", certifie que :"], { apres: 8 });
    pdf.cadre([`${civilite(s.donnees)} ${nomModele(s.donnees)}`, ...(client(d) === "particulier" ? [] : [d.denomination])], ROUGE);
    texte("A suivi la formation :", { apres: 8 });
    pdf.cadre([d.intitule], BLEU);
    texte("Qui s'est déroulée :", { apres: 2 });
    pdf.puces([`Dates : ${periode(d).flat().join("")}`, `Horaires : ${horaires(d)}`, `Durée suivie : ${nb(s.fin.heures)} heures`, `Lieu : ${lieu(d)}`]);
    texte("Nature de l'action : action de formation (article L.6313-1 du code du travail)");
    texte("Objectifs de la formation :", { apres: 2 });
    pdf.puces(lignes(d.objectifs));
    texte(["Résultat de l'évaluation des acquis : ", [RESULTATS[s.fin.resultat]]]);
    pdf.reserver(125);
    texte("Pour servir et faire valoir ce que de droit.");
    texte([[`M. ${o.representant_nom}, ${o.representant_qualite}`]], { apres: 2 });
    texte("Cachet et signature");
    zones.push(pdf.zone(MARGE, 190, 75));
  });
  return { octets: await pdf.doc.save(), zones };
}
