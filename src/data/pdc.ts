import type { Bloc, Donnees } from "./alternance";
import { OPCOS } from "./opco";

/**
 * Demande PDC (plan de développement des compétences), d'après la procédure interne du 25/12/2026 :
 * fiches 1 et 2 pour les champs, fiches 3 à 7 pour les portails, fiche 8 pour la suite.
 */
const demandeCoordonnees = (d: Donnees) => ["Atlas", "Constructys"].includes(d.opco);
const atlas = (d: Donnees) => d.opco === "Atlas";
const constructys = (d: Donnees) => d.opco === "Constructys";

export const CENTRE = "2 avenue du 1er Mai, 1er étage, 91120 Palaiseau";
export const MENTIONS_TVA: Record<string, string> = {
  "293b": "TVA non applicable, article 293 B du code général des impôts",
  "261": "Exonération de TVA, article 261-4-4° a du code général des impôts",
};
export const MODALITES: Record<string, string> = { presentiel: "Présentiel", distance: "À distance", mixte: "Mixte : présentiel et à distance" };
export const OBJECTIFS: Record<string, string> = { adaptation: "Adaptation au poste ou maintien dans l'emploi", developpement: "Perfectionnement, développement des compétences" };

export const BLOCS_DEMANDE: Bloc[] = [
  { titre: "La société", aide: "Tout est repris de la fiche entreprise et de l'annuaire officiel quand c'est possible. Vérifiez avec le Kbis et une fiche de paie.", champs: [
    { k: "opco", l: "OPCO", options: Object.fromEntries(OPCOS.map((o) => [o.nom, o.nom])), requis: true, aide: "Pour le trouver : cfadock.fr avec le SIRET." },
    { k: "denomination", l: "Nom de la société", requis: true },
    { k: "siret", l: "SIRET (14 chiffres)", requis: true, max: 18 },
    { k: "voie", l: "Adresse (n° et rue)", requis: true },
    { k: "cp", l: "Code postal", requis: true, max: 5 },
    { k: "commune", l: "Ville", requis: true },
    { k: "telephone", l: "Téléphone", requis: true },
    { k: "courriel", l: "E-mail", type: "email", requis: true },
    { k: "naf", l: "Code APE (ex. 5610A)", requis: true, max: 6 },
    { k: "effectif", l: "Nombre de salariés", type: "nombre", requis: true },
    { k: "idcc", l: "Convention collective (IDCC)", requis: true, max: 4, aide: "Écrite sur la fiche de paie." },
    { k: "signataire_nom", l: "Dirigeant qui signe (prénom et nom)", requis: true },
    { k: "signataire_qualite", l: "Fonction du dirigeant (ex. Président, Gérant)", requis: true },
    { k: "signataire_email", l: "E-mail du dirigeant, pour signer en ligne", type: "email" },
  ] },
  { titre: "Vérifications avant la demande", champs: [
    { k: "compte_ouvert", l: "Le compte OPCO de la société est ouvert", type: "ouinon", requis: true, aide: "Sans compte ouvert, rien ne peut être déposé." },
    { k: "branche_ok", l: "La branche et la formation sont bien financées cette année", type: "ouinon", requis: true },
    { k: "en_poste", l: "Les salariés seront toujours en poste aux dates de la formation", type: "ouinon", requis: true },
    { k: "budget", l: "Budget restant sur l'espace OPCO (€)", type: "nombre" },
  ] },
  { titre: "La formation", aide: "Une demande = une formation. L'intitulé, les dates, les heures et le prix seront les mêmes sur la convention.", champs: [
    { k: "intitule", l: "Intitulé exact", requis: true },
    { k: "objectif", l: "But de la formation", options: OBJECTIFS, requis: true },
    { k: "debut", l: "Premier jour", type: "date", requis: true },
    { k: "fin", l: "Dernier jour", type: "date", requis: true },
    { k: "dates", l: "Dates exactes, si les jours ne se suivent pas", max: 300 },
    { k: "horaires", l: "Horaires", requis: true },
    { k: "heures", l: "Durée en heures, par salarié", type: "nombre", requis: true, aide: "14 h = 2 jours, 21 h = 3 jours, 28 h = 4 jours." },
    { k: "modalite", l: "Modalité", options: MODALITES, requis: true },
    { k: "distance", l: "Dont heures à distance", type: "nombre", requis: (d) => d.modalite === "mixte" },
    { k: "lieu", l: "Lieu", options: { centre: `Au centre : ${CENTRE}`, societe: "Dans la société", autre: "Autre adresse", distance: "À distance" }, requis: true },
    { k: "lieu_adresse", l: "Adresse du lieu, si autre adresse", requis: (d) => d.lieu === "autre", max: 300 },
    { k: "type", l: "Type", options: { intra: "Intra : seulement les salariés de cette société", inter: "Inter : plusieurs sociétés" }, requis: true },
    { k: "certifiante", l: "Formation certifiante", type: "ouinon", requis: true, aide: "Non, sauf vrai titre ou vraie certification." },
    { k: "certification", l: "Nom et code de la certification", requis: (d) => d.certifiante === "oui" },
    { k: "objectif_pro", l: "Ce que le salarié saura faire à la fin", type: "long", requis: true },
    { k: "objectifs", l: "Objectifs pédagogiques (un par ligne)", type: "long", requis: true },
    { k: "contenu", l: "Programme (contenu, jour par jour)", type: "long", aide: "Il sera ajouté en annexe de la convention. Laissez vide si vous joignez un programme à part." },
    { k: "moyens_humains", l: "Moyens humains (formateur et sa qualification)", type: "long", requis: true },
    { k: "moyens", l: "Moyens pédagogiques et techniques (un par ligne)", type: "long", requis: true },
  ] },
  { titre: "Le financement", champs: [
    { k: "tarif", l: "Tarif de l'heure par salarié (€ HT)", type: "nombre", requis: (d) => !d.forfait, aide: "Total = tarif x heures x nombre de salariés." },
    { k: "forfait", l: "Ou prix total au forfait (€ HT)", type: "nombre", aide: "Si vous le remplissez, il remplace le calcul." },
    { k: "frais", l: "Frais annexes : repas, transport, hôtel (€)", type: "nombre" },
    { k: "acompte", l: "Acompte versé par la société (€)", type: "nombre" },
    { k: "dedit", l: "Dédit : nombre de jours francs avant le début", type: "nombre", requis: true, aide: "Vos conventions acceptées prévoient 7, 14 ou 30 jours." },
    { k: "subrogation", l: "Subrogation : l'OPCO paie directement l'organisme", type: "ouinon", requis: true, aide: "Seulement si l'OPCO l'accepte pour cette demande." },
    { k: "mention_tva", l: "Mention de TVA", options: MENTIONS_TVA, requis: true, aide: "La même que sur vos factures. À confirmer avec le comptable." },
  ] },
];

