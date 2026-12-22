/**
 * Ce que les agents ont le droit de dire.
 * Règle : un fait n'entre ici que s'il vient d'un programme Proprev ou d'un texte officiel.
 * Les agents n'ajoutent jamais de date, de prix, de taux ou de promesse qui n'est pas dans cette liste.
 */
export type Reseau = "linkedin" | "facebook";
export type Cible = "candidats" | "entreprises_alternance" | "entreprises_obligatoire" | "formateurs";

export const RESEAUX: Record<Reseau, string> = { linkedin: "LinkedIn", facebook: "Facebook" };

export type Sujet = { code: string; nom: string; court: string; famille: "titre" | "obligatoire"; faits: string[]; profilFormateur: string; titre?: Titre; /** à vérifier par la personne qui valide */ avertissement?: string; /** pas encore ouvert : seul l'agent Formateurs peut en parler */ bientot?: boolean };

/** Ce qu'il faut pour parler d'un titre professionnel aux candidats et aux entreprises. */
export type Titre = { accroche: string; besoin: string; metiers: string; competences: string[]; acces?: string; rythme?: string; motsDiese: string };

export const SUJETS: Sujet[] = [
  {
    code: "gotrm", famille: "titre", court: "transport routier de marchandises",
    nom: "Titre professionnel Gestionnaire des opérations de transport routier de marchandises (GOTRM)",
    faits: [
      "Titre professionnel de niveau 5 (équivalent bac +2), RNCP 40990, délivré par le ministère chargé de l'Emploi",
      "En alternance, en contrat d'apprentissage ou de professionnalisation",
      "2 jours par semaine en centre, à Palaiseau (91), le reste du temps en entreprise",
    ],
    titre: {
      accroche: "Un camion en retard, un client qui attend, un conducteur à rappeler : l'exploitant transport trouve la solution.",
      besoin: "un exploitant ou un affréteur",
      metiers: "exploitant transport, affréteur, gestionnaire de parc, responsable de quai",
      competences: ["étudier et tarifer une demande de transport", "planifier les véhicules et les conducteurs", "suivre les sous-traitants", "surveiller la qualité et la rentabilité"],
      acces: "un niveau bac ou une expérience dans le transport, la logistique ou l'exploitation",
      rythme: "2 jours par semaine en centre, à Palaiseau (91)",
      motsDiese: "#transport #logistique",
    },
    profilFormateur: "une expérience réelle en exploitation transport, affrètement ou logistique",
  },
  {
    code: "fpa", famille: "titre", court: "formation d'adultes",
    nom: "Titre professionnel Formateur professionnel d'adultes (FPA)",
    faits: [
      "Titre professionnel de niveau 5 (équivalent bac +2), RNCP 37275, délivré par le ministère chargé de l'Emploi",
      "En alternance, en contrat d'apprentissage ou de professionnalisation",
      "2 jours par semaine en centre, à Palaiseau (91), le reste du temps en entreprise",
    ],
    titre: {
      accroche: "Expliquer, montrer, faire essayer, recommencer : former des adultes est un vrai métier.",
      besoin: "un formateur interne",
      metiers: "formateur d'adultes, formateur technique, animateur de formation, chargé de formation",
      competences: ["concevoir et préparer une formation", "animer un groupe, en salle ou à distance", "évaluer les acquis", "accompagner les apprenants"],
      acces: "une expérience dans le métier que vous voulez enseigner",
      rythme: "2 jours par semaine en centre, à Palaiseau (91)",
      motsDiese: "#formateur #pedagogie",
    },
    profilFormateur: "une pratique confirmée de la formation d'adultes",
  },
  {
    code: "rpms", famille: "titre", court: "gestion de petite ou moyenne structure",
    nom: "Titre professionnel Responsable de petite ou moyenne structure (RPMS)",
    faits: [
      "Titre professionnel de niveau 5 (équivalent bac +2), RNCP 38575, délivré par le ministère chargé de l'Emploi",
      "En alternance, en contrat d'apprentissage ou de professionnalisation",
    ],
    titre: {
      accroche: "Une équipe à animer, un budget à tenir, des clients à satisfaire : le responsable d'une petite structure fait tout avancer.",
      besoin: "un responsable d'agence, d'unité ou de site",
      metiers: "responsable d'agence, d'unité, de site ou d'établissement",
      competences: ["diriger une structure et son équipe", "développer l'activité", "établir et présenter un rapport d'activité"],
      motsDiese: "#management #gestion",
    },
    avertissement: "RPMS n'est pas sur votre site internet. Avant de valider, vérifiez quel centre porte ce titre et que son agrément d'examen est bien obtenu.",
    profilFormateur: "une expérience de direction ou de gestion d'une petite structure",
  },
  {
    code: "ecsr", famille: "titre", court: "enseignement de la conduite", bientot: true,
    nom: "Titre professionnel Enseignant de la conduite et de la sécurité routière (moniteur auto-école)",
    faits: ["Projet d'ouverture : la formation n'est pas encore proposée, nous constituons l'équipe de formateurs"],
    avertissement: "Ce titre n'est pas encore ouvert : vérifiez que le post parle bien d'un projet.",
    profilFormateur: "une expérience confirmée dans l'enseignement de la conduite ou la formation de moniteurs",
  },
  {
    code: "sst", famille: "obligatoire", court: "sauveteur secouriste du travail (SST)",
    nom: "Sauveteur secouriste du travail (SST)",
    faits: [
      "Le Code du travail (article R4224-15) impose un salarié formé aux premiers secours dans chaque atelier où sont accomplis des travaux dangereux, et sur chaque chantier d'au moins 20 travailleurs pendant plus de 15 jours",
      "Le certificat SST est valable 24 mois, puis il faut le maintenir à jour",
    ],
    profilFormateur: "un certificat de formateur SST à jour",
  },
  {
    code: "elec", famille: "obligatoire", court: "habilitation électrique",
    nom: "Préparation à l'habilitation électrique",
    faits: [
      "Un travailleur qui intervient sur une installation électrique ou dans son voisinage doit être habilité par son employeur (Code du travail, articles R4544-9 et R4544-10)",
      "La norme NF C 18-510 recommande un recyclage tous les 3 ans",
    ],
    profilFormateur: "une vraie pratique de l'électricité et de la norme NF C 18-510",
  },
  {
    code: "gestes", famille: "obligatoire", court: "gestes et postures",
    nom: "Gestes et postures, prévention des TMS",
    faits: [
      "L'employeur doit former les travailleurs dont l'activité comporte des manutentions manuelles, avec une formation essentiellement pratique (Code du travail, article R4541-8)",
    ],
    profilFormateur: "une expérience en prévention, en ergonomie ou en santé au travail",
  },
  {
    code: "incendie", famille: "obligatoire", court: "sécurité incendie",
    nom: "Sécurité incendie et évacuation",
    faits: [
      "Quand une consigne de sécurité incendie est exigée, elle prévoit des exercices et essais au moins tous les 6 mois (Code du travail, article R4227-39)",
    ],
    profilFormateur: "une expérience en sécurité incendie (SSIAP, sapeur-pompier, prévention)",
  },
  {
    code: "epi", famille: "obligatoire", court: "port des équipements de protection (EPI)",
    nom: "Équipements de protection individuelle (EPI)",
    faits: [
      "L'employeur informe les travailleurs qui portent des EPI des risques couverts, des conditions d'utilisation et des consignes (Code du travail, article R4323-104)",
    ],
    profilFormateur: "une expérience terrain de la prévention et du port des EPI",
  },
];

