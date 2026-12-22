/**
 * Fiches de poste de l'équipe IA. Une fiche dit ce que l'agent fait, et ce qui reste à une personne.
 * Les règles de chaque agent actif sont dans src/lib/agents/regles.ts.
 */
export type Agent = {
  code: string;
  nom: string;
  mission: string;
  fait: string[];
  humain: string;
  /** quotidien : passe chaque matin ; demande : quand on le sollicite ; module : travaille dans son propre écran (lien) ; a_venir : en construction. */
  rythme: "quotidien" | "demande" | "module" | "a_venir";
  lien?: { href: string; label: string };
};

export const AGENTS: Agent[] = [
  {
    code: "financement", nom: "Agent PDC et Alternance", rythme: "quotidien",
    mission: "Des demandes de financement complètes, déposées à temps.",
    fait: ["Demande au client les informations qui manquent", "Prépare la fiche de dépôt à recopier sur l'espace OPCO", "Surveille les dates limites et les réponses des financeurs"],
    humain: "Déposer sur l'espace OPCO et parler au conseiller.",
  },
  {
    code: "opco", nom: "Agent Comptes OPCO", rythme: "quotidien",
    mission: "Le compte OPCO est ouvert avant que le dossier en ait besoin.",
    fait: ["Écrit au client comment ouvrir son compte", "Suit les accès de Proprev chez les 11 OPCO", "Signale les entreprises sans OPCO connu"],
    humain: "Aider le client au téléphone et créer les accès de Proprev.",
  },
  {
    code: "prospection", nom: "Agent Recherche d'entreprises", rythme: "demande",
    mission: "Des entreprises à appeler pour chaque titre professionnel.",
    fait: ["Cherche dans l'annuaire officiel par métier, département et taille", "Crée la fiche, l'affaire et la date d'appel", "Prépare une fiche avec sources avant l'appel, quand Claude est relié"],
    humain: "Choisir les entreprises et les appeler.",
  },
  {
    code: "administratif", nom: "Agent Administratif", rythme: "quotidien",
    mission: "Des dossiers apprenants complets sans courir après les pièces.",
    fait: ["Écrit la relance de pièces de chaque apprenant", "Relance les signatures en attente depuis 3 jours"],
    humain: "Vérifier les pièces reçues et accompagner les personnes en difficulté.",
  },
  {
    code: "commercial", nom: "Agent Commercial", rythme: "quotidien",
    mission: "Aucune affaire qui dort.",
    fait: ["Repère les affaires sans suite", "Écrit la relance, ou prépare l'appel si le contact n'a pas donné son accord"],
    humain: "Appeler, négocier, rencontrer le client et décider du prix.",
  },
  {
    code: "facturation", nom: "Agent Facturation", rythme: "quotidien",
    mission: "Facturer dès la fin de la formation et être payé.",
    fait: ["Repère les formations finies sans facture", "Signale les factures impayées après 30 jours"],
    humain: "Émettre la facture et traiter les litiges.",
  },
  {
    code: "qualite", nom: "Agent Qualiopi", rythme: "quotidien",
    mission: "Les preuves Qualiopi réunies au fil de l'eau, pas la veille de l'audit.",
    fait: ["Repère les formations finies sans document signé ou sans apprenant", "Rappelle l'évaluation à froid deux mois après la fin"],
    humain: "Juger la qualité de la formation et décider des améliorations.",
  },
  {
    code: "redacteur", nom: "Agent Rédacteur", rythme: "demande",
    mission: "Un premier jet sur mesure pour chaque mail.",
    fait: ["Écrit un mail à partir d'une consigne en une phrase", "Tient compte du dossier ou de l'entreprise choisis"],
    humain: "Relire, corriger et valider.",
  },
  {
    code: "veille", nom: "Agent Veille", rythme: "module", lien: { href: "/veille", label: "Voir la veille" },
    mission: "Les changements de règles repérés chaque semaine.",
    fait: ["Vérifie les sites officiels chaque lundi", "Propose la mise à jour des fiches"],
    humain: "Valider les changements.",
  },
  {
    code: "saisie", nom: "Agent Saisie", rythme: "a_venir",
    mission: "Le Cockpit rempli depuis les mails et le Drive.",
    fait: ["Retrouve entreprises, apprenants et dossiers dans vos documents"],
    humain: "Valider la liste avant l'enregistrement.",
  },
  {
    code: "linkedin", nom: "Agents LinkedIn et Facebook", rythme: "module", lien: { href: "/communication", label: "Voir les posts" },
    mission: "Trouver des candidats en alternance et des entreprises d'accueil.",
    fait: ["Rédigent les posts de la semaine", "Contrôlent chaque post avant validation"],
    humain: "Valider les publications et mener les échanges.",
  },
];

export const agent = (code: string) => AGENTS.find((a) => a.code === code);
export const AGENTS_QUOTIDIENS = AGENTS.filter((a) => a.rythme === "quotidien").map((a) => a.code);

/** Temps moyen gagné par proposition validée, en minutes. Estimation à ajuster avec l'équipe. */
export const MINUTES_GAGNEES = { mail: 8, tache: 3, note: 10 } as const;
/** Au-delà, les agents écrivent avec les modèles gratuits jusqu'au mois suivant. */
export const PLAFOND_MENSUEL_USD = 20;