export const BLOCS_SALARIE: Bloc[] = [
  { titre: "Identité", champs: [
    { k: "nom", l: "Nom de naissance", requis: true },
    { k: "nom_usage", l: "Nom d'usage" },
    { k: "prenom", l: "Prénom", requis: true },
    { k: "sexe", l: "Sexe", options: { F: "Féminin", M: "Masculin" }, requis: true },
    { k: "naissance", l: "Date de naissance", type: "date", requis: true },
    { k: "naissance_ville", l: "Ville de naissance", requis: true },
    { k: "naissance_pays", l: "Pays de naissance", requis: true },
    { k: "nationalite", l: "Nationalité", requis: constructys, aide: "Demandée par Constructys." },
    { k: "nir", l: "N° de sécurité sociale (13 premiers caractères, sans la clé)", requis: true, max: 21 },
    { k: "voie", l: "Adresse personnelle (n° et rue)", requis: true },
    { k: "cp", l: "Code postal", requis: true, max: 5 },
    { k: "commune", l: "Ville", requis: true },
    { k: "courriel", l: "E-mail personnel", type: "email", requis: demandeCoordonnees, aide: "Celui du salarié, pas du dirigeant. Demandé par Atlas et Constructys." },
    { k: "telephone", l: "Téléphone", requis: constructys, aide: "Demandé par Constructys." },
  ] },
  { titre: "Son poste", champs: [
    { k: "poste", l: "Poste occupé", requis: true },
    { k: "csp", l: "Catégorie", options: { ouvrier: "Ouvrier", employe: "Employé", maitrise: "Agent de maîtrise", cadre: "Cadre" }, requis: true },
    { k: "contrat", l: "Type de contrat", options: { cdi: "CDI", cdd: "CDD" }, requis: true },
    { k: "entree", l: "Date d'entrée", type: "date", requis: true },
    { k: "fin_contrat", l: "Fin du CDD", type: "date", requis: (d) => d.contrat === "cdd" },
    { k: "niveau", l: "Niveau de formation", options: { "0": "Sans diplôme", "3": "CAP, BEP", "4": "Baccalauréat", "5": "Bac +2", "6": "Bac +3 ou +4", "7": "Bac +5", "8": "Doctorat" }, requis: true },
    { k: "rqth", l: "Travailleur handicapé (RQTH)", type: "ouinon", requis: true },
    { k: "statut", l: "Statut", options: { employe: "Employé", etam: "ETAM", cadre: "Cadre" }, requis: atlas, aide: "Demandé par Atlas." },
    { k: "coefficient", l: "Coefficient", requis: atlas, aide: "Demandé par Atlas." },
    { k: "metier", l: "Métier", requis: atlas, aide: "Demandé par Atlas." },
  ] },
];