export const sujetPar = (code: string) => SUJETS.find((s) => s.code === code);

export type Agent = { cible: Cible; nom: string; mission: string; familles: Sujet["famille"][]; formulaire: "alternant" | "entreprise" | "formateur"; jour: number; heure: string; angles: string[] };

/** jour : 1 = lundi … 7 = dimanche ; heure de Paris. */
export const AGENTS: Agent[] = [
  { cible: "candidats", nom: "Agent Candidats", mission: "Trouver des candidats à l'alternance pour nos titres professionnels", familles: ["titre"], formulaire: "alternant", jour: 2, heure: "12:15",
    angles: ["Le métier au quotidien", "Pour qui, avec quel niveau", "Comment se passe l'alternance"] },
  { cible: "entreprises_alternance", nom: "Agent Entreprises d'accueil", mission: "Trouver des entreprises qui accueillent un alternant", familles: ["titre"], formulaire: "entreprise", jour: 3, heure: "08:30",
    angles: ["Former sa future recrue", "Ce que l'alternant sait faire", "Le rythme et l'accompagnement"] },
  { cible: "entreprises_obligatoire", nom: "Agent Formations obligatoires", mission: "Faire connaître les formations réglementaires aux employeurs", familles: ["obligatoire"], formulaire: "entreprise", jour: 4, heure: "08:30",
    angles: ["Ce que dit la loi", "La question à se poser", "Le réflexe prévention"] },
  { cible: "formateurs", nom: "Agent Formateurs", mission: "Constituer un vivier de formateurs, d'abord pour les titres professionnels", familles: ["titre", "obligatoire"], formulaire: "formateur", jour: 5, heure: "12:15",
    angles: ["Transmettre son métier", "Le profil recherché", "Rejoindre notre vivier"] },
];

export const agentPar = (cible: string) => AGENTS.find((a) => a.cible === cible);
export const sujetsDe = (a: Agent) => SUJETS.filter((s) => a.familles.includes(s.famille) && (!s.bientot || a.cible === "formateurs"));
/** Sujets proposés dans un formulaire public. */
export const sujetsDuProfil = (p: Profil) => SUJETS.filter((s) => (PROFILS[p].famille as readonly string[]).includes(s.famille) && (!s.bientot || p === "formateur"));

export const PROFILS = {
  alternant: { type: "candidat", titre: "Trouver votre alternance", intro: "Laissez vos coordonnées : nous vous rappelons pour parler de votre projet et vous aider à trouver une entreprise.", famille: ["titre"] },
  entreprise: { type: "entreprise", titre: "Former vos équipes ou accueillir un alternant", intro: "Dites-nous votre besoin : nous vous rappelons avec une proposition adaptée et les pistes de financement.", famille: ["titre", "obligatoire"] },
  formateur: { type: "formateur", titre: "Rejoindre nos formateurs", intro: "Indépendant ou salarié, présentez votre expérience : nous vous contactons quand une session correspond à votre profil.", famille: ["titre", "obligatoire"] },
} as const;
export type Profil = keyof typeof PROFILS;
