/**
 * Entreprises à rechercher selon l'offre de Proprev : codes d'activité (NAF rév. 2).
 * L'INSEE passe à la NAF 2025 : si une recherche ne donne plus rien, ces codes sont à revoir en premier.
 */
export const CIBLES = [
  { code: "gotrm", nom: "GOTRM : transport de marchandises et logistique", naf: ["49.41A", "49.41B", "52.29A", "52.29B"] },
  { code: "fpa", nom: "FPA : organismes de formation", naf: ["85.59A", "85.59B"] },
  { code: "rpms", nom: "RPMS : commerces, restaurants, hôtels", naf: ["47.11B", "47.11D", "47.71Z", "55.10Z", "56.10A", "56.10C"] },
  { code: "ecsr", nom: "Moniteur auto-école (bientôt) : écoles de conduite", naf: ["85.53Z"] },
  { code: "securite", nom: "Formations obligatoires : bâtiment, entrepôts, sécurité privée", naf: ["41.20A", "41.20B", "43.21A", "52.10B", "80.10Z"] },
];
/** Tranches d'effectif de l'INSEE. */
export const TAILLES = [
  { code: "01,02,03", nom: "1 à 9 salariés" },
  { code: "11,12", nom: "10 à 49 salariés" },
  { code: "21,22,31", nom: "50 à 249 salariés" },
  { code: "32,41,42,51,52,53", nom: "250 salariés et plus" },
];
