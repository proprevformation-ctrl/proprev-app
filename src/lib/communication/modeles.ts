import type { Agent, Reseau, Sujet } from "@/data/communication";

const majuscule = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Posts écrits d'avance, utilisés quand l'IA n'est pas branchée ou ne répond pas. */
export function posteModele(a: Agent, s: Sujet, angle: number, reseau: Reseau, lien: string) {
  const n = angle % a.angles.length;
  let corps: string;
  let mots: string;
  const t = s.titre;
  const liste = (l: string[]) => l.map((x) => "• " + x).join("\n");
  const nomTitre = s.nom.replace("Titre", "titre");
  if (a.cible === "candidats" && t) {
    mots = `#alternance ${t.motsDiese}`;
    corps = [
      `${t.accroche}\n\nCe métier s'apprend en alternance.\n\nNotre formation :\n${liste(s.faits)}`,
      `${t.acces ? `Vous avez ${t.acces} ?\n\nVous pouvez préparer` : "Envie d'évoluer ? Vous pouvez préparer"} un titre professionnel de niveau 5, équivalent bac +2, en alternance.\n\nLes métiers visés : ${t.metiers}.${t.rythme ? `\n\nVous venez ${t.rythme}. Le reste du temps, vous êtes en entreprise.` : ""}`,
      `Apprendre un métier en étant salarié, c'est le principe de l'alternance.\n\nVous signez un contrat d'apprentissage ou de professionnalisation. Vous vous formez avec nous et vous pratiquez en entreprise.\n\nVous apprenez à :\n${liste(t.competences)}\n\nAu bout du parcours, vous passez le ${nomTitre}.`,
    ][n] + `\n\nLaissez-nous vos coordonnées, nous vous rappelons :\n${lien}`;
  } else if (a.cible === "entreprises_alternance" && t) {
    mots = `#recrutement #alternance ${t.motsDiese.split(" ")[0]}`;
    corps = [
      `Vous cherchez ${t.besoin}, et les candidatures ne correspondent pas ?\n\nVous pouvez aussi former cette personne chez vous, à vos méthodes, en alternance.${t.rythme ? `\n\nL'alternant vient ${t.rythme}, et passe le reste du temps dans votre équipe.` : ""}`,
      `Que peut faire un alternant dans votre entreprise ?\n\nEn préparant le ${nomTitre}, il apprend à :\n${liste(t.competences)}\n\nC'est un titre de niveau 5, équivalent bac +2.`,
      `Accueillir un alternant, concrètement ?\n\n${liste(["Un contrat d'apprentissage ou de professionnalisation", ...(t.rythme ? [t.rythme.charAt(0).toUpperCase() + t.rythme.slice(1)] : []), "Le reste du temps dans votre entreprise", "Un interlocuteur chez nous pour le suivi et le dossier auprès de votre OPCO"])}\n\nMétiers concernés : ${t.metiers}.`,
    ][n] + `\n\nParlez-nous de votre besoin :\n${lien}`;
  } else if (a.cible === "entreprises_obligatoire") {
    mots = "#prevention #securiteautravail #formation";
    corps = [
      `${majuscule(s.court)} : que demande la loi à l'employeur ?\n\n${s.faits.map((f) => "• " + f).join("\n")}`,
      `Une question simple pour les employeurs : si un contrôle avait lieu demain, vos formations en « ${s.court} » seraient-elles à jour ?\n\nÀ retenir :\n${s.faits.map((f) => "• " + f).join("\n")}`,
      `La prévention se joue avant l'accident, pas après.\n\nThème de la semaine : ${s.court}.\n\n${s.faits.map((f) => "• " + f).join("\n")}\n\nUn point chaque année avec vos équipes évite les oublis.`,
    ][n] + `\n\nNous organisons cette formation pour les entreprises. Dites-nous votre besoin :\n${lien}`;
  } else {
    mots = "#formateur #formation #transmission";
    const theme = s.bientot ? `un projet en préparation : le ${nomTitre}` : s.famille === "titre" ? `le ${nomTitre}` : `le thème « ${s.court} »`;
    corps = [
      `Vous connaissez votre métier par cœur. Et si vous l'appreniez à d'autres ?\n\nNous cherchons des formateurs pour ${theme}.\n\nCe qui compte pour nous : ${s.profilFormateur}, et l'envie de transmettre.`,
      `Nous recherchons des formateurs pour ${theme}.\n\nLe profil :\n• ${s.profilFormateur}\n• de l'aisance devant un groupe\n• des exemples concrets à partager\n\nIndépendant ou salarié, les deux sont possibles.`,
      `Nous constituons notre vivier de formateurs.\n\nThème recherché en ce moment : ${s.court}.\n\nVous présentez votre expérience en quelques lignes. Nous vous contactons quand une session correspond à votre profil.`,
    ][n] + `\n\nPrésentez-vous ici :\n${lien}`;
  }
  // Facebook : même message, sans mots-dièse
  return reseau === "linkedin" ? `${corps}\n\n${mots}` : corps;
}
