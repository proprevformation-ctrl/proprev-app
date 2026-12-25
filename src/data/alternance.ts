/**
 * Champs du contrat d'apprentissage (Cerfa 10103*14, notice 51649#09) et de la convention de formation.
 * Une seule liste sert aux questionnaires en ligne, à l'écran de l'équipe et aux contrôles.
 */
export type Donnees = Record<string, string>;
export type Contrat = { employeur: Donnees; apprenti: Donnees; contrat: Donnees; formation: Donnees };
export type Partie = keyof Contrat;
export type Champ = {
  k: string; l: string; type?: "date" | "email" | "nombre" | "ouinon" | "long" | "heure"; options?: Record<string, string>;
  /** true : toujours demandé ; fonction : demandé selon les autres réponses */
  requis?: true | ((d: Donnees) => boolean);
  aide?: string; max?: number;
};
export type Bloc = { titre: string; aide?: string; champs: Champ[] };

export const NOTICE = "https://www.opcoep.fr/ressources/centre-ressources/modele/not-cerfa-contrat-apprentissage.pdf";

const DIPLOMES = {
  "80": "Doctorat", "73": "Master", "75": "Diplôme d'ingénieur", "76": "Diplôme d'école de commerce", "79": "Autre diplôme ou titre, bac +5 ou plus",
  "62": "Licence professionnelle", "63": "Licence générale", "64": "BUT", "69": "Autre diplôme ou titre, bac +3 ou +4",
  "54": "BTS", "55": "DUT", "58": "Autre diplôme ou titre, bac +2",
  "41": "Baccalauréat professionnel", "42": "Baccalauréat général", "43": "Baccalauréat technologique", "44": "Diplôme de spécialisation professionnelle", "49": "Autre diplôme ou titre de niveau bac",
  "33": "CAP", "34": "BEP", "35": "Certificat de spécialisation (ex-mention complémentaire)", "38": "Autre diplôme ou titre de niveau CAP ou BEP",
  "25": "Diplôme national du brevet", "26": "Certificat de formation générale", "13": "Aucun diplôme ni titre professionnel",
};
const CLASSES = {
  "01": "Dernière année du cycle suivie, diplôme obtenu",
  "11": "1re année suivie et validée", "12": "1re année suivie, non validée", "21": "2e année suivie et validée", "22": "2e année suivie, non validée",
  "31": "3e année suivie et validée", "32": "3e année suivie, non validée", "40": "Collège terminé", "41": "Études arrêtées en 3e", "42": "Études arrêtées en 4e",
};
const adresse = (p = "", requis: Champ["requis"] = true): Champ[] => [
  { k: `${p}numero`, l: "N° de la voie", max: 6 },
  { k: `${p}voie`, l: "Voie (rue, avenue…)", requis },
  { k: `${p}complement`, l: "Complément d'adresse" },
  { k: `${p}cp`, l: "Code postal", requis, max: 5 },
  { k: `${p}commune`, l: "Commune", requis },
];
const LIEU: Champ[] = [
  { k: "lieu_nom", l: "Nom du lieu" },
  { k: "lieu_uai", l: "UAI du lieu", max: 8 },
  { k: "lieu_siret", l: "SIRET du lieu", max: 18, aide: "À laisser vide si ce lieu n'a pas son propre SIRET." },
  ...adresse("lieu_", (d) => !!d.lieu_nom),
];
const maitre2 = (d: Donnees) => !!d.ma2_nom;
const maitre = (n: 1 | 2, requis: Champ["requis"]): Champ[] => [
  { k: `ma${n}_nom`, l: "Nom de naissance", requis: n === 1 ? true : undefined },
  { k: `ma${n}_prenom`, l: "Prénom", requis },
  { k: `ma${n}_naissance`, l: "Date de naissance", type: "date", requis },
  { k: `ma${n}_courriel`, l: "E-mail", type: "email", requis },
  { k: `ma${n}_emploi`, l: "Emploi occupé", requis },
  { k: `ma${n}_diplome`, l: "Diplôme le plus élevé (intitulé)" },
  { k: `ma${n}_niveau`, l: "Niveau de ce diplôme", options: { "0": "Aucun", "3": "CAP, BEP", "4": "Baccalauréat", "5": "Bac +2 (BTS, DUT)", "6": "Bac +3 ou +4", "7": "Bac +5", "8": "Doctorat" } },
];
const publicSeul = (d: Donnees) => d.secteur === "public";
const mineur = (d: Donnees) => d.mineur === "oui";

