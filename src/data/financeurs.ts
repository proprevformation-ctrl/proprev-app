/**
 * Financeurs reliés au Cockpit : leurs adresses d'envoi, et ce que chacun permet aujourd'hui.
 * Vérifié le 25/12/2026. À revoir quand un financeur ouvre un nouvel accès.
 */
export type Financeur = { nom: string; domaines: string[]; espace?: string };

export const FINANCEURS: Financeur[] = [
  { nom: "AKTO", domaines: ["akto.fr"], espace: "https://monespace.akto.fr" },
  { nom: "OPCO EP", domaines: ["opcoep.fr"], espace: "https://messervicesenligne.opcoep.fr" },
  { nom: "OPCO Mobilités", domaines: ["opcomobilites.fr"] },
  { nom: "Constructys", domaines: ["constructys.fr"] },
  { nom: "AFDAS", domaines: ["afdas.com"] },
  { nom: "Atlas", domaines: ["opco-atlas.fr"] },
  { nom: "Uniformation", domaines: ["uniformation.fr"] },
  { nom: "OCAPIAT", domaines: ["ocapiat.fr"] },
  { nom: "OPCO 2i", domaines: ["opco2i.fr"] },
  { nom: "OPCO Commerce", domaines: ["lopcommerce.com"] },
  { nom: "OPCO Santé", domaines: ["opco-sante.fr"] },
  { nom: "France Travail", domaines: ["francetravail.fr", "francetravail.net"], espace: "https://entreprise.francetravail.fr" },
  { nom: "Caisse des Dépôts (CPF)", domaines: ["moncompteformation.gouv.fr", "caissedesdepots.fr"] },
  { nom: "Chorus Pro", domaines: ["chorus-pro.gouv.fr"], espace: "https://cpro.chorus-pro.gouv.fr" },
  { nom: "AGEFICE", domaines: ["agefice.fr", "communication-agefice.fr"] },
  { nom: "FIF PL", domaines: ["fifpl.fr"] },
  { nom: "FAFCEA", domaines: ["fafcea.com"] },
  // pas un financeur, mais prévient quand une clé d'accès à un OPCO ne marche plus
  { nom: "Filiz", domaines: ["filiz.io"] },
];

/** Ce que le financeur permet au-delà des mails, et ce qu'il faut obtenir. */
export const CONNEXIONS: { qui: string; direct: string; manque: string }[] = [
  {
    qui: "Les 11 OPCO, apprentissage",
    direct: "Possible : dépôt du contrat et des factures par l'API Convergence, commune aux OPCO. La décision et le paiement n'y sont pas : ils arrivent par mail ou sur le portail.",
    manque: "Pour chaque OPCO : la clé de Proprev, et des identifiants d'éditeur pour le Cockpit.",
  },
  { qui: "Les 11 OPCO, plan de développement (PDC)", direct: "Aucun accès direct public trouvé : le dépôt se fait sur le portail.", manque: "Rien. Les réponses sont lues dans les mails." },
  {
    qui: "Chorus Pro",
    direct: "Possible : dépôt et suivi des factures par l'API de l'État (PISTE), après une phase de test obligatoire.",
    manque: "Une demande d'accès au nom de Proprev. Utile s'il y a beaucoup de factures France Travail.",
  },
  { qui: "France Travail", direct: "Possible seulement pour les entrées, présences et sorties de stage. Rien trouvé pour les devis ni les réponses POEI.", manque: "Un accord de partenaire. Les réponses POEI sont lues dans les mails." },
  { qui: "CPF (EDOF)", direct: "Aucun accès public trouvé pour les organismes de formation.", manque: "Rien pour l'instant. Les mails sont lus." },
];
