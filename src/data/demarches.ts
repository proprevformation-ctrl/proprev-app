/**
 * Boîte à outils : financements et démarches d'un organisme de formation.
 * Contenu relu à chaque veille. Règles de tenue : voir AGENTS.md, section « Veille ».
 */
export type Etape = {
  titre: string;
  /** Date repère : premier jour de formation, dernier jour, ou jour où la démarche est lancée. */
  repere: "debut" | "fin" | "lancement";
  /** Décalage en jours par rapport au repère (négatif = avant). */
  jours: number;
};

export type Demarche = {
  code: string;
  famille: "financement" | "organisme";
  titre: string;
  resume: string;
  publics: string[];
  /** Type du dossier créé dans la base (enum type_dossier). */
  typeDossier: string;
  financeur: string;
  quiDepose: string;
  delai: string;
  montant?: string;
  /** À vérifier avant de dépenser du temps ou de l'argent dans la démarche. */
  conditions?: string[];
  pieces: string[];
  etapes: Etape[];
  attention?: string;
  /** « officiel » : la règle clé a été lue sur une page officielle. « a_confirmer » : source secondaire ou règle variable. */
  fiabilite: "officiel" | "a_confirmer";
  verifieLe: string;
  sources: { nom: string; url: string }[];
};

export const PUBLICS: Record<string, string> = {
  salarie: "Salarié",
  alternant: "Alternant",
  demandeur: "Demandeur d'emploi",
  commercant: "Dirigeant commerce, industrie, services",
  artisan: "Chef d'entreprise artisanale",
  liberal: "Profession libérale",
  handicap: "Personne en situation de handicap",
  organisme: "Organisme de formation",
};

const V = "2026-12-22";