export const BLOCS: Record<Partie, Bloc[]> = {
  employeur: [
    { titre: "L'entreprise", aide: "Indiquez l'établissement où l'apprenti travaillera, pas le siège s'il est ailleurs.", champs: [
      { k: "secteur", l: "Secteur", options: { prive: "Employeur privé", public: "Employeur public" }, requis: true },
      { k: "denomination", l: "Nom de l'entreprise", requis: true },
      { k: "siret", l: "SIRET de l'établissement (14 chiffres)", requis: true, max: 18 },
      { k: "type_employeur", l: "Type d'employeur", requis: true, options: {
        "11": "Artisan (répertoire des métiers)", "12": "Entreprise au registre du commerce", "13": "Salariés à la mutualité sociale agricole", "14": "Profession libérale", "15": "Association", "16": "Autre employeur privé",
        "21": "Service de l'État", "22": "Commune", "23": "Département", "24": "Région", "25": "Établissement public hospitalier", "26": "Établissement public local d'enseignement", "27": "Établissement public administratif de l'État", "28": "Établissement public administratif local", "29": "Autre employeur public", "30": "Établissement public industriel et commercial" } },
      { k: "specifique", l: "Cas particulier", requis: true, options: { "0": "Aucun de ces cas", "1": "Entreprise de travail temporaire", "2": "Groupement d'employeurs", "3": "Employeur saisonnier", "4": "L'employeur est un parent de l'apprenti" } },
      { k: "naf", l: "Code APE / NAF (ex. 5610A)", requis: true, max: 6 },
      { k: "effectif", l: "Nombre total de salariés", type: "nombre", requis: true },
      { k: "idcc", l: "Code IDCC de la convention collective", requis: true, max: 4, aide: "4 chiffres. 9999 s'il n'y a pas de convention collective." },
      { k: "assurance_chomage", l: "Adhésion au régime d'assurance chômage pour l'apprenti", type: "ouinon", requis: publicSeul, aide: "Employeurs publics seulement." },
      ...adresse(),
      { k: "telephone", l: "Téléphone", requis: true },
      { k: "courriel", l: "E-mail", type: "email", requis: true },
    ] },
    { titre: "La personne qui signe pour l'entreprise", champs: [
      { k: "signataire_nom", l: "Prénom et nom", requis: true },
      { k: "signataire_qualite", l: "Fonction", requis: true },
      { k: "signataire_email", l: "E-mail personnel ou professionnel du signataire", type: "email", requis: true, aide: "Il recevra le lien de signature à cette adresse." },
    ] },
    { titre: "Le maître d'apprentissage", aide: "Il doit être salarié de l'entreprise (ou l'employeur lui-même) et majeur.", champs: maitre(1, true) },
    { titre: "Second maître d'apprentissage (facultatif)", champs: maitre(2, maitre2) },
    { titre: "Le travail", champs: [
      { k: "heures", l: "Heures de travail par semaine", type: "nombre", requis: true },
      { k: "minutes", l: "et minutes", type: "nombre" },
      { k: "machines", l: "Travail sur machines dangereuses ou risques particuliers", type: "ouinon", requis: true },
      { k: "retraite", l: "Caisse de retraite complémentaire", requis: true },
      { k: "nourriture", l: "Avantage nourriture (€ par repas)", type: "nombre" },
      { k: "logement", l: "Avantage logement (€ par mois)", type: "nombre" },
      { k: "autre_avantage", l: "Autre avantage en nature", type: "ouinon" },
      { k: "attestation_maitre", l: "J'atteste que le maître d'apprentissage remplit les conditions pour exercer cette fonction", type: "ouinon", requis: true },
      { k: "attestation_pieces", l: "J'atteste disposer des pièces justificatives nécessaires au dépôt du contrat", type: "ouinon", requis: true },
    ] },
  ],
  apprenti: [
    { titre: "Vous", champs: [
      { k: "nom", l: "Nom de naissance", requis: true },
      { k: "nom_usage", l: "Nom d'usage" },
      { k: "prenom", l: "Premier prénom (état civil)", requis: true },
      { k: "naissance", l: "Date de naissance", type: "date", requis: true },
      { k: "sexe", l: "Sexe", options: { M: "Masculin", F: "Féminin" }, requis: true },
      { k: "nir", l: "Numéro de sécurité sociale (13 premiers caractères)", requis: true, max: 21, aide: "Il est sur votre carte Vitale. L'opérateur de compétences l'exige pour enregistrer le contrat." },
      { k: "naissance_dep", l: "Département de naissance", requis: true, max: 3, aide: "099 si vous êtes né à l'étranger." },
      { k: "naissance_commune", l: "Commune de naissance", requis: true },
      { k: "nationalite", l: "Nationalité", options: { "1": "Française", "2": "Union européenne", "3": "Hors Union européenne" }, requis: true },
      { k: "regime", l: "Régime social", options: { "2": "URSSAF (cas général)", "1": "MSA (agricole)" }, requis: true },
      ...adresse(),
      { k: "telephone", l: "Téléphone", requis: true },
      { k: "courriel", l: "E-mail", type: "email", requis: true, aide: "Vous recevrez le lien de signature à cette adresse." },
    ] },
    { titre: "Votre parcours", champs: [
      { k: "situation", l: "Votre situation avant ce contrat", requis: true, options: {
        "1": "Scolaire", "2": "Prépa apprentissage", "3": "Étudiant", "4": "Contrat d'apprentissage", "5": "Contrat de professionnalisation", "6": "Contrat aidé",
        "7": "Déjà en formation au CFA, en attente d'un contrat", "8": "En formation au CFA après une rupture de contrat", "9": "Autre stagiaire de la formation professionnelle",
        "10": "Salarié", "11": "En recherche d'emploi", "12": "Inactif" } },
      { k: "dernier_diplome", l: "Dernier diplôme préparé", options: DIPLOMES, requis: true },
      { k: "derniere_classe", l: "Dernière année suivie", options: CLASSES, requis: true },
      { k: "dernier_intitule", l: "Intitulé exact de ce diplôme", requis: true },
      { k: "diplome_obtenu", l: "Diplôme le plus élevé obtenu", options: DIPLOMES, requis: true },
    ] },
    { titre: "Situations particulières", champs: [
      { k: "sportif", l: "Inscrit sur la liste des sportifs de haut niveau", type: "ouinon", requis: true },
      { k: "rqth", l: "Reconnaissance de travailleur handicapé (RQTH)", type: "ouinon", requis: true },
      { k: "equivalence", l: "De 15 à 20 ans : bénéficiaire de la PCH, de l'AEEH ou d'un PPS", type: "ouinon" },
      { k: "extension", l: "Autre bénéficiaire de l'obligation d'emploi", type: "ouinon" },
      { k: "creation", l: "Projet de création ou de reprise d'entreprise", type: "ouinon", requis: true },
    ] },
    { titre: "Représentant légal", aide: "À remplir seulement si vous êtes mineur et non émancipé.", champs: [
      { k: "mineur", l: "Êtes-vous mineur et non émancipé ?", type: "ouinon", requis: true },
      { k: "rl_nom", l: "Nom de naissance et prénom du représentant légal", requis: mineur },
      ...adresse("rl_", mineur),
      { k: "rl_courriel", l: "E-mail du représentant légal", type: "email", requis: mineur },
    ] },
  ],
  contrat: [
    { titre: "Le contrat", champs: [
      { k: "mode", l: "Mode contractuel", requis: true, options: { "1": "À durée limitée", "2": "Dans le cadre d'un CDI", "3": "Travail temporaire", "4": "Activités saisonnières à deux employeurs" } },
      { k: "type", l: "Type de contrat", requis: true, options: {
        "11": "Premier contrat de l'apprenti", "21": "Nouveau contrat, même employeur", "22": "Nouveau contrat, autre employeur", "23": "Nouveau contrat après une rupture",
        "31": "Avenant : situation juridique de l'employeur", "33": "Avenant : prolongation après échec à l'examen", "34": "Avenant : prolongation, travailleur handicapé", "35": "Avenant : diplôme supplémentaire", "36": "Avenant : autre changement", "37": "Avenant : lieu d'exécution", "38": "Avenant : lieu de formation" } },
      { k: "derogation", l: "Dérogation", options: { "11": "Apprenti de moins de 16 ans", "12": "Plus de 29 ans, cas prévu par le code du travail", "21": "Durée réduite", "22": "Durée allongée", "50": "Cumul de dérogations", "60": "Autre dérogation" } },
      { k: "precedent", l: "N° du contrat précédent ou modifié", requis: (d) => !!d.type && d.type !== "11" },
      { k: "effet_avenant", l: "Date d'effet de l'avenant", type: "date", requis: (d) => Number(d.type) > 30 },
      { k: "conclusion", l: "Date de conclusion (signatures)", type: "date", requis: true },
      { k: "debut", l: "Début d'exécution du contrat", type: "date", requis: true },
      { k: "debut_pratique", l: "Premier jour chez l'employeur", type: "date", requis: true },
      { k: "fin", l: "Fin du contrat", type: "date", requis: true },
      { k: "venu_par", l: "Candidat venu par", aide: "Pour l'équipe seulement : partenaire, site, bouche à oreille…" },
    ] },
    { titre: "La rémunération", aide: "Les pourcentages minimaux sont calculés avec l'âge et l'année. Ne remplissez que ce que l'employeur améliore.", champs: [
      { k: "base", l: "Base", options: { SMIC: "SMIC", SMC: "Salaire minimum conventionnel (SMC)" }, requis: true },
      { k: "annee_remuneration", l: "Année de rémunération au début du contrat", options: { "1": "1re année", "2": "2e année", "3": "3e année" }, requis: true },
      { k: "taux", l: "Pourcentage plus favorable, appliqué à tout le contrat (%)", type: "nombre" },
      { k: "salaire", l: "Salaire brut mensuel à l'embauche (€), si différent du calcul", type: "nombre", requis: (d) => d.base === "SMC" },
    ] },
  ],
  formation: [
    { titre: "La certification", champs: [
      { k: "intitule", l: "Intitulé exact (fiche RNCP)", requis: true },
      { k: "diplome", l: "Diplôme ou titre visé", options: DIPLOMES, requis: true },
      { k: "code_diplome", l: "Code du diplôme (8 caractères)", requis: true, max: 8 },
      { k: "rncp", l: "Code RNCP (chiffres seulement)", requis: true, max: 9 },
    ] },
    { titre: "L'organisation", champs: [
      { k: "debut", l: "Début de la formation au CFA", type: "date", requis: true },
      { k: "fin", l: "Fin prévue des épreuves", type: "date", requis: true },
      { k: "heures", l: "Durée totale (heures)", type: "nombre", requis: true },
      { k: "distance", l: "Dont heures à distance", type: "nombre", requis: true },
      { k: "contenu", l: "Contenu (ou « voir le programme joint »)", requis: true },
      { k: "rythme", l: "Rythme CFA / entreprise", requis: true, aide: "Ex. lundi et mardi au CFA, le reste en entreprise." },
    ] },
    { titre: "Le lieu principal, s'il est différent du CFA", champs: [
      ...LIEU,
    ] },
    { titre: "Le financement", aide: "Le niveau de prise en charge (NPEC) dépend du code RNCP et de la branche de l'employeur : reprenez celui du référentiel de France compétences.", champs: [
      { k: "npec", l: "NPEC annuel (€)", type: "nombre", requis: true },
      { k: "prix", l: "Prix annuel de la formation (€)", type: "nombre", requis: true },
      { k: "equipement", l: "Premier équipement (€)", type: "nombre" },
      { k: "nuitees", l: "Nuitées prévues sur tout le contrat", type: "nombre" },
      { k: "repas", l: "Repas prévus sur tout le contrat", type: "nombre" },
    ] },
  ],
};

