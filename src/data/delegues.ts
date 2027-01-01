/** Règles lues le 31/12/2026 : code du travail, articles R.6352-9 à R.6352-14, et affiche 08 du CFA. À revoir après lecture de la source. */
export const SEUIL_HEURES = 500, VOTE_DES = 20, VOTE_AVANT = 40;
export const POSTES = { titulaire: "Délégué titulaire", suppleant: "Délégué suppléant" } as const;
export type Poste = keyof typeof POSTES;
export const LES_POSTES = Object.keys(POSTES) as Poste[];

export const ROLE_DELEGUE = [
  "Proposer des améliorations sur le déroulement de la formation et la vie au centre.",
  "Présenter les réclamations de la classe ou d'un élève sur la formation, l'hygiène, la sécurité et le règlement intérieur.",
];
/** Annoncées aux élèves avant le vote. Le code du travail ne dit rien d'une égalité au second tour ni du vote en ligne. */
export const REGLES_VOTE = [
  "Tous les élèves de la session peuvent être candidats et voter.",
  "On vote pour un titulaire et, en même temps, pour un suppléant. Le vote blanc est possible.",
  "1er tour : il faut plus de la moitié des voix exprimées. 2e tour, si besoin : la personne qui a le plus de voix est élue.",
  "En cas d'égalité au 2e tour, la personne la plus âgée est élue.",
  "Le vote est secret et a lieu pendant les heures de cours.",
];

export type TypeMail = "candidature" | "vote1" | "vote2" | "resultat";
type V = { prenom: string; formation: string; fin: string; vote: string; lien: string; resultat: string };
const FIN = "Bien cordialement,\nL'équipe Proprev Formation";
export const MAILS: Record<TypeMail, { nom: string; sujet: string; texte: (v: V) => string }> = {
  candidature: {
    nom: "Appel à candidatures", sujet: "Élection des délégués de votre classe : qui se présente ?",
    texte: (v) => `Bonjour ${v.prenom},\n\nVotre classe « ${v.formation} » va élire un délégué titulaire et un délégué suppléant.\n\nLe délégué parle au nom de la classe : il propose des améliorations et transmet les demandes ou les réclamations au centre. Aucune expérience n'est demandée.\n\nPour vous présenter, ouvrez votre lien personnel avant le ${v.fin}, s'il vous plaît :\n${v.lien}\n\nLe vote aura lieu pendant le cours, le ${v.vote}, sur votre téléphone, avec ce même lien. Il est secret. Même si vous ne vous présentez pas, vous pourrez voter.\n\nCe lien est à vous seul : merci de ne pas le partager.\n\n${FIN}`,
  },
  vote1: {
    nom: "Le vote est ouvert", sujet: "Votez maintenant pour vos délégués de classe",
    texte: (v) => `Bonjour ${v.prenom},\n\nLe vote pour élire les délégués de votre classe est ouvert. Il se ferme pendant le cours : merci de voter maintenant.\n\nVotre lien personnel :\n${v.lien}\n\nVotre vote est secret : personne ne peut voir votre choix. Ce lien est à vous seul : merci de ne pas le partager.\n\n${FIN}`,
  },
  vote2: {
    nom: "Le second tour est ouvert", sujet: "Second tour : votez pour vos délégués de classe",
    texte: (v) => `Bonjour ${v.prenom},\n\nPersonne n'a eu plus de la moitié des voix pour au moins un des postes. Un second tour est ouvert : la personne qui aura le plus de voix sera élue.\n\nMerci de voter maintenant avec votre lien personnel :\n${v.lien}\n\nVotre vote est secret.\n\n${FIN}`,
  },
  resultat: {
    nom: "Résultat", sujet: "Résultat de l'élection des délégués de votre classe",
    texte: (v) => `Bonjour ${v.prenom},\n\n${v.resultat}\n\nVous retrouvez ce résultat dans votre espace personnel :\n${v.lien}\n\nMerci à toutes et à tous pour votre participation.\n\n${FIN}`,
  },
};