/** Valeurs proposées pour une nouvelle demande ; tout reste modifiable. */
export const DEMANDE_DEFAUT: Donnees = {
  objectif: "adaptation", horaires: "de 9 h à 12 h 30 et de 13 h 30 à 17 h", modalite: "presentiel", lieu: "centre", type: "intra", certifiante: "non", tarif: "25", mention_tva: "293b", dedit: "30",
  moyens_humains: "Un formateur qualifié dans le domaine, désigné par l'organisme. En cas de question pédagogique, il répond immédiatement au besoin du stagiaire.",
  moyens: "Apport théorique du formateur\nRéflexion collective, études de cas et mises en situation\nQCM en entrée et en sortie de formation\nRessources pédagogiques PDF fournies au stagiaire en entrée de formation\nRessources en format papier et PDF, ordinateur et support de projection",
};

export type Portail = {
  /** jours conseillés entre le dépôt et le premier jour */
  delai: number; delaiNote?: string;
  /** subrogation réservée aux sociétés de moins de 50 salariés */
  subrogation50?: boolean;
  etapes: { titre: string; lignes: string[] }[]; retenir: string[];
};
/** Marche à suivre sur l'espace de chaque OPCO (procédure du 25/12/2026, règles 2026 : à revérifier pour 2027). */
export const PORTAILS: Record<string, Portail> = {
  "AKTO": {
    delai: 15, subrogation50: true,
    etapes: [
      { titre: "Commencer", lignes: ["Espace de la société, nouvelle demande.", "« Action de formation », puis « Plan de développement des compétences ». Ne pas prendre Tuteur, Bilan ou VAE.", "Cocher « J'ai pris connaissance de la notice… »."] },
      { titre: "Employeur", lignes: ["Vérifier le SIRET et l'adresse."] },
      { titre: "Salariés", lignes: ["« Ajouter un salarié ». S'il n'est pas trouvé, le saisir à la main.", "NIR temporaire : non, sauf numéro provisoire. Puis le NIR en 13 caractères.", "Statut salarié : « Salarié ».", "Sans diplôme : « Niveau 2 – Sans diplôme ou Brevet ».", "« Enregistrer » après chaque salarié."] },
      { titre: "Formation", lignes: ["Sous-dispositif : Plan de développement des compétences, puis l'objectif général.", "« Ajouter un module de formation ». Organisme : chercher le SIRET de l'organisme.", "Modalité pédagogique : Présentielle. Sanction : Attestation de stage.", "Formacode : taper un mot de la formation.", "Niveau de la certification : Niveau 1 – Sans niveau spécifique.", "Type : Intra-Entreprises. Objectif de l'organisme : Perfectionnement, élargissement des compétences.", "Paiement direct par l'OPCO à l'organisme : Oui, si la subrogation est possible.", "Frais pédagogiques : montant HT total."] },
      { titre: "Frais annexes", lignes: ["Laisser vide si rien n'est prévu."] },
      { titre: "Documents", lignes: ["Programme, puis convention signée des deux parties ou devis (20 Mo maximum par fichier).", "Cocher « L'employeur atteste disposer de l'ensemble des pièces justificatives », avec l'accord de la société."] },
      { titre: "Synthèse", lignes: ["Relire, puis « Enregistrer » et « Transmettre »."] },
    ],
    retenir: ["Date limite 2026 : 20/11/2026. Vérifier la nouvelle date chaque année.", "EPI et extincteurs : refusés, la sécurité est à la charge de l'employeur.", "Hôtels, cafés, restaurants : des refus ont été constatés. Vérifier la branche avant.", "Le budget dépend de l'effectif retenu par AKTO."],
  },
  "OPCO Mobilités": {
    delai: 15, delaiNote: "Le dépôt doit partir avant le début de la formation.", subrogation50: true,
    etapes: [
      { titre: "Commencer", lignes: ["« + CRÉER UNE DEMANDE », puis « Action de formation », puis « J'AI COMPRIS »."] },
      { titre: "Employeur", lignes: ["Vérifier dénomination, adresse, code NAF et IDCC.", "Remplir l'effectif, l'e-mail et le téléphone, puis « SUIVANT »."] },
      { titre: "Formation", lignes: ["« + SÉLECTIONNER OU CRÉER UN ORGANISME DE FORMATION », taper le SIRET de l'organisme, « CHERCHER ».", "Ne pas utiliser « modèle de formation ». Formation interne : désactivé.", "Dispositif : ACTION FORMATION.", "Modalités : Formation entièrement présentielle. Certifiante : désactivé.", "Lieu : effacer le code postal proposé et taper celui du vrai lieu, puis « SUIVANT »."] },
      { titre: "Stagiaires", lignes: ["S'il n'y a aucun résultat, saisir à la main.", "Matricule : 1 pour le premier salarié.", "Sans diplôme : « Niveau 1 – Sans niveau spécifique ».", "Travailleur handicapé : à activer seulement si oui, puis « SUIVANT »."] },
      { titre: "Pièces jointes", lignes: ["Convention, devis ou bon de commande signés : obligatoire.", "Programme de l'action, puis « SUIVANT »."] },
      { titre: "Synthèse", lignes: ["Commentaire : vide. Fait à : ville de la société.", "Subrogation de paiement : activée si elle est possible. Versements volontaires : désactivé.", "« J'atteste sur l'honneur » : c'est la société qui s'engage, avoir son accord.", "« VÉRIFIER ET ENVOYER »."] },
    ],
    retenir: ["« Page manquante » après l'envoi est normal : regarder Mes demandes, Action de formation, onglet « TRANSMIS ».", "Quand on rouvre un brouillon, le NIR s'efface : le ressaisir avant d'envoyer.", "Date limite 2026 : 31/12/2026."],
  },
  "OPCO EP": {
    delai: 30, delaiNote: "Délai de 30 jours d'après nos notes, à confirmer avec l'OPCO EP.", subrogation50: true,
    etapes: [
      { titre: "Commencer", lignes: ["« Demander un financement », puis l'action de formation des salariés."] },
      { titre: "Entreprise", lignes: ["Vérifier SIRET, raison sociale et adresse. Donner téléphone et e-mail de contact."] },
      { titre: "Formation", lignes: ["Formation en situation de travail (AFEST) : Non.", "Lieu : « Dans les locaux de l'organisme de formation » ou « Dans mon entreprise par un organisme de formation externe ».", "Organisme : chercher le SIRET de l'organisme.", "Cocher « Paiement par l'Opco EP à l'organisme de formation » si la subrogation est possible."] },
      { titre: "Salariés", lignes: ["Ajouter chaque salarié avec sa catégorie (EMP = employé).", "Frais annexes et coûts logistiques : 0 si rien n'est prévu."] },
      { titre: "Documents", lignes: ["Convention ou devis, et programme détaillé.", "pdf, jpg, tiff ou png, 8 Mo maximum, nom du fichier de 50 caractères maximum."] },
      { titre: "Envoi", lignes: ["Relire, envoyer, puis vérifier que la demande est dans « En cours » et pas dans « Brouillon »."] },
    ],
    retenir: ["Date limite 2026 notée : 30/11/2026.", "Assistance : 09 70 838 837."],
  },
  "Atlas": {
    delai: 15,
    etapes: [
      { titre: "Commencer", lignes: ["« Dossiers et contrats », « Nouvelle demande », « Plan de développement des compétences »."] },
      { titre: "Employeur", lignes: ["Vérifier la raison sociale, le SIRET et l'adresse."] },
      { titre: "Formation", lignes: ["« Ajouter un module de formation ». Service interne : « Non, formation réalisée par un organisme tiers ».", "Organisme : chercher son SIRET. S'il n'apparaît pas, saisir le SIRET, le NDA et l'adresse.", "Subrogation : lire la règle sur le portail.", "Niveau visé : NIVEAU 9 (impossible à définir). Type : Ext. Intra. Certifiante : Non.", "Catégorie d'action : Perfectionnement, élargissement des compétences.", "Enregistrer, puis « Suivant »."] },
      { titre: "Salariés", lignes: ["E-mail personnel de chaque salarié, pas celui du dirigeant.", "Date d'entrée, coefficient, métier.", "Heures du salarié : celles de cette formation seulement."] },
      { titre: "Pièces", lignes: ["Programme en PDF et convention signée."] },
      { titre: "Récapitulatif", lignes: ["Nom du signataire, lieu, date. Relire, puis valider.", "Un numéro qui commence par B est un brouillon : la demande n'est pas partie."] },
    ],
    retenir: ["Deux formations dans la même demande = refus.", "Après validation, les dates peuvent changer, mais plus le prix ni le thème.", "Le référencement de l'organisme chez Atlas est en cours : vérifier où il en est avant de déposer."],
  },
  "Constructys": {
    delai: 15,
    etapes: [
      { titre: "Entreprise", lignes: ["« Voir mes établissements » : vérifier le bon SIRET.", "« Faire une demande de prise en charge », dispositif « Plan »."] },
      { titre: "Action de formation", lignes: ["Modalité : Externe. « Choisir le prestataire de formation » : chercher par SIRET, ou le créer avec le NDA et l'adresse.", "Lieu : Entreprise ou Organisme de Formation. Modalité d'exécution : 0 – Présentiel.", "Sanction, nature et type : choisir selon la formation."] },
      { titre: "Participants", lignes: ["Identité, nationalité, NIR en 13 chiffres, e-mail, téléphone, adresse.", "Né à l'étranger : « 099 – Étranger » et commune vide.", "CSP : par exemple 1 – Ouvrier d'exécution, ou 4 – Maître ouvrier / chef d'équipe.", "Emploi occupé : le plus proche de la fiche de paie. Puis le total d'heures par salarié."] },
      { titre: "Validation", lignes: ["C'est la société qui certifie que tout est exact : « Fait le » et « À »."] },
      { titre: "Documents", lignes: ["Convention signée et programme, puis envoyer."] },
    ],
    retenir: ["Subrogation suspendue du 01/10 au 31/12/2026 : la société paie l'organisme, puis se fait rembourser. Vérifier la règle 2027.", "La société doit enregistrer son IBAN sur le portail IBAN SECURE.", "Bâtiment, 2026 : 24 € HT de l'heure par salarié, 840 € HT par jour maximum pour un groupe en intra.", "Un brouillon de plus de 3 mois est supprimé.", "Facturer dans les 2 mois après la fin.", "Assistance : 0 800 940 999."],
  },
};