export const PARTIES: Record<Partie, string> = { employeur: "Employeur", apprenti: "Apprenti", contrat: "Contrat", formation: "Formation et financement" };

/** Identité du CFA, saisie une fois. */
export const CHAMPS_CFA: Bloc[] = [
  { titre: "Le CFA", champs: [
    { k: "denomination", l: "Dénomination", requis: true },
    { k: "siret", l: "SIRET", requis: true, max: 18 },
    { k: "uai", l: "N° UAI (8 caractères)", requis: true, max: 8 },
    { k: "nda", l: "N° de déclaration d'activité", requis: true },
    { k: "region", l: "Préfecture de région", requis: true },
    ...adresse(),
    { k: "representant_nom", l: "Représentant légal (prénom et nom)", requis: true },
    { k: "representant_qualite", l: "Sa fonction", requis: true },
    { k: "representant_email", l: "Son e-mail, pour signer", type: "email", requis: true },
    { k: "contact_nom", l: "Personne à contacter", requis: true },
    { k: "contact_email", l: "Son e-mail", type: "email", requis: true },
    { k: "contact_tel", l: "Son téléphone", requis: true },
  ] },
  { titre: "Le lieu de formation habituel, s'il est différent du CFA", aide: "Il est repris dans chaque nouveau contrat.", champs: LIEU },
  { titre: "La convention", champs: [
    { k: "deroulement", l: "Déroulement (présentiel, à distance, mixte)", requis: true },
    { k: "moyens", l: "Moyens humains et techniques", requis: true },
    { k: "suivi", l: "Modalités de suivi", requis: true },
    { k: "obtention", l: "Modalités d'obtention du titre", requis: true },
    { k: "tribunal", l: "Tribunal compétent (ville)", requis: true },
    { k: "mediateur", l: "Médiateur de la consommation (nom, adresse, site)", aide: "Repris dans le contrat d'un particulier. Tout professionnel qui vend à des particuliers doit en avoir un.", max: 300 },
  ] },
  { titre: "Les factures", champs: [
    { k: "forme", l: "Forme, capital et RCS (ex. SAS au capital de … €, RCS …)", requis: true },
    { k: "iban", l: "IBAN", requis: true },
    { k: "bic", l: "BIC" },
    { k: "mention_tva", l: "Mention de TVA", requis: true },
  ] },
];
/** Valeurs proposées tant que rien n'est saisi. */
export const CFA_DEFAUT: Donnees = {
  deroulement: "En présentiel",
  moyens: "Salles équipées, supports remis aux apprentis, formateurs qualifiés dans leur domaine",
  suivi: "Émargement par demi-journée, bilans avec le maître d'apprentissage, évaluations en cours de formation",
  obtention: "Présentation à l'examen selon le référentiel de la certification",
  mention_tva: "Exonération de TVA, article 261-4-4° a du code général des impôts",
};