export const DEMARCHES: Demarche[] = [
  {
    code: "pdc", famille: "financement", titre: "Plan de développement des compétences (OPCO)",
    resume: "Former des salariés avec l'OPCO de l'entreprise. Les fonds mutualisés sont réservés aux entreprises de moins de 50 salariés.",
    publics: ["salarie"], typeDossier: "pdc", financeur: "OPCO",
    quiDepose: "L'entreprise, sur l'espace en ligne de son OPCO",
    delai: "Avant le premier jour de formation. Chaque OPCO fixe son propre délai : visez au moins 15 jours.",
    montant: "Selon les critères de l'OPCO et de la branche",
    pieces: ["Programme détaillé", "Convention de formation ou devis signé", "À la facturation : feuilles d'émargement, certificat de réalisation, facture"],
    etapes: [
      { titre: "Vérifier l'OPCO, l'effectif et les critères de la branche", repere: "debut", jours: -45 },
      { titre: "Faire signer la convention et réunir le programme", repere: "debut", jours: -30 },
      { titre: "Déposer la demande sur l'espace OPCO", repere: "debut", jours: -21 },
      { titre: "Vérifier l'accord de prise en charge avant de commencer", repere: "debut", jours: -3 },
      { titre: "Envoyer facture, émargements et certificat de réalisation", repere: "fin", jours: 3 },
    ],
    attention: "AKTO : 11 branches n'ont plus de budget pour les entreprises de moins de 50 salariés, dont organismes de formation, propreté et commerces de gros. Aucune demande n'est acceptée pour un début en 2027 tant que les règles 2027 ne sont pas publiées. Depuis le 1er octobre 2026, le paiement direct à l'organisme n'est plus garanti : chaque OPCO a ses règles. Demandez qui paie avant de signer.",
    fiabilite: "a_confirmer", verifieLe: "2026-12-28",
    sources: [
      { nom: "AKTO, suspension du PDC dans 11 branches", url: "https://www.akto.fr/breve/entreprises-moins-50-salaries-suspension-financement-formations-pdc/" },
      { nom: "OPCO EP, modalités des dossiers", url: "https://www.opcoep.fr/ressources/centre-ressources/fiche/Fiche-modalites-dossiers-formation-opcoep.pdf" },
      { nom: "Réforme 2026 de la TVA et des paiements OPCO", url: "https://www.marche-public.fr/contrats-publics/Formation-professionnelle-reforme-2026-tva-opco.htm" },
    ],
  },
  {
    code: "apprentissage", famille: "financement", titre: "Contrat d'apprentissage",
    resume: "Préparer un diplôme ou un titre RNCP en CFA et en entreprise.",
    publics: ["alternant"], typeDossier: "alternance", financeur: "OPCO",
    quiDepose: "L'employeur, auprès de son OPCO",
    delai: "Au plus tard 5 jours ouvrables après le début du contrat. L'OPCO répond sous 20 jours calendaires après réception du dossier complet.",
    montant: "Niveau de prise en charge fixé pour chaque certification",
    pieces: ["Cerfa 10103 signé par l'employeur et l'apprenti", "Convention de formation", "Convention tripartite si la durée du contrat est aménagée"],
    etapes: [
      { titre: "Vérifier la certification RNCP et son niveau de prise en charge", repere: "debut", jours: -30 },
      { titre: "Remplir le Cerfa et la convention, puis faire signer", repere: "debut", jours: -10 },
      { titre: "Déposer le contrat à l'OPCO (5 jours ouvrables maximum après le début)", repere: "debut", jours: 3 },
      { titre: "Vérifier la réponse de l'OPCO", repere: "debut", jours: 24 },
    ],
    attention: "Aide à l'employeur : si le contrat commence à partir du 1er janvier 2027, seule l'aide pour un diplôme de niveau bac ou inférieur, dans une entreprise de moins de 250 salariés, est sûre. Pour un titre de niveau 5 comme GOTRM, un décret est attendu.",
    fiabilite: "officiel", verifieLe: V,
    sources: [
      { nom: "OPCO EP, dépôt du contrat d'apprentissage", url: "https://opcoep.fr/question-formation/recruter/signer-un-contrat-d-apprentissage/comment-s-effectue-le-depot-du-contrat-d-apprentissage-aupres-de-l-opco" },
      { nom: "Éditions Tissot, aide à l'apprentissage 2027", url: "https://www.editions-tissot.fr/actualite/droit-du-travail/aide-a-lapprentissage-2027-ce-qui-se-prepare" },
    ],
  },
  {
    code: "contrat-pro", famille: "financement", titre: "Contrat de professionnalisation",
    resume: "Embaucher et former vers une qualification, en alternance.",
    publics: ["alternant", "demandeur"], typeDossier: "contrat_pro", financeur: "OPCO",
    quiDepose: "L'employeur, auprès de son OPCO",
    delai: "Au plus tard 5 jours ouvrables après le début du contrat. L'OPCO répond sous 20 jours calendaires après réception du dossier complet.",
    montant: "Forfait horaire fixé par la branche",
    pieces: ["Cerfa 12434 signé par l'employeur et le salarié", "Convention de formation", "Calendrier de l'alternance", "Descriptif détaillé du parcours et programme"],
    etapes: [
      { titre: "Vérifier la qualification visée et le forfait de la branche", repere: "debut", jours: -30 },
      { titre: "Préparer Cerfa, convention, calendrier et programme", repere: "debut", jours: -10 },
      { titre: "Déposer le contrat à l'OPCO (5 jours ouvrables maximum après le début)", repere: "debut", jours: 3 },
      { titre: "Vérifier la réponse de l'OPCO", repere: "debut", jours: 24 },
    ],
    attention: "Selon l'OPCO, l'entreprise peut devoir payer l'organisme puis se faire rembourser. Vérifiez avant de signer.",
    fiabilite: "officiel", verifieLe: V,
    sources: [{ nom: "OPCO EP, dépôt du contrat de professionnalisation", url: "https://opcoep.fr/question-formation/recruter/signer-un-contrat-de-professionnalisation/comment-s-effectue-le-depot-du-contrat-de-professionnalisation-aupres-de-l-opco" }],
  },
  {
    code: "reconversion", famille: "financement", titre: "Période de reconversion (remplace la Pro-A)",
    resume: "Changer de métier dans son entreprise ou dans une autre, avec une certification à la clé.",
    publics: ["salarie"], typeDossier: "autre", financeur: "OPCO",
    quiDepose: "L'employeur, auprès de l'OPCO (celui de l'entreprise d'accueil si la mobilité est externe)",
    delai: "Chez AKTO : dans les 30 jours qui précèdent le début. Réponse sous 20 jours après dossier complet. À vérifier pour les autres OPCO.",
    montant: "Chez AKTO : 9,15 € par heure, sauf forfait de branche",
    pieces: ["Cerfa de période de reconversion signé", "Accord écrit entre employeur et salarié", "Convention de formation", "Contrat de travail avec l'entreprise d'accueil si mobilité externe"],
    etapes: [
      { titre: "Valider le projet : RNCP, CQP ou CléA, 150 à 450 heures sur 12 mois", repere: "debut", jours: -60 },
      { titre: "Faire signer l'accord, le Cerfa et la convention", repere: "debut", jours: -35 },
      { titre: "Déposer le dossier à l'OPCO", repere: "debut", jours: -28 },
      { titre: "Vérifier l'accord de l'OPCO", repere: "debut", jours: -5 },
    ],
    fiabilite: "officiel", verifieLe: V,
    sources: [
      { nom: "Service public, période de reconversion", url: "https://www.service-public.gouv.fr/particuliers/vosdroits/F16108" },
      { nom: "AKTO, période de reconversion", url: "https://www.akto.fr/quest-ce-que-la-periode-de-reconversion/" },
    ],
  },
  {
    code: "cpf", famille: "financement", titre: "CPF (Mon Compte Formation)",
    resume: "La personne achète elle-même une formation certifiante avec ses droits.",
    publics: ["salarie", "demandeur", "commercant", "artisan", "liberal"], typeDossier: "cpf", financeur: "Caisse des Dépôts",
    quiDepose: "La personne, sur moncompteformation.gouv.fr. L'organisme répond dans EDOF.",
    delai: "Inscription avant le début, depuis le compte personnel de l'apprenant",
    montant: "Participation obligatoire de 150 €, sauf cas d'exonération. Un complément pouvant atteindre 200 € est annoncé pour certaines formations validées depuis le 2 octobre 2026.",
    pieces: ["Aucune pièce à envoyer par l'organisme au départ", "Preuves de présence et certificat de réalisation à garder pour les contrôles"],
    etapes: [
      { titre: "Vérifier que la formation est publiée et à jour dans EDOF", repere: "debut", jours: -30 },
      { titre: "Prévenir l'apprenant de la participation à payer, par écrit", repere: "debut", jours: -30 },
      { titre: "Traiter la demande dans EDOF", repere: "debut", jours: -20 },
      { titre: "Déclarer l'entrée en formation dans EDOF", repere: "debut", jours: 0 },
      { titre: "Déclarer le service fait dans EDOF", repere: "fin", jours: 1 },
    ],
    attention: "L'organisme ne crée jamais le compte et n'achète jamais à la place de l'apprenant. Le démarchage CPF est interdit par téléphone, SMS et e-mail.",
    fiabilite: "officiel", verifieLe: V,
    sources: [
      { nom: "Mon Compte Formation, règles depuis le 2 octobre 2026", url: "https://www.moncompteformation.gouv.fr/espace-public/evolution-des-regles-dutilisation-du-cpf-compter-du-2-octobre-2026" },
      { nom: "Portail des organismes de formation", url: "https://of.moncompteformation.gouv.fr/espace-public/demarrer-sur-edof" },
    ],
  },
  {
    code: "transition-pro", famille: "financement", titre: "Projet de transition professionnelle (Transitions Pro)",
    resume: "Changer de métier avec une formation certifiante longue et un salaire maintenu en tout ou partie.",
    publics: ["salarie"], typeDossier: "autre", financeur: "Transitions Pro",
    quiDepose: "Le salarié, sur l'espace de Transitions Pro de sa région. L'organisme remplit son volet.",
    delai: "En Hauts-de-France : dossier complet au moins 3 mois avant le début, préparation 6 mois avant. Demande d'absence à l'employeur au moins 120 jours avant. Vérifiez votre région.",
    montant: "Frais de formation et salaire, selon les priorités et le budget de la région",
    pieces: ["Volet du salarié", "Volet de l'organisme de formation, devis et programme", "Volet de l'employeur si la formation a lieu sur le temps de travail", "Preuves du projet : enquêtes métier, offres d'emploi, comparaison de formations"],
    etapes: [
      { titre: "Vérifier l'éligibilité du salarié et les priorités de la région", repere: "debut", jours: -180 },
      { titre: "Aider le salarié à demander l'autorisation d'absence", repere: "debut", jours: -130 },
      { titre: "Remplir le volet organisme, le devis et le programme", repere: "debut", jours: -120 },
      { titre: "Contrôler que le salarié a déposé son dossier complet", repere: "debut", jours: -100 },
      { titre: "Noter la décision de la commission", repere: "debut", jours: -30 },
    ],
    attention: "Un CDI demande en général 24 mois de salariat, dont 12 dans l'entreprise.",
    fiabilite: "officiel", verifieLe: V,
    sources: [{ nom: "Transitions Pro Hauts-de-France, le PTP en bref", url: "https://www.transitionspro-hdf.fr/app/uploads/2026/01/Fiche-Recap-le-PTP-en-bref.pdf" }],
  },
  {
    code: "poei", famille: "financement", titre: "POEI (France Travail)",
    resume: "Former un demandeur d'emploi juste avant son embauche. A absorbé l'AFPR.",
    publics: ["demandeur"], typeDossier: "poei", financeur: "France Travail",
    quiDepose: "L'employeur, avec France Travail, à partir d'une offre d'emploi",
    delai: "La convention doit être signée avant le début de la formation.",
    montant: "Formation par un organisme : à hauteur du devis validé par France Travail. Tutorat : 5 € par heure. Durée maximale : 450 heures.",
    pieces: ["Offre d'emploi déposée à France Travail", "Plan de formation et devis", "Convention signée en ligne", "Bilan de fin de formation"],
    etapes: [
      { titre: "Faire déposer l'offre d'emploi par l'entreprise", repere: "debut", jours: -45 },
      { titre: "Construire le plan de formation et le devis avec l'entreprise", repere: "debut", jours: -35 },
      { titre: "Transmettre à France Travail", repere: "debut", jours: -28 },
      { titre: "Vérifier que la convention est signée par tous", repere: "debut", jours: -3 },
      { titre: "Envoyer le bilan et la facture", repere: "fin", jours: 5 },
    ],
    attention: "L'employeur s'engage à embaucher : CDI ou contrat d'au moins 6 mois dans le cas général.",
    fiabilite: "officiel", verifieLe: V,
    sources: [
      { nom: "France Travail, présentation de la POEI", url: "https://pro.francetravail.fr/accueil/assets/documents/poei-presentation-detaillee.pdf" },
      { nom: "Les-aides.fr (réseau des CCI)", url: "https://les-aides.fr/aide/IQgv3w/pole-emploi/poe-preparation-operationnelle-a-l-emploi-individuelle.html" },
    ],
  },
  {
    code: "poec", famille: "financement", titre: "POEC (collective)",
    resume: "Préparer un groupe de demandeurs d'emploi aux besoins d'une branche.",
    publics: ["demandeur"], typeDossier: "autre", financeur: "OPCO et France Travail",
    quiDepose: "L'OPCO choisit les organismes, en général par appel d'offres",
    delai: "Selon le calendrier de l'OPCO",
    montant: "Pris en charge par l'OPCO et France Travail, gratuit pour le stagiaire. 400 heures maximum, 434 pour les conducteurs routiers sur porteur et de transport en commun.",
    pieces: ["Réponse à l'appel d'offres de l'OPCO", "Programme et calendrier", "Moyens pédagogiques et preuves Qualiopi"],
    etapes: [
      { titre: "Repérer les appels d'offres des OPCO", repere: "lancement", jours: 7 },
      { titre: "Préparer et envoyer la réponse", repere: "lancement", jours: 21 },
      { titre: "Organiser le recrutement des stagiaires avec France Travail", repere: "debut", jours: -30 },
    ],
    fiabilite: "officiel", verifieLe: "2026-12-28",
    sources: [
      { nom: "France Travail, la POEC", url: "https://www.francetravail.fr/candidat/en-formation/mes-aides-financieres/la-preparation-operationnelle-1.html" },
      { nom: "France Travail, CPF, AIF ou POEC", url: "https://www.francetravail.fr/actualites/a-laffiche/2026/cpf-aif-poec-quel-financement.html" },
    ],
  },
  {
    code: "aif", famille: "financement", titre: "AIF (aide individuelle à la formation)",
    resume: "France Travail finance ou complète une formation utile au projet d'un demandeur d'emploi.",
    publics: ["demandeur"], typeDossier: "autre", financeur: "France Travail",
    quiDepose: "L'organisme saisit le devis dans Kairos, la personne le valide, le conseiller décide",
    delai: "Avant le début. À moins de 15 jours du début, France Travail ne garantit pas de réponse à temps : visez 3 semaines.",
    montant: "Au cas par cas, si aucun autre financeur ne couvre le coût",
    pieces: ["Devis saisi dans Kairos", "Plan de formation en PDF (5 Mo maximum) et moyens d'évaluation", "Projet inscrit dans le parcours de la personne à France Travail"],
    etapes: [
      { titre: "Vérifier que le conseiller soutient le projet", repere: "debut", jours: -45 },
      { titre: "Saisir le devis dans Kairos", repere: "debut", jours: -30 },
      { titre: "Vérifier que la personne a validé le devis", repere: "debut", jours: -25 },
      { titre: "Attendre l'accord écrit avant de commencer", repere: "debut", jours: -3 },
    ],
    attention: "Les conditions générales de France Travail ont été révisées en juin 2026 et de nouveaux critères s'appliquent depuis le 1er septembre 2026.",
    fiabilite: "officiel", verifieLe: "2026-12-28",
    sources: [
      { nom: "France Travail, devis AIF dans Kairos (juillet 2026)", url: "https://actuformation.francetravail.org/wp-content/uploads/2026/06/kng-mode-operatoire-des-nouveautes-juillet-2026.pdf" },
      { nom: "France Travail, CPF, AIF ou POEC", url: "https://www.francetravail.fr/actualites/a-laffiche/2026/cpf-aif-poec-quel-financement.html" },
      { nom: "Certiforma, France Travail et les organismes", url: "https://certiforma.fr/france-travail-formation-organismes/" },
    ],
  },
  {
    code: "agefice", famille: "financement", titre: "AGEFICE (dirigeants commerce, industrie, services)",
    resume: "Former un dirigeant non salarié du commerce, de l'industrie ou des services.",
    publics: ["commercant"], typeDossier: "agefice", financeur: "AGEFICE",
    quiDepose: "Le dirigeant",
    delai: "Demande au moins 15 jours calendaires avant le début. Remboursement à demander dans les 4 mois après la fin.",
    montant: "Jusqu'à 3 000 € par an, 5 000 € pour un diplôme ou un titre RNCP, 600 € si la contribution formation est inférieure à 7 €",
    pieces: ["Formulaire de demande signé", "Convention ou devis avec toutes les mentions obligatoires", "Programme et calendrier", "Attestation de contribution formation (URSSAF)", "Pièce d'identité signée de moins de 10 ans", "Au remboursement : attestation d'assiduité et de règlement, facture acquittée"],
    etapes: [
      { titre: "Vérifier le statut du dirigeant et son attestation URSSAF", repere: "debut", jours: -45 },
      { titre: "Préparer devis ou convention, programme et calendrier", repere: "debut", jours: -30 },
      { titre: "Faire envoyer la demande (limite : 15 jours avant le début)", repere: "debut", jours: -21 },
      { titre: "Remettre facture acquittée et attestation d'assiduité", repere: "fin", jours: 5 },
      { titre: "Vérifier que le remboursement est demandé (limite : 4 mois)", repere: "fin", jours: 30 },
    ],
    attention: "Le dirigeant paie lui-même la formation. L'organisme n'a pas le droit d'avancer les fonds. Les présidents de SAS et SASU ne relèvent pas de l'AGEFICE.",
    fiabilite: "officiel", verifieLe: V,
    sources: [
      { nom: "AGEFICE, pièces justificatives 2026", url: "https://communication-agefice.fr/download/6442/agefice-2026/80585/agefice_pieces_justificatives_2026.pdf" },
      { nom: "Les-aides.fr (réseau des CCI), plafonds 2026", url: "https://les-aides.fr/aide/IBNf3w/agefice/aide-a-la-formation-des-chefs-d-entreprises.html" },
    ],
  },
  {
    code: "fafcea", famille: "financement", titre: "FAFCEA (artisans)",
    resume: "Former un chef d'entreprise artisanale, son conjoint collaborateur ou un auxiliaire familial.",
    publics: ["artisan"], typeDossier: "faf", financeur: "FAFCEA",
    quiDepose: "L'artisan, en ligne ou avec le formulaire",
    delai: "Entre 3 mois avant le début et le jour du début. Une demande hors délai est refusée. Justificatifs dans les 2 mois après la fin.",
    montant: "En 2027, formations techniques du bâtiment et de l'alimentation : 600 € par an et par entreprise. Autres cas : voir les critères du métier.",
    pieces: ["Formulaire signé par le stagiaire", "Extrait du RNE de moins d'un an", "Attestation URSSAF de contribution formation", "Devis et programme"],
    etapes: [
      { titre: "Vérifier l'inscription au RNE et les critères du métier", repere: "debut", jours: -60 },
      { titre: "Remettre devis et programme à l'artisan", repere: "debut", jours: -45 },
      { titre: "Vérifier que la demande est déposée en un seul envoi", repere: "debut", jours: -30 },
      { titre: "Remettre les justificatifs de fin de formation", repere: "fin", jours: 5 },
    ],
    attention: "Les dirigeants de SAS et SASU n'y ont pas droit. Critères des métiers de service et de fabrication 2027 : à lire sur le site du FAFCEA avant de faire un devis.",
    fiabilite: "officiel", verifieLe: "2026-12-28",
    sources: [
      { nom: "FAFCEA, questions fréquentes", url: "https://www.fafcea.com/faq/" },
      { nom: "FAFCEA, critères bâtiment 2027", url: "https://www.fafcea.com/wp-content/uploads/2026/12/Criteres-BAT-janv-2027.pdf" },
      { nom: "FAFCEA, critères alimentation 2027", url: "https://www.fafcea.com/wp-content/uploads/2026/12/Criteres-ALIM-2027.pdf" },
      { nom: "Les-aides.fr (réseau des CCI), FAFCEA", url: "https://les-aides.fr/aide/IVJP3w/fafcea/aide-a-la-formation-des-chefs-d-entreprises-artisanales.html" },
    ],
  },
  {
    code: "fifpl", famille: "financement", titre: "FIF PL (professions libérales)",
    resume: "Former un professionnel libéral selon les critères de sa profession.",
    publics: ["liberal"], typeDossier: "faf", financeur: "FIF PL",
    quiDepose: "Le professionnel, dans son espace en ligne",
    delai: "De préférence avant le début, au plus tard 10 jours calendaires après le premier jour. Formation commencée en 2026 : 15 janvier 2027 au plus tard.",
    montant: "Selon la profession. Exemple 2026 : 1 050 € par an pour les pharmaciens.",
    pieces: ["Programme détaillé", "Devis ou convention", "Attestation de contribution formation (URSSAF)", "RIB", "Après : attestation de présence et de règlement"],
    etapes: [
      { titre: "Vérifier les critères de la profession (code NAF)", repere: "debut", jours: -45 },
      { titre: "Remettre programme et devis au professionnel", repere: "debut", jours: -30 },
      { titre: "Vérifier que la demande est déposée", repere: "debut", jours: -7 },
      { titre: "Signer l'attestation de présence et de règlement", repere: "fin", jours: 2 },
    ],
    fiabilite: "officiel", verifieLe: "2026-12-28",
    attention: "Les critères 2027 ne sont pas encore affichés : vérifiez ceux de la profession avant de faire un devis.",
    sources: [
      { nom: "FIF PL, éligibilité et délais", url: "https://fifpl.fr/professions-liberales/suis-je-eligible/" },
      { nom: "FIF PL, critères pharmaciens 2026", url: "https://fifpl.fr/wp-content/uploads/2026/07/Pharmaciens-4773ZP-2026.pdf" },
    ],
  },
  {
    code: "vae", famille: "financement", titre: "VAE (validation des acquis)",
    resume: "Obtenir une certification grâce à son expérience.",
    publics: ["salarie", "demandeur", "commercant", "artisan", "liberal"], typeDossier: "autre", financeur: "CPF, employeur ou Transitions Pro",
    quiDepose: "Le candidat, sur France VAE ou auprès du certificateur",
    delai: "Congé VAE à demander à l'employeur 30 jours avant. Jury dans les 3 mois après le dépôt du dossier de validation.",
    montant: "Transitions Pro : forfait de 2 000 €, sans garantie d'accord. CPF : participation de 150 €.",
    pieces: ["Candidature en ligne", "Dossier de faisabilité", "Dossier de validation"],
    etapes: [
      { titre: "Choisir la certification et vérifier si elle est sur France VAE", repere: "lancement", jours: 7 },
      { titre: "Déposer la candidature", repere: "lancement", jours: 14 },
      { titre: "Envoyer le dossier de faisabilité", repere: "lancement", jours: 45 },
      { titre: "Suivre la rédaction du dossier de validation", repere: "lancement", jours: 120 },
    ],
    fiabilite: "officiel", verifieLe: V,
    sources: [{ nom: "Service public, VAE", url: "https://www.service-public.gouv.fr/particuliers/vosdroits/F2401?lang=fr" }],
  },
  {
    code: "agefiph", famille: "financement", titre: "Aides Agefiph (handicap)",
    resume: "Compléter le financement ou compenser le handicap pendant une formation ou un emploi.",
    publics: ["handicap"], typeDossier: "autre", financeur: "Agefiph",
    quiDepose: "La personne ou l'entreprise, en ligne. Un organisme doit être mandaté pour déposer à leur place.",
    delai: "Pas de délai général publié : dépend de l'aide choisie. Déposez avant d'engager la dépense.",
    montant: "Selon l'aide. Exemple : aide au parcours vers l'emploi, 530 € maximum.",
    pieces: ["Titre de bénéficiaire de l'obligation d'emploi (ou demande en cours)", "Devis", "RIB et pièce d'identité", "Mandat si l'organisme dépose"],
    etapes: [
      { titre: "Faire le point avec le référent handicap", repere: "lancement", jours: 3 },
      { titre: "Choisir l'aide et vérifier ses conditions sur agefiph.fr", repere: "lancement", jours: 7 },
      { titre: "Réunir les pièces et le mandat", repere: "lancement", jours: 14 },
      { titre: "Déposer la demande en ligne", repere: "lancement", jours: 18 },
    ],
    attention: "N'écrivez pas de détail médical dans le Cockpit : ces données sont protégées.",
    fiabilite: "a_confirmer", verifieLe: V,
    sources: [
      { nom: "Agefiph, déposer une demande en ligne", url: "https://www.agefiph.fr/sites/default/files/medias/fichiers/2026-06/D%C3%A9poser%20une%20demande%20d%E2%80%99aide%20financi%C3%A8re%20en%20ligne%202026.06.pdf" },
      { nom: "Agefiph, aide au parcours vers l'emploi", url: "https://www.agefiph.fr/sites/default/files/medias/fichiers/2025-03/Aide_parcours_emploi_psh.pdf" },
    ],
  },
  {
    code: "nda", famille: "organisme", titre: "Déclaration d'activité (NDA)",
    resume: "Le numéro obligatoire pour exister comme organisme de formation.",
    publics: ["organisme"], typeDossier: "autre", financeur: "DREETS",
    quiDepose: "Le dirigeant, sur Mon Activité Formation",
    delai: "Dans les 3 mois après la signature de la première convention. Réponse de la DREETS sous 2 mois ; son silence vaut enregistrement.",
    pieces: ["Justificatif SIREN ou RNE", "Bulletin n° 3 du casier judiciaire du dirigeant", "Première convention signée par les deux parties", "Programme et moyens pédagogiques", "Liste des intervenants avec titres et qualités", "Pièce d'identité", "Statuts si apprentissage"],
    etapes: [
      { titre: "Demander le bulletin n° 3 du casier judiciaire", repere: "lancement", jours: 2 },
      { titre: "Faire signer la première convention de formation", repere: "lancement", jours: 14 },
      { titre: "Réunir programme, liste des intervenants et diplômes", repere: "lancement", jours: 18 },
      { titre: "Déposer sur Mon Activité Formation", repere: "lancement", jours: 21 },
      { titre: "Vérifier la réponse de la DREETS (2 mois)", repere: "lancement", jours: 82 },
    ],
    attention: "Si la DREETS demande une pièce en plus, vous avez 12 jours pour l'envoyer.",
    fiabilite: "officiel", verifieLe: V,
    sources: [{ nom: "Service public, déclaration d'activité", url: "https://entreprendre.service-public.gouv.fr/vosdroits/F19087" }],
  },
  {
    code: "qualiopi", famille: "organisme", titre: "Certification Qualiopi",
    resume: "Obligatoire pour les financements publics et mutualisés. Nouveau référentiel depuis le 1er novembre 2026.",
    publics: ["organisme"], typeDossier: "autre", financeur: "Organisme certificateur",
    quiDepose: "Le dirigeant, auprès d'un certificateur accrédité ou autorisé",
    delai: "Validité de 3 ans, audit de surveillance vers 18 mois",
    montant: "Selon le certificateur : demandez au moins deux devis",
    pieces: ["NDA et dernier bilan pédagogique et financier", "Preuves pour chaque indicateur applicable (33 au total, le 33e pour les CFA)", "Un dossier de formation complet"],
    etapes: [
      { titre: "Demander des devis à deux certificateurs", repere: "lancement", jours: 7 },
      { titre: "Faire un audit blanc avec le référentiel à 33 indicateurs", repere: "lancement", jours: 21 },
      { titre: "Signer avec le certificateur et fixer la date", repere: "lancement", jours: 30 },
      { titre: "Compléter les preuves manquantes", repere: "lancement", jours: 50 },
      { titre: "Passer l'audit initial", repere: "lancement", jours: 75 },
    ],
    fiabilite: "officiel", verifieLe: V,
    sources: [
      { nom: "DREETS PACA, Qualiopi", url: "https://paca.dreets.gouv.fr/La-certification-qualite-QUALIOPI-18834" },
      { nom: "Lefebvre Dalloz, référentiel actualisé", url: "https://formation.lefebvre-dalloz.fr/actualite/le-referentiel-national-qualiopi-est-actualise" },
    ],
  },
  {
    code: "edof", famille: "organisme", titre: "Référencement EDOF (vendre en CPF)",
    resume: "Ouvrir l'accès d'un organisme à Mon Compte Formation et publier son catalogue.",
    publics: ["organisme"], typeDossier: "autre", financeur: "Caisse des Dépôts",
    quiDepose: "Le représentant légal, par le formulaire EDOF. Une demande par SIRET.",
    delai: "Réponse sur la recevabilité sous 11 jours ouvrés. Pièces complémentaires à envoyer sous 8 jours calendaires.",
    pieces: ["NDA active", "Qualiopi pour chaque type d'action", "Formations éligibles au CPF et habilitation du certificateur", "Kbis ou extrait RNE de moins de 3 mois", "Pièce d'identité du représentant légal", "Déclaration de non-condamnation et de filiation", "Association : statuts, dernier PV d'assemblée, récépissé JOAFE", "Auto-école : agrément préfectoral"],
    etapes: [
      { titre: "Vérifier NDA, Qualiopi et habilitation RS ou RNCP", repere: "lancement", jours: 2 },
      { titre: "Créer le compte EFP Connect et demander l'habilitation EDOF", repere: "lancement", jours: 4 },
      { titre: "Réunir les pièces de moins de 3 mois", repere: "lancement", jours: 10 },
      { titre: "Envoyer le formulaire de référencement", repere: "lancement", jours: 14 },
      { titre: "Vérifier la réponse et envoyer les compléments sous 8 jours", repere: "lancement", jours: 30 },
      { titre: "Ajouter RIB, référents et catalogue (48 h après l'accord)", repere: "lancement", jours: 45 },
    ],
    attention: "Relisez tout avant l'envoi. Les demandes par e-mail ou courrier ne sont pas examinées.",
    fiabilite: "officiel", verifieLe: V,
    sources: [
      { nom: "Caisse des Dépôts, être référencé sur EDOF", url: "https://of.moncompteformation.gouv.fr/espace-public/demarrer-sur-edof" },
      { nom: "Caisse des Dépôts, vérification des organismes", url: "https://of.moncompteformation.gouv.fr/espace-public/sites/of/files/2023-12/Verification_enregistrement_organismes-formation_MCF.pdf" },
    ],
  },
  {
    code: "bpf", famille: "organisme", titre: "Bilan pédagogique et financier (BPF)",
    resume: "Le bilan annuel obligatoire. Sans lui, la déclaration d'activité tombe.",
    publics: ["organisme"], typeDossier: "autre", financeur: "DREETS",
    quiDepose: "L'organisme, sur Mon Activité Formation",
    delai: "Avant le 30 avril de chaque année, pour le dernier exercice comptable clos. En 2026, la saisie était ouverte du 1er avril au 31 mai. Dates 2027 pas encore publiées.",
    pieces: ["Chiffre d'affaires formation par financeur", "Nombre de stagiaires et d'heures", "Heures des formateurs internes et externes", "Total des charges de formation, salaires des formateurs, achats et honoraires (comptable)"],
    etapes: [
      { titre: "Ouvrir le bilan dans le Cockpit (menu Bilan annuel)", repere: "lancement", jours: 1 },
      { titre: "Vérifier la date limite de l'année sur Mon Activité Formation", repere: "lancement", jours: 2 },
      { titre: "Rassembler heures, stagiaires et recettes par financeur", repere: "lancement", jours: 14 },
      { titre: "Télédéclarer et archiver l'accusé de réception", repere: "lancement", jours: 28 },
    ],
    attention: "Obligatoire même sans activité. Un numéro perdu fait aussi perdre Qualiopi.",
    fiabilite: "officiel", verifieLe: V,
    sources: [
      { nom: "DREETS PACA, votre BPF", url: "https://paca.dreets.gouv.fr/votre-bilan-pedagogique-et-financier" },
      { nom: "Notice officielle du formulaire (50199)", url: "https://auvergne-rhone-alpes.dreets.gouv.fr/sites/auvergne-rhone-alpes.dreets.gouv.fr/IMG/pdf/notice_50199_15.pdf" },
      { nom: "DREETS Nouvelle-Aquitaine, questions fréquentes", url: "https://nouvelle-aquitaine.dreets.gouv.fr/sites/nouvelle-aquitaine.dreets.gouv.fr/IMG/pdf/faq_bpf.pdf" },
    ],
  },
  {
    code: "cfa", famille: "organisme", titre: "Devenir CFA",
    resume: "Ajouter l'apprentissage à un organisme déjà déclaré.",
    publics: ["organisme"], typeDossier: "autre", financeur: "DREETS et rectorat",
    quiDepose: "Le dirigeant",
    delai: "Avant de signer le premier contrat d'apprentissage",
    pieces: ["Statuts qui mentionnent l'apprentissage", "Déclaration d'activité mise à jour", "Qualiopi étendue à l'apprentissage", "Formulaire d'immatriculation UAI", "Droit de préparer à une certification RNCP"],
    etapes: [
      { titre: "Choisir la certification RNCP et obtenir l'habilitation", repere: "lancement", jours: 30 },
      { titre: "Modifier les statuts et la déclaration d'activité", repere: "lancement", jours: 45 },
      { titre: "Demander l'extension Qualiopi « apprentissage »", repere: "lancement", jours: 60 },
      { titre: "Demander le numéro UAI au rectorat", repere: "lancement", jours: 60 },
      { titre: "Créer le conseil de perfectionnement et la comptabilité analytique", repere: "lancement", jours: 75 },
    ],
    fiabilite: "a_confirmer", verifieLe: V,
    sources: [
      { nom: "Centre Inffo, formulaire d'immatriculation UAI", url: "https://www.centre-inffo.fr/content/uploads/2025/12/immatriculation-d-un-organisme-de-formation-cfa.pdf" },
      { nom: "Certiforma, devenir CFA", url: "https://certiforma.fr/organisme-de-formation-devenir-cfa/" },
    ],
  },
  {
    code: "partenaire", famille: "organisme", titre: "Préparer à une certification RS ou RNCP existante",
    resume: "Devenir partenaire habilité d'un certificateur, sans créer votre propre certification. Le plus court chemin pour beaucoup d'organismes.",
    publics: ["organisme"], typeDossier: "autre", financeur: "Certificateur",
    quiDepose: "L'organisme, auprès du certificateur (organisme privé, branche ou ministère)",
    delai: "Fixé par chaque certificateur. Si c'est un ministère, son silence pendant 4 mois vaut accord, sauf règle propre au diplôme.",
    montant: "Une contrepartie financière peut être prévue dans la convention",
    conditions: [
      "La certification est active et sa date de fin laisse le temps de former",
      "Vous avez les formateurs, le matériel et les lieux demandés par le référentiel",
      "Le certificateur accepte de nouveaux partenaires",
    ],
    pieces: ["Certificat Qualiopi et NDA", "Programme calé sur toutes les compétences du référentiel", "CV et diplômes des formateurs", "Liste des moyens techniques et des locaux", "Convention d'habilitation signée"],
    etapes: [
      { titre: "Trouver la certification sur francecompetences.fr et noter sa date de fin", repere: "lancement", jours: 3 },
      { titre: "Demander au certificateur son dossier de partenariat et ses tarifs", repere: "lancement", jours: 7 },
      { titre: "Comparer les moyens demandés et les vôtres", repere: "lancement", jours: 15 },
      { titre: "Envoyer le dossier et faire signer la convention", repere: "lancement", jours: 30 },
      { titre: "Vérifier que Proprev apparaît comme partenaire sur la fiche France compétences", repere: "lancement", jours: 60 },
    ],
    attention: "Utilisez l'intitulé exact de la certification et respectez les durées minimales. Le certificateur peut suspendre l'habilitation. Ne vendez rien avant la signature.",
    fiabilite: "officiel", verifieLe: V,
    sources: [
      { nom: "Décret du 6 juin 2025 sur la certification professionnelle", url: "https://www.francecompetences.fr/app/uploads/2025/09/joe_20250608_0133_0010.pdf" },
      { nom: "France compétences, notice RS d'octobre 2026", url: "https://www.francecompetences.fr/app/uploads/2026/10/Notice_aide_RS_102026.pdf" },
    ],
  },
  {
    code: "rs", famille: "organisme", titre: "Déposer une certification au Répertoire spécifique (RS)",
    resume: "Faire enregistrer une certification de compétences par France compétences.",
    publics: ["organisme"], typeDossier: "autre", financeur: "France compétences",
    quiDepose: "Le certificateur, en ligne",
    delai: "Pas de délai d'instruction publié dans la notice. Enregistrement pour 5 ans au maximum.",
    conditions: [
      "Aucune certification existante ne couvre déjà ce besoin. Sinon, devenez partenaire du certificateur : c'est plus simple.",
      "La certification porte sur une obligation légale, une compétence transversale ou un complément à un métier, pas sur un métier entier",
      "Au moins une promotion a déjà été formée et évaluée",
      "Vous pouvez prouver l'utilité pour les parcours professionnels, avec des courriers d'employeurs",
    ],
    pieces: ["Formulaire « informations complémentaires » RS", "Kbis de moins de 3 mois", "Bulletin n° 3 de moins de 3 mois", "Note d'opportunité et lettres de soutien", "Référentiel de compétences et d'évaluation", "Procédures de contrôle et organisation des épreuves", "Fichier Excel des promotions", "Projet de parchemin"],
    etapes: [
      { titre: "Vérifier l'opportunité et l'absence de doublon au répertoire", repere: "lancement", jours: 14 },
      { titre: "Écrire le référentiel de compétences et d'évaluation", repere: "lancement", jours: 45 },
      { titre: "Remplir le fichier des promotions", repere: "lancement", jours: 60 },
      { titre: "Obtenir les lettres de soutien", repere: "lancement", jours: 60 },
      { titre: "Demander Kbis et bulletin n° 3 juste avant le dépôt", repere: "lancement", jours: 75 },
      { titre: "Déposer en ligne", repere: "lancement", jours: 85 },
    ],
    attention: "Recopier un référentiel existant ou donner une information fausse suffit pour un refus. Avec les données d'une seule année, l'enregistrement est limité à 3 ans.",
    fiabilite: "officiel", verifieLe: V,
    sources: [
      { nom: "France compétences, notice RS d'octobre 2026", url: "https://www.francecompetences.fr/app/uploads/2026/10/Notice_aide_RS_102026.pdf" },
      { nom: "Décret du 6 juin 2025 sur la certification professionnelle", url: "https://www.francecompetences.fr/app/uploads/2025/09/joe_20250608_0133_0010.pdf" },
    ],
  },
  {
    code: "rncp", famille: "organisme", titre: "Déposer un titre au RNCP",
    resume: "Faire enregistrer un titre professionnel qui prépare à un métier.",
    publics: ["organisme"], typeDossier: "autre", financeur: "France compétences",
    quiDepose: "Le certificateur, en ligne",
    delai: "Pas de délai d'instruction publié dans la notice. Au moins une promotion déjà formée pour une création.",
    conditions: [
      "Aucun titre existant ne prépare déjà à ce métier. Sinon, devenez partenaire : c'est plus simple.",
      "Au moins une promotion est diplômée, et vous savez ce que les personnes sont devenues",
      "Les emplois occupés correspondent au métier visé, avec un effet réel sur le retour à l'emploi",
      "Les référentiels tiennent compte de l'écologie, du numérique, de la santé et sécurité au travail et du handicap",
      "Le titre est découpé en blocs de plusieurs compétences et reste accessible par la VAE",
    ],
    pieces: ["Formulaire « informations complémentaires » RNCP", "Kbis de moins de 3 mois", "Bulletin n° 3 de moins de 3 mois", "Référentiel d'activités, de compétences et d'évaluation", "Au moins deux procès-verbaux de jury signés par certificateur", "Fichier Excel de suivi des certifiés", "Procédures de contrôle", "Projet de parchemin et livret 2 VAE"],
    etapes: [
      { titre: "Vérifier qu'une promotion au moins est diplômée et suivie", repere: "lancement", jours: 14 },
      { titre: "Écrire les trois référentiels", repere: "lancement", jours: 60 },
      { titre: "Remplir le fichier de suivi et d'insertion", repere: "lancement", jours: 75 },
      { titre: "Réunir les procès-verbaux de jury", repere: "lancement", jours: 75 },
      { titre: "Demander Kbis et bulletin n° 3 juste avant le dépôt", repere: "lancement", jours: 90 },
      { titre: "Déposer en ligne", repere: "lancement", jours: 100 },
    ],
    attention: "Recopier un référentiel existant ou donner une information fausse suffit pour un refus. Avec les données d'une seule année, l'enregistrement est limité à 3 ans.",
    fiabilite: "officiel", verifieLe: V,
    sources: [
      { nom: "France compétences, notice RNCP d'octobre 2026", url: "https://www.francecompetences.fr/app/uploads/2026/10/Notice_aide_RNCP_102026.pdf" },
      { nom: "Décret du 6 juin 2025 sur la certification professionnelle", url: "https://www.francecompetences.fr/app/uploads/2025/09/joe_20250608_0133_0010.pdf" },
      { nom: "Code du travail, critères d'enregistrement (R. 6113-9)", url: "https://code.travail.gouv.fr/code-du-travail/r6113-9" },
    ],
  },
  {
    code: "bpjeps", famille: "organisme", titre: "Ouvrir une formation BPJEPS (habilitation DRAJES)",
    resume: "Le diplôme d'État de niveau 4 des éducateurs sportifs et animateurs. Il faut une habilitation avant d'ouvrir une session.",
    publics: ["organisme"], typeDossier: "autre", financeur: "DRAJES",
    quiDepose: "L'organisme, auprès de la DRAJES de la région où a lieu la formation. En Île-de-France : en ligne.",
    delai: "Île-de-France : dépôt possible jusqu'au 15 avril 2027, puis à partir du 15 octobre 2027. Instruction : 3 à 4 mois si le dossier est complet, environ 7 mois sinon. Habilitation valable 5 ans.",
    conditions: [
      "Une mention précise est choisie : activités de la forme, activités pour tous, animateur… L'habilitation se demande par diplôme et mention.",
      "Un coordonnateur qualifié est disponible à mi-temps environ sur la session",
      "Les formateurs ont le niveau de diplôme et la maîtrise du métier demandés",
      "Au moins 8 stagiaires en parcours complet, sauf dérogation",
      "Des lieux de pratique, du matériel, des structures d'accueil et des tuteurs sont trouvés",
      "Qualiopi couvre bien les actions prévues, dont l'apprentissage si vous passez par l'alternance",
    ],
    pieces: ["Dossier unique d'habilitation", "Certificat Qualiopi", "Fiche UAI si CFA, ou convention avec un CFA", "Attestation d'assurance", "CV, diplômes et expérience du coordonnateur et des formateurs", "Planning de la première session et heures par bloc", "Liste des lieux et équipements, avis de sécurité", "Liste des tuteurs et dispositif d'alternance", "Plan de certification, évaluateurs et grilles", "Projet éducatif : protection des mineurs, laïcité, lutte contre les discriminations, développement durable", "Dernier bilan pédagogique et financier, règlement intérieur, convention type"],
    etapes: [
      { titre: "Choisir la mention et vérifier le besoin local (clubs, salles, communes)", repere: "lancement", jours: 14 },
      { titre: "Appeler la DRAJES pour présenter le projet et confirmer le calendrier", repere: "lancement", jours: 14 },
      { titre: "Trouver le coordonnateur et les formateurs diplômés", repere: "lancement", jours: 40 },
      { titre: "Signer avec les lieux de pratique et les structures d'accueil", repere: "lancement", jours: 55 },
      { titre: "Rédiger planning, plan de certification et projet éducatif", repere: "lancement", jours: 75 },
      { titre: "Relire le dossier avec le modèle officiel, puis déposer", repere: "lancement", jours: 90 },
      { titre: "Suivre l'instruction et répondre aux demandes de la DRAJES", repere: "lancement", jours: 150 },
    ],
    attention: "Ne faites ni inscription ni publicité pour une session avant d'avoir l'habilitation. La page d'Île-de-France affiche aussi une fermeture au 31 décembre 2026 : faites confirmer les dates par la DRAJES.",
    fiabilite: "officiel", verifieLe: V,
    sources: [
      { nom: "Demande d'habilitation, Île-de-France", url: "https://demarche.numerique.gouv.fr/commencer/dossier-demande-habilitation-ile-de-france-diplomes-etat-js-2026" },
      { nom: "Bulletin officiel du 3 décembre 2026", url: "https://www.education.gouv.fr/bo/2026/Hebdo46/SPOV26311404J" },
      { nom: "Dossier unique d'habilitation", url: "https://www.education.gouv.fr/sites/default/files/document/annexe-1-dossier-unique-de-demande-d-habilitation-initiale-524553.pdf" },
      { nom: "Grille de contrôle de l'habilitation", url: "https://www.education.gouv.fr/sites/default/files/document/annexe-2-kit-de-controle-de-l-habilitation-524556.pdf" },
    ],
  },
];

export const demarche = (code: string) => DEMARCHES.find((d) => d.code === code);
