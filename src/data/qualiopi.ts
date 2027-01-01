/**
 * Modèles des documents Qualiopi, repris des documents de Proprev Formation.
 * Une seule description sert au formulaire en ligne, au PDF, aux contrôles et au classement.
 * Aucun nom de personne ici : ils viennent des réglages, de la session et des fiches ({variables} remplies dans src/lib/qualiopi/contenu.ts).
 */
import { MODELES_TESTS } from "./tests";

export type Role = "apprenant" | "representant" | "entreprise" | "formateur" | "financeur" | "proprev";
export type Champ = {
  k: string; l: string; type?: "long" | "date" | "nombre" | "email" | "choix" | "cases" | "fichier"; options?: string[]; requis?: boolean; aide?: string;
  /** requis seulement si un autre champ a cette valeur */
  si?: [string, string];
};
export type Grille = { grille: string; l?: string; options: string[]; /** « bloc » : compétences du bloc choisi ; « competences » : toutes ; « blocs » : la liste des blocs ; « objectifs » : ceux de la session ; « stagiaires » : le groupe */ lignes: string[] | "bloc" | "competences" | "blocs" | "objectifs" | "stagiaires"; facultatif?: boolean };
export type Lignes = { lignes: string; l: string; colonnes: string[]; n: number };
export type Bloc = { p: string } | { ul: string[] } | { info: [string, string][] } | { tab: string[][] } | Champ | Grille | Lignes;
export type Section = { titre: string; /** qui remplit ; absent : texte pour tout le monde */ role?: Role; blocs: Bloc[] };
export type Modele = {
  nom: string; indicateurs: number[]; famille: string; quand: string;
  /** pour qui on le crée : un document par apprenant, par formateur, par entreprise, ou un seul */
  pour: "apprenant" | "formateur" | "entreprise" | "aucun";
  sections: Section[];
  signent?: Role[];
  /** personnes ajoutées à la main à la création, qui signent toutes */
  membres?: boolean;
  /** il en faut au moins une : question posée à la création */
  quiSigne?: string;
  /** reçoivent le PDF définitif en pièce jointe */
  remise?: Role[];
  parBloc?: boolean;
  /** réservé à une certification */
  rncp?: string;
  /** date d'envoi dans le parcours automatique : jours après le début ou la fin de la session */
  parcours?: { base: "debut" | "fin"; jours: number };
  /** le parcours automatique ne l'envoie qu'aux apprentis (contrat d'apprentissage) */
  alternance?: boolean;
  /** questionnaire de satisfaction repris dans la synthèse */
  satisfaction?: boolean;
  /** la partie interne n'est à remplir que si une réponse demande une suite (src/lib/qualiopi/navette.ts) ; sinon le document s'archive seul */
  siSignal?: boolean;
  minutes?: number;
};

export const INDICATEURS: Record<number, string> = {
  1: "Information du public (programme)", 2: "Indicateurs de résultats", 3: "Certification et suites de parcours", 4: "Analyse du besoin (candidature)", 5: "Objectifs",
  6: "Déroulé pédagogique", 7: "Adéquation à la certification", 8: "Positionnement", 9: "Conditions de déroulement", 10: "Adaptation et suivi", 11: "Évaluation des acquis",
  12: "Engagement et prévention des ruptures", 13: "Alternance centre et entreprise", 14: "Accompagnement socio-professionnel et citoyen", 15: "Droits et devoirs, santé, sécurité",
  16: "Présentation à la certification", 17: "Moyens humains, techniques, locaux", 18: "Intervenants et coordination", 19: "Ressources pédagogiques",
  20: "Conseil de perfectionnement et référents", 21: "Compétences des intervenants", 22: "Développement des compétences du personnel", 23: "Veille légale et réglementaire",
  24: "Veille métiers", 25: "Veille pédagogique et technologique", 26: "Handicap, réseau de partenaires", 27: "Sous-traitance", 28: "Réseau de partenaires, entreprises",
  29: "Insertion professionnelle", 30: "Recueil des appréciations", 31: "Difficultés, réclamations, aléas", 32: "Amélioration continue", 33: "Évaluation des enseignements par les apprentis (CFA)",
};

const OUINON = ["Oui", "Non"], NOTE = ["1", "2", "3", "4"], ETAT = ["Oui", "Non", "En cours"], ACQUIS = ["Acquis", "En cours", "Non acquis"];
const ECHELLE = "1 = pas du tout satisfait, 2 = peu satisfait, 3 = satisfait, 4 = très satisfait.";
const ouvert = (k: string, l: string, requis = false): Champ => ({ k, l, type: "long", requis });
const choix = (k: string, l: string, options = OUINON, requis = true): Champ => ({ k, l, type: "choix", options, requis });
const notes = (lignes: string[]): Bloc[] => [{ p: ECHELLE }, { grille: "notes", options: NOTE, lignes }];
const libre = ouvert("libre", "Expression libre : écrivez ici tout ce que vous souhaitez nous dire");
const POUR_APPRENANT: Bloc = { info: [["Apprenant", "{apprenant}"], ["Formation", "{formation}"], ["Session", "du {debut} au {fin}"]] };
const POUR_APPRENTI: Bloc = { info: [["Apprenti(e)", "{apprenant}"], ["Entreprise", "{entreprise}"], ["Maître d'apprentissage", "{tuteur}"], ["Formation", "{formation}"], ["Session", "du {debut} au {fin}"]] };
const entete = (b: Bloc): Section => ({ titre: "", blocs: [b] });
const questionnaire = (role: Role, blocs: Bloc[]): Section => ({ titre: "Vos réponses", role, blocs: [...blocs, libre] });

export const MODELES: Record<string, Modele> = {
  // ---------- Avant la formation ----------
  besoin_entreprise: {
    nom: "Analyse du besoin de l'entreprise", indicateurs: [4], famille: "Avant la formation", quand: "Avant le devis ou la convention", pour: "entreprise", signent: ["entreprise"], minutes: 10,
    sections: [
      { titre: "Votre besoin", role: "entreprise", blocs: [
        { k: "contexte", l: "Pourquoi cette formation ? (obligation, projet, difficulté rencontrée)", type: "long", requis: true },
        { k: "attendu", l: "Ce que les participants doivent savoir faire à la fin", type: "long", requis: true },
        { k: "participants", l: "Nombre de participants", type: "nombre", requis: true }, { k: "postes", l: "Leurs métiers et leur niveau actuel", type: "long", requis: true },
        choix("lieu", "Lieu souhaité", ["Dans l'entreprise", "Au centre", "À distance", "Mixte"]), { k: "dates", l: "Dates ou période souhaitées", requis: true },
        { k: "contraintes", l: "Contraintes (horaires, équipements, matériel disponible)", type: "long" },
        choix("handicap", "Un participant a-t-il besoin d'une adaptation (handicap, santé, langue) ?", ["Oui", "Non", "Je ne sais pas"]),
        { k: "adaptation", l: "Si oui, le besoin d'adaptation, sans citer de diagnostic médical", type: "long", si: ["handicap", "Oui"] },
      ] },
    ],
  },
  candidature: {
    nom: "Dossier de candidature", indicateurs: [4], famille: "Avant la formation", quand: "Dès la demande, avant l'entretien d'admission", pour: "apprenant", signent: ["apprenant", "representant"], minutes: 20,
    sections: [
      { titre: "Formation demandée", blocs: [{ info: [["Formation", "{formation}"], ["Session", "du {debut} au {fin}"], ["Lieu", "{lieu}"]] }, { p: "Un entretien d'admission et un test de positionnement vous seront proposés après réception du dossier complet. L'analyse de votre besoin est faite avec vous et avec l'entreprise, avant la signature du contrat." }] },
      { titre: "Vous", role: "apprenant", blocs: [
        choix("contrat", "Type de contrat envisagé", ["Contrat d'apprentissage", "Contrat de professionnalisation", "Autre financement", "Je ne sais pas encore"]),
        choix("source", "Comment nous avez-vous connus ?", ["Internet", "Bouche-à-oreille", "France Travail ou Mission locale", "Entreprise", "Autre"], false),
        { k: "naissance", l: "Date de naissance", type: "date", requis: true }, { k: "naissance_lieu", l: "Lieu de naissance (ville et département)", requis: true }, { k: "nationalite", l: "Nationalité", requis: true },
        { k: "adresse", l: "Adresse complète", requis: true }, { k: "telephone", l: "Téléphone", requis: true },
        choix("mineur", "Avez-vous moins de 18 ans ?"),
        { k: "rl_nom", l: "Si oui, prénom et nom du représentant légal", si: ["mineur", "Oui"] }, { k: "rl_email", l: "Son e-mail (il ou elle signera aussi)", type: "email", si: ["mineur", "Oui"] }, { k: "rl_tel", l: "Son téléphone", si: ["mineur", "Oui"] },
      ] },
      { titre: "Situation, formation et expérience", role: "apprenant", blocs: [
        choix("situation", "Situation actuelle", ["Salarié", "Demandeur d'emploi", "Étudiant ou scolaire", "Sans activité", "Autre"]), choix("niveau", "Plus haut diplôme obtenu", ["Aucun", "CAP ou BEP", "Bac", "Bac +2 ou plus"]),
        { lignes: "diplomes", l: "Diplômes et formations", colonnes: ["Année", "Diplôme ou formation", "Établissement, ville", "Obtenu ?"], n: 3 },
        { lignes: "emplois", l: "Expérience professionnelle", colonnes: ["Période", "Entreprise, secteur", "Poste et activités"], n: 3 },
        { grille: "bureautique", l: "Bureautique", options: ["Débutant", "À l'aise"], lignes: ["Word", "Excel", "PowerPoint"] },
      ] },
      { titre: "Prérequis et projet professionnel", role: "apprenant", blocs: [
        ouvert("projet", "Pourquoi voulez-vous exercer ce métier ?", true), ouvert("domaine", "Quelle expérience ou quelles compétences avez-vous dans ce domaine ?", true), ouvert("suite", "Que souhaitez-vous faire après la formation ?"),
      ] },
      { titre: "Handicap et besoins d'adaptation", role: "apprenant", blocs: [
        { p: "Ces réponses sont facultatives et servent seulement à préparer les adaptations. Référent handicap : {ref_handicap}." },
        choix("rqth", "Reconnaissance de la qualité de travailleur handicapé (RQTH)", ["Oui", "Non", "Demande en cours"], false), choix("adaptation", "Avez-vous besoin d'une adaptation de la formation, des locaux ou de l'examen ?", OUINON, false),
        ouvert("adaptation_detail", "Si oui, laquelle ? (rythme, supports, matériel, aide humaine, temps majoré)"),
      ] },
      { titre: "L'entreprise d'accueil, si vous l'avez trouvée", role: "apprenant", blocs: [
        { k: "ent_nom", l: "Nom de l'entreprise" }, { k: "ent_siret", l: "SIRET" }, { k: "ent_adresse", l: "Adresse du lieu de travail" }, { k: "ent_contact", l: "Dirigeant ou contact, téléphone, e-mail" },
        { k: "ma", l: "Maître d'apprentissage ou tuteur : nom, fonction, expérience" }, ouvert("missions", "Poste et missions prévues"),
      ] },
      { titre: "Pièces à joindre", role: "apprenant", blocs: [
        { k: "piece_identite", l: "Pièce d'identité (ou titre de séjour avec autorisation de travail)", type: "fichier", requis: true }, { k: "piece_cv", l: "CV à jour", type: "fichier", requis: true },
        { k: "piece_diplome", l: "Dernier diplôme ou attestation", type: "fichier" }, { k: "piece_secu", l: "Attestation de droits à la sécurité sociale", type: "fichier" }, { k: "piece_autre", l: "Autre pièce (autorisation du représentant légal, RQTH…)", type: "fichier" },
      ] },
      { titre: "Engagement", blocs: [{ p: "Je certifie l'exactitude des renseignements de ce dossier. J'ai compris que l'admission est prononcée après l'entretien et le test de positionnement et, pour l'alternance, que l'entrée en formation dépend de la signature d'un contrat avec une entreprise. Aucun frais ne peut être demandé à un apprenti." },
        { p: "Données personnelles : elles servent à étudier la candidature, à l'inscription et au suivi de la formation. Elles sont transmises à l'entreprise d'accueil et à l'OPCO uniquement pour le contrat. Conservation : 2 ans pour les candidatures non retenues, durée légale pour les personnes admises. Droits d'accès, de rectification et d'opposition : {contact_email}." }] },
    ],
  },
  admission: {
    nom: "Analyse du besoin et décision d'admission", indicateurs: [4, 8], famille: "Avant la formation", quand: "Après l'entretien, avant la signature du contrat", pour: "apprenant", signent: ["proprev"],
    sections: [
      entete(POUR_APPRENANT),
      { titre: "Entretien et prérequis", role: "proprev", blocs: [
        { k: "date", l: "Date de l'entretien", type: "date", requis: true }, { k: "mene_par", l: "Entretien mené par", requis: true }, { k: "entreprise", l: "Entretien avec l'entreprise : date et personne" },
        { grille: "prerequis", l: "Prérequis vérifiés", options: OUINON, lignes: ["Projet professionnel cohérent avec la formation", "Expérience ou compétence demandée (CV, diplômes, attestations)", "Français écrit et oral, bureautique de base", "Conditions du contrat ou du financement remplies", "Missions de l'entreprise compatibles avec tous les blocs"] },
        { k: "justificatifs", l: "Justificatifs vus", type: "cases", options: ["CV", "Diplômes", "Attestations", "Test de positionnement"], requis: true }, ouvert("commentaire", "Commentaires sur les prérequis"),
      ] },
      { titre: "Besoins et décision", role: "proprev", blocs: [
        ouvert("besoins", "Besoins identifiés", true), ouvert("adaptations", "Adaptations décidées (allègements, renforcements, handicap)", true),
        choix("decision", "Décision", ["Admission favorable", "Admission défavorable", "Réorientation proposée"]), { k: "reorientation", l: "Réorientation vers", si: ["decision", "Réorientation proposée"] },
      ] },
    ],
  },
  prerequis_fpa: {
    nom: "Test des prérequis FPA (partie 1)", indicateurs: [8], famille: "Avant la formation", quand: "À l'admission, avant la signature du contrat (45 min)", pour: "apprenant", rncp: "37275", signent: ["apprenant", "proprev"], minutes: 45,
    sections: [
      { titre: "Avant de commencer", blocs: [POUR_APPRENANT, { p: "Ce n'est pas un examen : le test sert à connaître votre niveau de départ et vos besoins pour adapter le parcours. Besoin d'un aménagement (temps majoré, document agrandi, lecture des consignes) ? Contactez le référent handicap : {ref_handicap}." }] },
      { titre: "1. Compréhension écrite", role: "apprenant", blocs: [
        { p: "Former des adultes ne consiste pas seulement à transmettre des connaissances. Un adulte arrive en formation avec son expérience, ses habitudes de travail et parfois de mauvais souvenirs de l'école. Il a besoin de comprendre à quoi sert ce qu'il apprend et de le relier à sa situation professionnelle. Le formateur part donc de ce que les apprenants savent déjà, propose des activités concrètes et les fait pratiquer le plus possible. Il vérifie régulièrement ce qui est acquis et adapte son intervention aux difficultés rencontrées. Enfin, il veille à ce que chacun trouve sa place dans le groupe, quel que soit son niveau de départ." },
        ouvert("q1a", "a) Selon le texte, de quoi un adulte a-t-il besoin pour apprendre ?", true), ouvert("q1b", "b) Citez deux actions du formateur décrites dans le texte.", true), ouvert("q1c", "c) Pourquoi un adulte peut-il être en difficulté en arrivant en formation ?", true),
      ] },
      { titre: "2. Expression écrite", role: "apprenant", blocs: [ouvert("q2", "En 10 à 15 lignes, présentez votre domaine d'expertise et une compétence de votre métier que vous aimeriez transmettre. Comment l'enseigneriez-vous à un débutant ?", true)] },
      { titre: "3. Outils bureautiques", role: "apprenant", blocs: [
        choix("q3a", "Pour envoyer un document par e-mail, on l'ajoute en", ["pièce jointe", "signature", "objet du message"]), choix("q3b", "Quel logiciel sert surtout à faire des tableaux et des calculs ?", ["Word", "Excel", "PowerPoint"]),
        choix("q3c", "Quel logiciel sert à créer un diaporama ?", ["PowerPoint", "Excel", "Outlook"]), choix("q3d", "Pour envoyer un document qui ne pourra pas être modifié facilement, on choisit le format", [".txt", ".docx", ".pdf"]),
        choix("q3e", "Teams, Zoom ou Google Meet servent à", ["retoucher des photos", "faire des réunions en visioconférence", "faire des calculs"]),
      ] },
      { titre: "Résultat", role: "proprev", blocs: [
        { grille: "resultat", options: OUINON, lignes: ["Projet professionnel de formateur", "Expérience ou compétence dans le domaine à enseigner", "Français écrit (au moins 2 réponses justes sur 3)", "Français oral (entretien)", "Bureautique (au moins 3 réponses justes sur 5)"] },
        choix("conclusion", "Conclusion", ["Prérequis atteints", "Atteints avec un renforcement", "Non atteints, réorientation proposée"]), ouvert("commentaire", "Renforcement ou réorientation, commentaires"),
      ] },
    ],
  },
  convocation: {
    nom: "Convocation à l'entrée en formation", indicateurs: [9], famille: "Avant la formation", quand: "Après la signature, 7 jours avant le début", pour: "apprenant", remise: ["apprenant", "entreprise"], parcours: { base: "debut", jours: -7 },
    sections: [
      { titre: "", blocs: [{ info: [["Pour", "{apprenant}"], ["Employeur", "{entreprise}"]] }, { p: "Madame, Monsieur, nous avons le plaisir de vous convoquer à l'entrée en formation « {formation} »." }] },
      { titre: "Votre premier jour", blocs: [{ info: [["Date", "{debut}"], ["Horaires", "{horaires}"], ["Lieu", "{lieu}"], ["Accès", "{acces}"], ["À apporter", "une pièce d'identité et de quoi prendre des notes"]] }] },
      { titre: "Le déroulement", blocs: [{ ul: ["Dates : du {debut} au {fin}, {heures} heures.", "Rythme : {rythme}", "Émargement à chaque demi-journée.", "Absence ou retard : prévenez le centre et votre employeur le plus tôt possible, avec un justificatif."] }] },
      { titre: "Vos contacts", blocs: [{ info: [["Référent pédagogique", "{ref_peda}"], ["Référent administratif", "{ref_admin}"], ["Référent handicap", "{ref_handicap}"]] }, { p: "Si vous êtes en situation de handicap ou si vous avez un besoin particulier (accès, supports, rythme), prévenez le référent handicap avant votre entrée pour que nous préparions les adaptations avec vous." }] },
    ],
  },
  livret_recu: {
    nom: "Accusé de remise : livret d'accueil, règlement intérieur, droits et devoirs", indicateurs: [9, 15], famille: "Avant la formation", quand: "Avec la convocation ou le premier jour", pour: "apprenant", signent: ["apprenant"], minutes: 3,
    sections: [
      entete(POUR_APPRENANT),
      { titre: "Documents reçus", role: "apprenant", blocs: [
        { k: "recus", l: "Cochez les documents reçus", type: "cases", options: ["Livret d'accueil", "Règlement intérieur", "Programme et objectifs", "Déroulé et calendrier", "Droits et devoirs de l'apprenti", "Livret d'apprentissage", "Consignes de santé et de sécurité"], requis: true },
        ouvert("questions", "Vos questions"),
      ] },
      { titre: "À savoir", blocs: [{ ul: ["Difficulté, violence, harcèlement ou discrimination, au centre ou en entreprise : prévenez {ref_peda}. Votre signalement est traité sans délai et en confidentialité.", "Conflit sur le contrat d'apprentissage : vous pouvez saisir le médiateur de l'apprentissage de la chambre consulaire de votre employeur.", "Réclamation : par écrit à {contact_email}."] }, { p: "Je reconnais avoir reçu les documents cochés et avoir pu poser mes questions." }] },
    ],
  },
  accuse_inscription: {
    nom: "Accusé de remise : programme et règlement intérieur", indicateurs: [9], famille: "Avant la formation", quand: "Avec le contrat ou la convention, hors alternance", pour: "apprenant", signent: ["apprenant"], minutes: 2,
    sections: [
      entete(POUR_APPRENANT),
      { titre: "Documents reçus", role: "apprenant", blocs: [{ k: "recus", l: "Cochez les documents reçus", type: "cases", options: ["Programme et objectifs", "Règlement intérieur"], requis: true }, ouvert("questions", "Vos questions")] },
      { titre: "À savoir", blocs: [{ ul: ["Difficulté, violence, harcèlement ou discrimination : prévenez {ref_peda}. Votre signalement est traité sans délai et en confidentialité.", "Réclamation : par écrit à {contact_email}."] }, { p: "Je reconnais avoir reçu les documents cochés et avoir pu poser mes questions." }] },
    ],
  },
  ...MODELES_TESTS,
  // ---------- Pendant la formation ----------
  positionnement: {
    nom: "Positionnement sur les blocs de compétences", indicateurs: [8, 10], famille: "Pendant la formation", quand: "Le premier jour", pour: "apprenant", signent: ["apprenant", "proprev"], minutes: 20, parcours: { base: "debut", jours: 0 },
    sections: [
      { titre: "", blocs: [POUR_APPRENANT, { p: "Cochez ce qui correspond à votre situation aujourd'hui. Il n'y a pas de bonne ou de mauvaise réponse. 1 = je n'ai jamais fait, 2 = je l'ai déjà vu faire, 3 = je l'ai déjà fait avec de l'aide, 4 = je le fais seul." }] },
      { titre: "Auto-positionnement", role: "apprenant", blocs: [{ grille: "auto", options: NOTE, lignes: "competences" }, ouvert("experience", "Une situation où vous avez déjà utilisé une de ces compétences"), ouvert("attentes", "Vos attentes et vos besoins particuliers pour cette formation", true)] },
      { titre: "Synthèse après l'entretien individuel", role: "proprev", blocs: [
        { k: "date", l: "Date de l'entretien", type: "date", requis: true }, { grille: "niveau", l: "Niveau de départ", options: ["À acquérir", "En partie", "Acquis"], lignes: "blocs" }, { grille: "parcours", l: "Adaptation du parcours", options: ["Aucune", "Renforcement", "Allègement"], lignes: "blocs" },
        ouvert("moyens", "Moyens prévus, rythme et durée", true), ouvert("besoins", "Besoins particuliers et aménagements décidés"),
      ] },
    ],
  },
  positionnement_court: {
    nom: "Positionnement à l'entrée en formation", indicateurs: [8, 10], famille: "Pendant la formation", quand: "Le premier jour, pour une formation sans blocs de compétences", pour: "apprenant", minutes: 5, parcours: { base: "debut", jours: 0 },
    sections: [
      { titre: "", blocs: [POUR_APPRENANT, { p: "Ce n'est pas un examen. Vos réponses servent au formateur à adapter la formation. 1 = je n'ai jamais fait, 2 = je l'ai déjà vu faire, 3 = je l'ai déjà fait avec de l'aide, 4 = je le fais seul." }] },
      { titre: "Où en êtes-vous ?", role: "apprenant", blocs: [{ grille: "auto", l: "Objectifs de la formation", options: NOTE, lignes: "objectifs" }, ouvert("attentes", "Ce que vous attendez de cette formation", true), ouvert("besoins", "Un besoin particulier (accès, supports, rythme) ? Dites-le ici, ou contactez le référent handicap")] },
      { titre: "Référent handicap", blocs: [{ p: "{ref_handicap}" }] },
    ],
  },
  acquis: {
    nom: "Évaluation des acquis du groupe", indicateurs: [11], famille: "Pendant la formation", quand: "Le dernier jour, une seule fiche pour tout le groupe", pour: "formateur", signent: ["formateur"], minutes: 3, parcours: { base: "fin", jours: 0 },
    sections: [
      { titre: "", blocs: [{ info: [["Formateur", "{formateur}"], ["Formation", "{formation}"], ["Session", "du {debut} au {fin}"]] }] },
      { titre: "Objectifs évalués", blocs: [{ grille: "vises", options: [], lignes: "objectifs", facultatif: true }] },
      { titre: "Vos résultats", role: "formateur", blocs: [
        { k: "modalite", l: "Comment les acquis ont été évalués", type: "cases", options: ["Mise en situation", "Questionnaire ou QCM", "Exercices ou étude de cas", "Questions orales"], requis: true },
        { grille: "resultats", l: "Stagiaire", options: ["Acquis", "Partiellement acquis", "Non acquis", "Absent"], lignes: "stagiaires" },
        ouvert("remediation", "Points à reprendre, pour qui"),
      ] },
    ],
  },
  suivi_parcours: {
    nom: "Fiche de suivi et d'adaptation du parcours", indicateurs: [10, 26], famille: "Pendant la formation", quand: "Après le positionnement, puis à chaque changement de parcours", pour: "apprenant", signent: ["apprenant", "proprev"],
    sections: [
      entete(POUR_APPRENTI),
      { titre: "Adaptations décidées après le positionnement", role: "proprev", blocs: [
        { k: "date", l: "Décidé le", type: "date", requis: true }, { grille: "niveau", l: "Niveau de départ", options: ["À acquérir", "En partie", "Acquis"], lignes: "blocs" }, { grille: "parcours", l: "Adaptation du parcours", options: ["Aucune", "Renforcement", "Allègement"], lignes: "blocs" },
        ouvert("moyens", "Moyens prévus", true), choix("rythme", "Rythme et emploi du temps", ["Standard", "Adapté"]), { k: "rythme_detail", l: "Si adapté, lequel", si: ["rythme", "Adapté"] },
        choix("duree", "Durée du contrat", ["Standard", "Réduite", "Allongée", "Sans objet"]), { k: "duree_motif", l: "Motif, si la durée change" },
      ] },
      { titre: "Besoins particuliers et situation de handicap", role: "proprev", blocs: [
        { p: "N'écrivez jamais de diagnostic médical : seulement les besoins et les aménagements." },
        choix("besoin", "RQTH ou besoin signalé", ["Non", "Oui", "Demande en cours"]), { k: "besoins", l: "Besoins identifiés", type: "long", si: ["besoin", "Oui"] },
        { k: "amenagements", l: "Aménagements de la formation", type: "cases", options: ["Rythme, pauses", "Supports adaptés", "Place en salle", "Aide humaine", "Accès aux locaux", "Aménagement de l'examen", "Autre"] }, { k: "partenaires", l: "Partenaires sollicités" },
      ] },
    ],
  },
  remise_supports: {
    nom: "Remise des supports de cours", indicateurs: [19], famille: "Pendant la formation", quand: "Au début de chaque module, ou une fois par bloc", pour: "apprenant", signent: ["apprenant"],
    sections: [
      entete(POUR_APPRENANT),
      { titre: "Supports remis", role: "proprev", blocs: [{ lignes: "supports", l: "Supports", colonnes: ["Module", "Support de cours", "Remis le"], n: 8 }, choix("forme", "Forme", ["Papier", "Numérique", "Les deux"])] },
      { titre: "", blocs: [{ p: "Je reconnais avoir reçu les supports de cours listés ci-dessus. Une version adaptée (caractères agrandis, version numérique) est remise sur demande au référent handicap : {ref_handicap}." }] },
    ],
  },
  atelier: {
    nom: "Participation à un atelier citoyen ou de prévention", indicateurs: [14, 15], famille: "Pendant la formation", quand: "Le jour de l'atelier", pour: "apprenant", signent: ["apprenant", "formateur"], minutes: 2,
    sections: [
      { titre: "", blocs: [POUR_APPRENANT, { info: [["Intervenant", "{formateur}"]] }, { p: "Cette fiche s'ajoute à l'émargement de la demi-journée, elle ne le remplace pas." }] },
      { titre: "L'atelier", role: "apprenant", blocs: [
        choix("atelier", "Atelier suivi", ["Droits et devoirs, aides possibles", "Usage responsable du numérique", "Prévenir le harcèlement, le sexisme et les discriminations", "Égalité entre les femmes et les hommes, mixité des métiers", "Engagement citoyen", "Projet professionnel", "Santé et sécurité", "Autre"]),
        { k: "autre", l: "Si autre, lequel", si: ["atelier", "Autre"] }, { k: "date", l: "Date de l'atelier", type: "date", requis: true }, ouvert("retenu", "Ce que je retiens", true), choix("avis", "Cet atelier m'a été utile", ["Oui", "En partie", "Non"]),
      ] },
    ],
  },
  missions: {
    nom: "Missions confiées en entreprise", indicateurs: [13], famille: "Pendant la formation", quand: "Au début du contrat", pour: "apprenant", signent: ["apprenant", "entreprise", "proprev"], minutes: 10, alternance: true, parcours: { base: "debut", jours: 7 },
    sections: [
      entete(POUR_APPRENTI),
      { titre: "Compétences visées par la formation", blocs: [{ grille: "visees", options: [], lignes: "blocs", facultatif: true }] },
      { titre: "Missions retenues par l'entreprise", role: "entreprise", blocs: [ouvert("court", "Court terme : le premier mois", true), ouvert("moyen", "Moyen terme : missions en lien avec chaque bloc", true), ouvert("long", "Long terme : ce que l'apprenti saura faire seul à la fin du contrat", true), choix("visite", "La visite d'information et de prévention (médecine du travail) est", ["Faite", "Programmée", "À organiser"]), ouvert("securite", "Consignes de sécurité et équipements remis")] },
    ],
  },
  bilan_bloc: {
    nom: "Bilan à trois et fiche de liaison de fin de bloc", indicateurs: [10, 11, 13], famille: "Pendant la formation", quand: "À la fin de chaque bloc", pour: "apprenant", parBloc: true, signent: ["apprenant", "entreprise", "proprev"], minutes: 10,
    sections: [
      { titre: "", blocs: [POUR_APPRENTI, { info: [["Bloc", "{bloc}"]] }] },
      { titre: "Partie de l'apprenti", role: "apprenant", blocs: [ouvert("appris", "Ce que j'ai appris au centre et appliqué en entreprise", true), ouvert("difficultes", "Mes difficultés"), ouvert("projet", "Mon projet professionnel : où j'en suis")] },
      { titre: "Partie du maître d'apprentissage", role: "entreprise", blocs: [{ grille: "appreciation", l: "Appréciation en entreprise", options: ACQUIS, lignes: "bloc" }, ouvert("missions", "Missions réalisées", true), ouvert("avis", "Votre avis sur la progression et l'assiduité", true)] },
      { titre: "Partie du référent", role: "proprev", blocs: [{ k: "date", l: "Date du bilan", type: "date", requis: true }, choix("ecf", "Évaluation de fin de bloc", ["Réussie", "À reprendre"]), ouvert("ajustements", "Ajustements pour la suite : missions, rythme, remédiation", true)] },
    ],
  },
  navette: {
    nom: "Fiche navette centre et entreprise", indicateurs: [12, 13], famille: "Pendant la formation", quand: "En plus de la fiche de liaison de fin de bloc, chaque mois ou tous les deux mois si la session le demande", pour: "apprenant", siSignal: true, minutes: 3,
    sections: [
      entete({ info: [["Période", "{periode}"], ["Alternant(e)", "{apprenant}"], ["Entreprise", "{entreprise}"], ["Maître d'apprentissage ou tuteur", "{tuteur}"], ["Formation", "{formation}"]] }),
      { titre: "Partie de l'alternant(e)", role: "apprenant", blocs: [
        { p: "Vos réponses sont lues par le centre. Elles ne sont pas envoyées à votre entreprise." },
        ouvert("missions", "Ce que j'ai fait en entreprise", true), ouvert("lien", "Ce que j'ai appris au centre et utilisé en entreprise", true),
        { grille: "mois", l: "Comment ça se passe", options: ["Oui", "En partie", "Non"], lignes: ["Mes missions ont un lien avec ma formation", "Mon maître d'apprentissage ou tuteur prend du temps avec moi", "Mes horaires respectent mon contrat et mes jours au centre", "Je me sens bien dans l'entreprise"] },
        ouvert("difficultes", "Une difficulté ? (travail, cours, transport, logement…) Laissez vide s'il n'y en a pas"), choix("rappel", "Voulez-vous que le centre vous appelle ?", ["Non", "Oui"]),
        { p: "Danger, violence ou harcèlement : n'attendez pas, prévenez {ref_peda}." },
      ] },
      { titre: "Partie du maître d'apprentissage ou du tuteur", role: "entreprise", blocs: [
        ouvert("missions", "Missions confiées", true), choix("progression", "Progression", ["Progresse bien", "Progresse lentement", "Ne progresse pas"]),
        { grille: "comportement", l: "Au travail", options: ["Insuffisant", "À améliorer", "Bien", "Très bien"], lignes: ["Autonomie", "Sens des responsabilités", "Motivation et implication", "Rigueur et qualité du travail", "Intégration à l'équipe", "Prise en compte des conseils", "Contact avec les clients et présentation", "Ponctualité"] },
        choix("absences", "Absences en entreprise", ["Aucune", "Oui, justifiées", "Oui, non justifiées"]), ouvert("suite", "Missions prévues ensuite, ou un point à revoir au centre"),
        ouvert("difficultes", "Une difficulté ? Laissez vide s'il n'y en a pas"), choix("rappel", "Voulez-vous que le centre vous appelle ?", ["Non", "Oui"]),
      ] },
      { titre: "Suite donnée par le centre", role: "proprev", blocs: [{ k: "lu_par", l: "Lu par (prénom et nom)", requis: true }, { k: "lu_le", l: "Lu le", type: "date", requis: true }, ouvert("action", "Ce qui a été fait : appel, entretien, ajustement des missions ou des cours", true)] },
    ],
  },
  evaluation: {
    nom: "Évaluation des acquis", indicateurs: [11], famille: "Pendant la formation", quand: "À la fin d'un bloc ou de la formation", pour: "apprenant", signent: ["formateur", "apprenant"], minutes: 10,
    sections: [
      entete(POUR_APPRENANT),
      { titre: "Évaluation par le formateur", role: "formateur", blocs: [{ k: "date", l: "Date", type: "date", requis: true }, { k: "modalite", l: "Comment les acquis ont été évalués (mise en situation, questionnaire, production…)", type: "long", requis: true }, { grille: "acquis", options: ACQUIS, lignes: "competences" }, ouvert("remediation", "Points à reprendre et remédiation"), choix("resultat", "Résultat", ["Objectifs atteints", "Partiellement atteints", "Non atteints"])] },
    ],
  },
  entretien: {
    nom: "Compte rendu d'entretien ou de point de suivi", indicateurs: [10, 12, 14], famille: "Pendant la formation", quand: "À chaque entretien, visite ou appel de suivi", pour: "apprenant", signent: ["proprev"],
    sections: [
      entete(POUR_APPRENTI),
      { titre: "Entretien", role: "proprev", blocs: [
        { k: "date", l: "Date", type: "date", requis: true }, choix("type", "Type", ["Entretien individuel", "Point avec le maître d'apprentissage", "Visite en entreprise", "Appel", "Rencontre à trois"]), { k: "avec", l: "Avec qui", requis: true },
        ouvert("constats", "Objet et constats", true), { k: "besoins", l: "Besoins repérés", type: "cases", options: ["Aucun", "Pédagogie", "Entreprise", "Logement", "Transport ou permis", "Ressources", "Santé", "Projet professionnel"], requis: true },
        ouvert("suite", "Décisions, aide apportée, partenaire vers qui orienter, suite prévue", true),
      ] },
    ],
  },
  alerte: {
    nom: "Alerte, risque de rupture et plan d'action", indicateurs: [12, 14], famille: "Pendant la formation", quand: "Dès le premier signal : absence, conflit, envie d'arrêter", pour: "apprenant", signent: ["proprev"],
    sections: [
      { titre: "", blocs: [POUR_APPRENTI, { tab: [["Niveau", "Action", "Délai"], ["1. Relance", "Appel ou message, information de l'employeur, justificatif", "Le jour même"], ["2. Entretien", "Entretien individuel, point avec le maître d'apprentissage, remédiation", "Sous 1 semaine"], ["3. Risque de rupture", "Rencontre à trois, plan d'action écrit, partenaires, médiation", "Sous 1 semaine, puis chaque semaine"]] }] },
      { titre: "Signal et réponse", role: "proprev", blocs: [
        { k: "date", l: "Date du signal", type: "date", requis: true }, { k: "signal", l: "Signal", type: "cases", options: ["Absence ou retard", "Difficulté pédagogique", "Difficulté en entreprise", "Difficulté personnelle ou matérielle", "Motivation", "Violence, harcèlement ou discrimination"], requis: true },
        choix("niveau", "Niveau de réponse", ["1", "2", "3"]), ouvert("faits", "Faits constatés", true), ouvert("actions", "Actions menées, avec leurs dates", true), { k: "prevenus", l: "Personnes et services prévenus", requis: true }, ouvert("suite", "Suite et résultat"),
        { p: "En cas de violence, de harcèlement ou de discrimination : agir sans délai, protéger la personne, prévenir selon le cas l'employeur, le médecin du travail, l'inspection du travail ou le procureur." },
      ] },
    ],
  },
  examen: {
    nom: "Information du candidat sur l'examen", indicateurs: [16], famille: "Pendant la formation", quand: "Avant l'inscription à l'examen", pour: "apprenant", signent: ["apprenant"], minutes: 5,
    sections: [
      { titre: "", blocs: [POUR_APPRENANT, { info: [["Examen", "{examen}"]] }, { ul: ["Vous recevrez une convocation avec la date, l'heure et le lieu.", "Apportez votre convocation, une pièce d'identité et les dossiers demandés par le certificateur.", "Le jury prend en compte vos épreuves, votre dossier et les résultats de vos évaluations en cours de formation.", "Chaque bloc validé est acquis ; un bloc non validé peut être repassé.", "Situation de handicap : un aménagement des épreuves se demande avant l'inscription, auprès de {ref_handicap}."] }] },
      { titre: "Vos réponses", role: "apprenant", blocs: [choix("compris", "J'ai compris le déroulement de l'examen"), choix("amenagement", "J'ai besoin d'un aménagement des épreuves"), ouvert("questions", "Mes questions")] },
    ],
  },
  convocation_examen: {
    nom: "Convocation à l'examen", indicateurs: [16], famille: "Pendant la formation", quand: "15 jours avant l'examen", pour: "apprenant", remise: ["apprenant"],
    sections: [
      { titre: "", blocs: [{ info: [["Pour", "{apprenant}"], ["Employeur", "{entreprise}"]] }, { p: "Madame, Monsieur, vous êtes convoqué(e) à l'examen de la formation « {formation} »." }] },
      { titre: "Votre examen", blocs: [{ info: [["Date", "{examen_date}"], ["Heure", "{examen_heure}"], ["Lieu", "{examen_lieu}"]] }, { ul: ["Arrivez 15 minutes avant l'heure indiquée.", "Apportez cette convocation, une pièce d'identité en cours de validité et les dossiers demandés par le certificateur.", "Retard ou empêchement : prévenez-nous tout de suite."] }] },
      { titre: "Vos contacts", blocs: [{ info: [["Référent pédagogique", "{ref_peda}"], ["Référent administratif", "{ref_admin}"], ["Référent handicap", "{ref_handicap}"]] }, { p: "Un aménagement des épreuves a été demandé ? Vérifiez avec le référent handicap qu'il est bien accordé." }] },
    ],
  },
  // ---------- Avis et insertion ----------
  avis_entree: {
    nom: "Questionnaire d'intégration", indicateurs: [30, 12], famille: "Avis et insertion", quand: "1 mois après l'entrée, hors apprentissage", pour: "apprenant", satisfaction: true, minutes: 5,
    sections: [entete(POUR_APPRENANT), questionnaire("apprenant", [
      ...notes(["L'accueil au centre et les informations reçues", "Le centre a respecté ce qui était annoncé", "Le rythme et les horaires", "Les cours et les supports", "Je sais à qui m'adresser en cas de difficulté", "Ma satisfaction globale sur ce premier mois"]),
      ouvert("bien", "Ce qui se passe bien"), ouvert("difficulte", "Une difficulté dont vous voulez parler (le référent vous recontacte)"),
    ])],
  },
  avis_integration: {
    nom: "Questionnaire d'intégration de l'apprenti", indicateurs: [30, 12], famille: "Avis et insertion", quand: "1 mois après l'entrée", pour: "apprenant", satisfaction: true, minutes: 5, alternance: true, parcours: { base: "debut", jours: 30 },
    sections: [entete(POUR_APPRENANT), questionnaire("apprenant", [
      { grille: "situation", l: "Votre situation", options: ETAT, lignes: ["J'ai reçu mon contrat d'apprentissage signé", "J'ai reçu mon premier salaire", "J'ai passé la visite de la médecine du travail ou elle est programmée", "Mes horaires en entreprise respectent le contrat et le temps au centre", "Je connais les aides auxquelles j'ai droit (permis, logement, transport)"] },
      ...notes(["L'accueil au centre et les informations reçues", "Le centre a respecté ce qui était annoncé", "L'accueil dans l'entreprise et la disponibilité du maître d'apprentissage", "Le lien entre mes missions et la formation", "Le rythme de l'alternance", "Je connais mes droits et devoirs et à qui m'adresser", "Ma satisfaction globale sur ce premier mois"]),
      ouvert("bien", "Ce qui se passe bien"), ouvert("difficulte", "Une difficulté dont vous voulez parler (le référent vous recontacte)"),
    ])],
  },
  avis_bloc: {
    nom: "Questionnaire de fin de bloc", indicateurs: [30], famille: "Avis et insertion", quand: "À la fin de chaque bloc", pour: "apprenant", parBloc: true, satisfaction: true, minutes: 5,
    sections: [{ titre: "", blocs: [POUR_APPRENANT, { info: [["Bloc", "{bloc}"]] }] }, questionnaire("apprenant", [
      ...notes(["Les objectifs du bloc ont été présentés au début", "Les contenus correspondent aux compétences visées", "Je me sens capable d'utiliser ces compétences en entreprise", "Les méthodes, les exercices et les supports", "Le rythme et la durée du bloc", "Les mises en situation et les retours sur mes progrès", "Le lien entre ce bloc et mes missions en entreprise", "Ma satisfaction globale sur ce bloc"]),
      ouvert("aide", "Ce qui m'a le plus aidé"), ouvert("changer", "Ce qu'il faudrait changer"), ouvert("besoins", "Mes besoins pour la suite"),
    ])],
  },
  enseignements: {
    nom: "Évaluation des contenus et des enseignements par les apprentis", indicateurs: [33], famille: "Avis et insertion", quand: "À la fin de chaque bloc, séparément du questionnaire de satisfaction", pour: "apprenant", parBloc: true, minutes: 5, satisfaction: true, alternance: true,
    sections: [{ titre: "", blocs: [POUR_APPRENANT, { info: [["Bloc", "{bloc}"]] }, { p: "Cette évaluation porte seulement sur ce qui est enseigné et sur la façon de l'enseigner. Les résultats sont partagés avec l'équipe pédagogique pour améliorer les cours." }] }, questionnaire("apprenant", [
      { p: "1 = pas du tout d'accord, 2 = plutôt pas d'accord, 3 = plutôt d'accord, 4 = tout à fait d'accord." },
      { grille: "notes", options: NOTE, lignes: ["Les contenus sont à jour et proches du métier", "Le niveau est adapté", "Les explications sont claires", "Les exercices m'aident à apprendre", "Le temps donné à chaque sujet est suffisant", "Les supports sont utiles après le cours", "Les évaluations correspondent à ce qui a été enseigné"] },
      ouvert("garder", "Un contenu ou une méthode à garder"), ouvert("revoir", "Un contenu ou une méthode à revoir, et pourquoi", true),
    ])],
  },
  avis_fin: {
    nom: "Questionnaire de fin de formation", indicateurs: [30], famille: "Avis et insertion", quand: "Le dernier jour", pour: "apprenant", satisfaction: true, minutes: 5, parcours: { base: "fin", jours: 0 },
    sections: [entete(POUR_APPRENANT), questionnaire("apprenant", [
      ...notes(["Les informations reçues avant et pendant la formation", "L'accueil et l'accompagnement par l'équipe", "La formation a atteint les objectifs annoncés", "Les méthodes et les supports", "Le lien avec mon métier ou mon entreprise", "La préparation à l'examen, s'il y en a un", "Les locaux et le matériel", "Je recommanderais cette formation", "Ma satisfaction globale"]),
      ouvert("aide", "Ce qui vous a le plus aidé"), ouvert("ameliorer", "Ce qu'il faudrait améliorer"),
    ])],
  },
  avis_froid: {
    nom: "Enquête de devenir et évaluation à froid", indicateurs: [2, 29, 30], famille: "Avis et insertion", quand: "6 mois après la fin", pour: "apprenant", minutes: 3, parcours: { base: "fin", jours: 182 },
    sections: [entete(POUR_APPRENANT), questionnaire("apprenant", [
      choix("situation", "Votre situation aujourd'hui", ["En emploi dans le métier visé", "En emploi dans un autre métier", "En poursuite d'études ou en formation", "En recherche d'emploi", "Autre"]), choix("certification", "Avez-vous obtenu la certification ?", ["Oui, en totalité", "En partie", "Non", "Sans objet"]),
      { k: "emploi", l: "Votre poste et votre employeur, si vous le souhaitez" }, choix("utile", "Utilisez-vous ce que vous avez appris ?", ["Tous les jours", "Parfois", "Rarement", "Jamais"]), ouvert("besoin", "Un besoin de formation ou d'accompagnement ?"),
    ])],
  },
  avis_entreprise_integration: {
    nom: "Questionnaire d'intégration, côté entreprise", indicateurs: [30, 13], famille: "Avis et insertion", quand: "1 mois après l'entrée", pour: "apprenant", satisfaction: true, minutes: 5, alternance: true, parcours: { base: "debut", jours: 30 },
    sections: [entete(POUR_APPRENTI), questionnaire("entreprise", [
      { grille: "situation", l: "Votre situation", options: ETAT, lignes: ["Le livret d'apprentissage a été reçu", "La visite de la médecine du travail est faite ou programmée", "Les missions sont définies en lien avec le programme"] },
      ...notes(["Les informations reçues sur la formation, le calendrier et les contacts", "L'intégration de l'apprenti dans l'entreprise", "L'assiduité et la ponctualité de l'apprenti", "L'aide du centre pour les démarches", "Votre satisfaction globale sur ce premier mois"]),
      ouvert("bien", "Ce qui se passe bien"), ouvert("difficulte", "Une difficulté à signaler (le référent vous recontacte)"),
    ])],
  },
  avis_entreprise: {
    nom: "Questionnaire de l'entreprise, bilan ou fin de formation", indicateurs: [30], famille: "Avis et insertion", quand: "Au premier bilan, puis en fin de formation", pour: "apprenant", satisfaction: true, minutes: 5, parcours: { base: "fin", jours: 0 },
    sections: [entete({ info: [["Entreprise", "{entreprise}"], ["Apprenant", "{apprenant}"], ["Formation", "{formation}"], ["Session", "du {debut} au {fin}"]] }), questionnaire("entreprise", [
      ...notes(["Le lien avec le centre de formation", "L'adéquation de la formation avec le poste", "La progression de la personne formée", "La réactivité du centre en cas de difficulté", "La satisfaction globale"]),
      ouvert("forts", "Points forts"), ouvert("ameliorer", "Ce qu'il faudrait améliorer"), ouvert("besoins", "Vos besoins en compétences et futurs recrutements"),
    ])],
  },
  avis_formateur: {
    nom: "Compte rendu du formateur", indicateurs: [30, 18], famille: "Avis et insertion", quand: "À la fin de chaque bloc et de la session", pour: "formateur", signent: ["formateur"], minutes: 10, parcours: { base: "fin", jours: 0 },
    sections: [entete({ info: [["Formateur", "{formateur}"], ["Formation", "{formation}"], ["Session", "du {debut} au {fin}"]] }), questionnaire("formateur", [
      { k: "periode", l: "Bloc ou période concernée", requis: true }, ouvert("objectifs", "Objectifs atteints ? Écarts avec le déroulé", true), ouvert("methodes", "Méthodes et supports : ce qui a fonctionné, ce qui est à revoir", true), ouvert("apprenants", "Motivation, assiduité et progression", true),
      ouvert("organisation", "Organisation, salle et matériel"), ouvert("relations", "Relations avec l'équipe et les entreprises"), ouvert("ameliorations", "Améliorations proposées"),
    ])],
  },
  avis_financeur: {
    nom: "Questionnaire du financeur", indicateurs: [30], famille: "Avis et insertion", quand: "Une fois par an", pour: "aucun", satisfaction: true, minutes: 3,
    sections: [questionnaire("financeur", [
      { k: "organisme", l: "Votre organisme", requis: true }, ...notes(["La qualité des échanges avec {organisme}", "Les délais de transmission des documents", "La conformité des documents transmis", "La satisfaction globale"]), ouvert("observations", "Vos observations"), ouvert("ameliorer", "Ce qu'il faudrait améliorer"),
    ])],
  },
  attestation: {
    nom: "Attestation de fin de formation", indicateurs: [11], famille: "Avis et insertion", quand: "À la fin de la formation", pour: "apprenant", signent: ["proprev"], remise: ["apprenant"], parcours: { base: "fin", jours: 0 },
    sections: [
      { titre: "", blocs: [{ p: "{organisme} atteste que la personne ci-dessous a suivi la formation indiquée." }, POUR_APPRENANT, { info: [["Lieu", "{lieu}"], ["Objectifs", "{objectifs}"]] }] },
      { titre: "Réalisation et résultats", role: "proprev", blocs: [{ k: "heures", l: "Heures réellement suivies (d'après l'émargement)", type: "nombre", requis: true }, choix("resultat", "Résultat de l'évaluation des acquis", ["Acquis", "Partiellement acquis", "Non acquis"]), ouvert("detail", "Précisions (compétences acquises, points à renforcer)")] },
    ],
  },
  // ---------- Équipe et formateurs ----------
  handicap: {
    nom: "Sensibilisation à l'accueil des personnes en situation de handicap", indicateurs: [21, 22, 26], famille: "Équipe et formateurs", quand: "Avant la première intervention, puis chaque année", pour: "formateur", signent: ["formateur", "proprev"], minutes: 10,
    sections: [
      { titre: "Repérer un besoin", blocs: [{ ul: ["Un handicap n'est pas toujours visible : troubles « dys », handicap psychique, maladie chronique, déficience auditive ou visuelle légère, fatigue importante.", "Signes à observer : difficultés répétées à lire ou à écrire, lenteur inhabituelle, absences pour soins, isolement, fatigue.", "La personne n'a pas l'obligation de déclarer son handicap. On ne pose pas de diagnostic : on propose un échange avec le référent handicap."] }] },
      { titre: "Que faire si un besoin apparaît", blocs: [{ ul: ["Prévenir le jour même, en confidentialité : {ref_handicap}.", "Le référent rencontre la personne, analyse le besoin et décide avec elle des adaptations.", "Le formateur applique les adaptations et signale si elles fonctionnent ou non."] }] },
      { titre: "Adaptations possibles et partenaires", blocs: [{ tab: [["Besoin", "Exemples"], ["Lecture, écriture, attention", "Consignes courtes et écrites, police plus grande, supports numériques, temps supplémentaire, pauses"], ["Fatigue, maladie", "Pauses plus fréquentes, rythme aménagé, rattrapage"], ["Audition, vision", "Place adaptée, supports écrits complets, documents agrandis"], ["Mobilité", "Salle accessible, poste adapté"]] }, { p: "Partenaires : Agefiph et sa Ressource Handicap Formation, Cap emploi, MDPH. Un aménagement des épreuves se demande au centre d'examen bien avant la session, avec un justificatif." }] },
      { titre: "Attestation", role: "formateur", blocs: [{ k: "date", l: "Date de la sensibilisation", type: "date", requis: true }, ouvert("retenu", "Ce que vous retenez, une adaptation que vous pouvez mettre en place", true)] },
    ],
  },
  egalite: {
    nom: "Sensibilisation à l'égalité et à la prévention des violences et du harcèlement", indicateurs: [12, 14, 22], famille: "Équipe et formateurs", quand: "Avant la première intervention, puis chaque année", pour: "formateur", signent: ["formateur", "proprev"], minutes: 10,
    sections: [
      { titre: "Égalité et mixité des métiers", blocs: [{ ul: ["Présenter tous les métiers sans stéréotype, avec des exemples variés.", "Mêmes missions, mêmes exigences, même évaluation, quel que soit le sexe ; pas de remarque sur l'apparence ou la vie privée."] }] },
      { titre: "Ce que la loi interdit", blocs: [{ tab: [["Situation", "Ce que c'est"], ["Agissement sexiste", "Tout agissement lié au sexe d'une personne qui porte atteinte à sa dignité ou crée un environnement hostile ou humiliant (Code du travail, L. 1142-2-1)"], ["Harcèlement sexuel", "Propos ou comportements à connotation sexuelle ou sexiste répétés, ou une seule pression grave (Code du travail, L. 1153-1)"], ["Discrimination", "Traitement moins favorable en raison du sexe, de l'origine, du handicap, de l'âge, des convictions… (Code du travail, L. 1132-1)"]] }] },
      { titre: "Que faire", blocs: [{ ul: ["Écouter la personne, ne pas minimiser, noter les faits : dates, propos, témoins.", "Prévenir sans attendre : {ref_peda}.", "En entreprise, l'employeur doit faire cesser les faits ; la personne peut aussi s'adresser au médecin du travail ou à l'inspection du travail.", "Défenseur des droits : defenseurdesdroits.fr ; 3919 pour les violences faites aux femmes ; urgence : 17 ou 112."] }] },
      { titre: "Attestation", role: "formateur", blocs: [{ k: "date", l: "Date de la sensibilisation", type: "date", requis: true }, ouvert("retenu", "Ce que vous retenez", true)] },
    ],
  },
  egalite_entreprise: {
    nom: "Sensibilisation du maître d'apprentissage : égalité, prévention des violences", indicateurs: [12, 13, 14, 15], famille: "Équipe et formateurs", quand: "Au début du contrat", pour: "apprenant", signent: ["entreprise", "proprev"], minutes: 5, alternance: true,
    sections: [
      entete(POUR_APPRENTI),
      { titre: "Égalité et mixité des métiers", blocs: [{ ul: ["Mêmes missions, mêmes exigences, même évaluation, quel que soit le sexe ; pas de remarque sur l'apparence ou la vie privée.", "Présenter tous les métiers de l'entreprise sans stéréotype."] }] },
      { titre: "Ce que la loi interdit", blocs: [{ ul: ["L'agissement sexiste : tout agissement lié au sexe d'une personne qui porte atteinte à sa dignité (Code du travail, L. 1142-2-1).", "Le harcèlement sexuel : propos ou comportements à connotation sexuelle ou sexiste répétés, ou une seule pression grave (L. 1153-1).", "La discrimination : traiter une personne moins favorablement en raison du sexe, de l'origine, du handicap, de l'âge, des convictions… (L. 1132-1)."] }] },
      { titre: "Que faire", blocs: [{ ul: ["Écouter la personne, ne pas minimiser, noter les faits : dates, propos, témoins.", "Prévenir sans attendre le centre : {ref_peda}.", "L'employeur doit faire cesser les faits. L'apprenti peut aussi s'adresser au médecin du travail ou à l'inspection du travail.", "Défenseur des droits : defenseurdesdroits.fr ; 3919 pour les violences faites aux femmes ; urgence : 17 ou 112."] }] },
      { titre: "Attestation", role: "entreprise", blocs: [{ k: "lu", l: "J'ai lu cette fiche et j'ai pu poser mes questions au centre", type: "cases", options: ["Oui"], requis: true }, ouvert("questions", "Vos questions ou remarques")] },
    ],
  },
  competences_formateur: {
    nom: "Vérification des compétences d'un formateur", indicateurs: [21, 27], famille: "Équipe et formateurs", quand: "Avant la première intervention", pour: "formateur", signent: ["proprev", "formateur"],
    sections: [
      entete({ info: [["Formateur", "{formateur}"], ["Formation", "{formation}"]] }),
      { titre: "Compétences et pièces vérifiées", role: "proprev", blocs: [
        { grille: "pieces", l: "Compétence ou pièce", options: ["Oui", "Non", "Sans objet"], lignes: ["Titre ou diplôme dans le domaine enseigné (original vu)", "Expérience de formateur ou expérience du métier", "Maîtrise du référentiel de la certification", "Conception, animation et accompagnement individualisé", "Outils numériques de formation", "Déclaration d'activité et SIRET (prestataire)", "Assurance responsabilité civile professionnelle en cours de validité", "Accueil d'une personne en situation de handicap"] },
        ouvert("preuves", "Preuves vues, avec leurs dates", true), { k: "date", l: "Date de l'entretien", type: "date", requis: true }, { k: "mene_par", l: "Entretien mené par", requis: true },
        choix("avis", "Avis", ["Compétences vérifiées, intervenant retenu", "Retenu, pièce à fournir", "Non retenu"]), { k: "manque", l: "Pièce à fournir et date limite", si: ["avis", "Retenu, pièce à fournir"] },
      ] },
    ],
  },
  fiche_poste: {
    nom: "Fiche de poste", indicateurs: [18, 21], famille: "Équipe et formateurs", quand: "À l'arrivée, puis à chaque changement de mission", pour: "aucun", membres: true, quiSigne: "Titulaire du poste, qui signe", signent: ["proprev"],
    sections: [{ titre: "Poste", role: "proprev", blocs: [
      { k: "titulaire", l: "Titulaire", requis: true }, { k: "intitule", l: "Intitulé du poste", requis: true }, choix("statut", "Statut", ["Salarié", "Dirigeant", "Sous-traitant"]), { k: "relations", l: "Travaille avec, et sous la responsabilité de", requis: true }, { k: "lieu", l: "Lieu et rythme", requis: true },
      ouvert("mission", "Mission", true), ouvert("activites", "Activités principales", true), ouvert("associees", "Activités associées"), ouvert("competences", "Compétences et connaissances demandées", true),
    ] }],
  },
  sous_traitance: {
    nom: "Convention de sous-traitance avec un formateur", indicateurs: [18, 27], famille: "Équipe et formateurs", quand: "Avant la première intervention", pour: "formateur", signent: ["formateur", "proprev"],
    sections: [
      { titre: "Entre les soussignés", blocs: [{ p: "{organisme}, {organisme_adresse}, SIRET {siret}, déclaration d'activité n° {nda}, représenté par {signataire}, ci-après « l'organisme »," }, { p: "et {formateur}, SIRET {formateur_siret}, déclaration d'activité n° {formateur_nda}, ci-après « le sous-traitant »." }] },
      { titre: "Article 1. Objet, durée et lieu", blocs: [{ p: "L'organisme confie au sous-traitant l'animation de séances de la formation « {formation} », du {debut} au {fin}, {horaires}, à l'adresse suivante : {lieu}, selon le planning transmis." }] },
      { titre: "Article 2. Engagements du sous-traitant", blocs: [{ ul: ["Animer personnellement les séances, dans le respect du déroulé, des objectifs et des méthodes de l'organisme, en les adaptant à chaque apprenant.", "Faire signer l'émargement à chaque demi-journée et le signer.", "Réaliser les évaluations prévues et transmettre les résultats.", "Signaler sans délai toute absence, difficulté, réclamation ou incident.", "Participer aux réunions de coordination et aux bilans.", "Respecter le référentiel national qualité (Qualiopi) pour la mission confiée, le règlement intérieur et les règles de santé et de sécurité.", "Fournir avant la mission et tenir à jour : CV, diplômes, avis SIRET, déclaration d'activité, attestation d'assurance responsabilité civile professionnelle en cours de validité.", "Ne pas sous-traiter à son tour la mission."] }] },
      { titre: "Article 3. Engagements de l'organisme", blocs: [{ ul: ["Transmettre le programme, le déroulé, les supports, les grilles d'évaluation et le calendrier avant chaque bloc.", "Mettre à disposition la salle et le matériel.", "Assurer la gestion administrative et le lien avec les apprenants et les entreprises.", "Prévenir au moins 2 jours à l'avance en cas d'annulation ou de report."] }] },
      { titre: "Article 4. Conditions financières", role: "proprev", blocs: [{ k: "prix", l: "Prix (ex. 35 € HT par heure réalisée)", requis: true }, { k: "paiement", l: "Facturation et paiement (ex. facture mensuelle, paiement à réception)", requis: true }] },
      { titre: "Article 5. Indépendance, confidentialité, données personnelles", blocs: [{ p: "La présente convention ne crée aucun lien de subordination. Chaque partie reste propriétaire de ses supports. Le sous-traitant garde confidentielles les informations sur les apprenants et les entreprises et traite les données personnelles uniquement pour la mission, dans le respect du RGPD." }] },
      { titre: "Article 6. Fin et litiges", blocs: [{ p: "La convention prend effet à la dernière signature et s'applique jusqu'au {fin}. Chaque partie peut y mettre fin par écrit avec un préavis de 15 jours, ou sans préavis en cas de manquement grave. Les parties recherchent d'abord une solution amiable ; à défaut, le litige est porté devant les tribunaux compétents de {tribunal}." }] },
    ],
  },
  avenant_sous_traitance: {
    nom: "Avenant à la convention de sous-traitance", indicateurs: [27], famille: "Équipe et formateurs", quand: "Quand les missions, la durée ou les exigences changent", pour: "formateur", signent: ["formateur", "proprev"],
    sections: [
      { titre: "Entre les soussignés", blocs: [{ p: "{organisme}, {organisme_adresse}, SIRET {siret}, déclaration d'activité n° {nda}, représenté par {signataire}, ci-après « l'organisme »," }, { p: "et {formateur}, SIRET {formateur_siret}, déclaration d'activité n° {formateur_nda}, ci-après « le sous-traitant »." }] },
      { titre: "Article 1. Convention modifiée et conditions", role: "proprev", blocs: [{ k: "convention", l: "Convention de sous-traitance signée le", type: "date", requis: true }, ouvert("missions", "Missions et contenu confiés", true), { k: "duree", l: "Durée confiée (heures au plus)", requis: true }, { k: "periode", l: "Période", requis: true }, { k: "montant", l: "Montant (ex. 35 € HT par heure réalisée, plafond)", requis: true }, ouvert("autres", "Autres changements")] },
      { titre: "Article 2. Respect du référentiel national qualité", blocs: [{ ul: ["Violences et discriminations : appliquer la procédure et signaler tout fait le jour même.", "Programme et évaluations : suivre le déroulé et les grilles.", "Heures : déclarer toute heure non réalisée le jour même.", "Observations de séance et points de suivi : y participer.", "Compétences : suivre et justifier sa formation continue, une fois par an.", "Handicap : appliquer les adaptations décidées.", "Évaluation des enseignements : prendre connaissance des résultats et proposer des améliorations."] }] },
      { titre: "Article 3. Documents à jour", blocs: [{ p: "Le sous-traitant remet, avant la signature puis à chaque échéance, une attestation d'assurance responsabilité civile professionnelle en cours de validité. À défaut, l'organisme peut suspendre la mission. Le sous-traitant ne peut pas confier la mission à un tiers." }] },
      { titre: "Article 4. Prise d'effet", blocs: [{ p: "L'avenant prend effet à la dernière signature et s'applique jusqu'à la fin de la convention. Les autres articles de la convention restent inchangés." }] },
    ],
  },
  observation: {
    nom: "Observation d'une séance", indicateurs: [20, 21, 22], famille: "Équipe et formateurs", quand: "Pendant le premier mois, puis selon le calendrier de supervision", pour: "formateur", signent: ["proprev", "formateur"],
    sections: [
      entete({ info: [["Formateur observé", "{formateur}"], ["Formation", "{formation}"]] }),
      { titre: "Séance observée", role: "proprev", blocs: [
        { k: "date", l: "Date de la séance", type: "date", requis: true }, { k: "seance", l: "Séance et module", requis: true }, { k: "observateur", l: "Observateur", requis: true },
        { grille: "criteres", l: "Critère", options: ["Maîtrisé", "Correct", "À améliorer"], lignes: ["L'objectif est annoncé et correspond au déroulé", "Le contenu est exact et conforme au référentiel", "Les méthodes sont variées et adaptées au groupe", "Les apprenants participent et produisent", "Les consignes et le temps sont maîtrisés", "La compréhension est vérifiée, avec remédiation", "Le lien avec l'entreprise est fait", "Les supports validés sont utilisés et accessibles", "Les adaptations décidées sont appliquées", "La posture est respectueuse et sans stéréotype", "L'émargement est signé à la demi-journée"] },
        ouvert("forts", "Points forts", true), ouvert("progres", "Axes de progrès et délai", true), ouvert("retour", "Retour du formateur pendant l'entretien"),
      ] },
    ],
  },
  bilan_formateur: {
    nom: "Bilan du sous-traitant ou du formateur", indicateurs: [21, 27], famille: "Équipe et formateurs", quand: "À la fin de chaque bloc ou une fois par an", pour: "formateur", signent: ["proprev", "formateur"],
    sections: [
      entete({ info: [["Formateur", "{formateur}"], ["Formation", "{formation}"]] }),
      { titre: "Points vérifiés", role: "proprev", blocs: [
        { k: "periode", l: "Période", requis: true }, { grille: "points", options: ["Conforme", "À améliorer"], lignes: ["Pièces administratives à jour (SIRET, NDA, assurance en cours)", "Émargements complets et signés", "Déroulé respecté, supports utilisés", "Évaluations réalisées, remplies et signées", "Signalement des absences, difficultés et réclamations", "Présence aux réunions de coordination", "Appréciation des apprenants sur les séances", "Formation continue de l'année"] },
        ouvert("commentaire", "Commentaires et actions d'amélioration"), choix("decision", "Décision", ["Poursuite de la collaboration", "Poursuite avec actions d'amélioration", "Fin de la collaboration"]),
      ] },
    ],
  },
  entretien_annuel: {
    nom: "Entretien annuel de développement des compétences", indicateurs: [22], famille: "Équipe et formateurs", quand: "En janvier", pour: "formateur", signent: ["formateur", "proprev"], minutes: 10,
    sections: [
      entete({ info: [["Personne", "{formateur}"]] }),
      { titre: "Préparation par la personne", role: "formateur", blocs: [ouvert("bilan", "Bilan de l'année : réussites et difficultés", true), ouvert("suivies", "Formations suivies depuis le dernier entretien", true), ouvert("besoins", "Compétences à renforcer et besoins de formation", true), ouvert("projet", "Projet d'évolution")] },
      { titre: "Conclusion de l'entretien", role: "proprev", blocs: [{ k: "date", l: "Date de l'entretien", type: "date", requis: true }, ouvert("actions", "Actions retenues : formation, échéance, organisme", true), choix("info", "Information CPF, VAE et conseil en évolution professionnelle remise")] },
    ],
  },
  // ---------- Vie de l'organisme ----------
  reunion: {
    nom: "Compte rendu et présence d'une réunion d'équipe", indicateurs: [18, 32], famille: "Vie de l'organisme", quand: "Chaque mois", pour: "aucun", membres: true, quiSigne: "Personnes présentes, qui signent", signent: ["proprev"],
    sections: [{ titre: "Réunion", role: "proprev", blocs: [
      { k: "date", l: "Date", type: "date", requis: true }, choix("type", "Type", ["Coordination pédagogique", "Réunion qualité", "Autre"]), { k: "absents", l: "Personnes excusées ou absentes" }, ouvert("points", "Points abordés", true),
      { lignes: "decisions", l: "Décisions et actions", colonnes: ["Décision ou action", "Responsable", "Échéance"], n: 6 }, { k: "prochaine", l: "Prochaine réunion", type: "date" },
    ] }],
  },
  designation: {
    nom: "Désignation d'un référent", indicateurs: [20, 26], famille: "Vie de l'organisme", quand: "À la prise de fonction, puis à chaque changement", pour: "aucun", membres: true, quiSigne: "Personne désignée, qui signe", signent: ["proprev"],
    sections: [
      { titre: "Décision", role: "proprev", blocs: [
        { k: "personne", l: "Personne désignée", requis: true }, { k: "fonctions", l: "Fonction", type: "cases", options: ["Référent handicap", "Référent mobilité", "Référent signalements (violences, harcèlement, discriminations)", "Suppléant du référent signalements", "Médiateur interne", "Référent pédagogique", "Référent qualité"], requis: true },
        { k: "effet", l: "À partir du", type: "date", requis: true }, ouvert("missions", "Missions", true), { k: "contact", l: "Contact à communiquer aux apprenants", requis: true },
      ] },
      { titre: "", blocs: [{ p: "La personne désignée accepte cette mission et s'engage à la confidentialité." }] },
    ],
  },
  conseil: {
    nom: "Compte rendu et présence du conseil de perfectionnement", indicateurs: [20, 32], famille: "Vie de l'organisme", quand: "Avant l'ouverture d'une formation en apprentissage, puis au moins une fois par an", pour: "aucun", membres: true, quiSigne: "Membres présents, qui signent", signent: ["proprev"],
    sections: [
      { titre: "Réunion", role: "proprev", blocs: [
        { k: "date", l: "Date", type: "date", requis: true }, { k: "horaires", l: "Horaires", requis: true }, { k: "lieu", l: "Lieu", requis: true }, { k: "absents", l: "Membres excusés ou absents" },
        ouvert("pedagogie", "Projet pédagogique et formations", true), ouvert("accueil", "Accueil et accompagnement des apprentis, handicap, mobilité, mixité", true), ouvert("organisation", "Organisation et déroulement des sessions", true), ouvert("entreprises", "Relations avec les entreprises et réalité du marché", true),
        ouvert("formateurs", "Formation des formateurs", true), ouvert("qualite", "Résultats, satisfaction, réclamations, qualité", true),
      ] },
      { titre: "Avis et décisions", role: "proprev", blocs: [ouvert("avis", "Avis du conseil", true), { lignes: "decisions", l: "Décisions et actions", colonnes: ["Décision ou action", "Responsable", "Échéance"], n: 5 }, { k: "prochaine", l: "Prochaine réunion", type: "date" }] },
    ],
  },
  audit_interne: {
    nom: "Audit interne", indicateurs: [32], famille: "Vie de l'organisme", quand: "Une fois par an, et avant chaque audit de certification", pour: "aucun", membres: true, quiSigne: "Auditeur interne, qui signe", signent: ["proprev"],
    sections: [{ titre: "Audit", role: "proprev", blocs: [
      { k: "date", l: "Date de l'audit", type: "date", requis: true }, { k: "auditeur", l: "Auditeur interne", requis: true, aide: "Personne n'audite son propre travail." }, { k: "perimetre", l: "Périmètre", requis: true },
      { grille: "criteres", l: "Critère", options: ["Conforme", "Écart", "Non vu"], lignes: ["1. Information du public (indicateurs 1 à 3)", "2. Objectifs et adaptation (4 à 8)", "3. Accueil, suivi, évaluation (9 à 16)", "4. Moyens et encadrement (17 à 20)", "5. Compétences du personnel (21 et 22)", "6. Environnement professionnel (23 à 29)", "7. Appréciations et amélioration (30 à 33)"] },
      { lignes: "ecarts", l: "Écarts et actions", colonnes: ["Indicateur", "Écart et preuve vue", "Action, responsable", "Délai"], n: 8 }, ouvert("conclusion", "Conclusion", true),
    ] }],
  },
  reclamation: {
    nom: "Fiche de réclamation", indicateurs: [31], famille: "Vie de l'organisme", quand: "Dès qu'une réclamation arrive", pour: "apprenant",
    minutes: 5, remise: ["apprenant"],
    sections: [
      { titre: "La réclamation", role: "apprenant", blocs: [{ k: "date", l: "Date des faits", type: "date", requis: true }, ouvert("objet", "Ce qui vous est dû et que vous n'avez pas reçu, ou le droit à faire respecter", true), ouvert("demande", "Ce que vous demandez", true)] },
      { titre: "Réponse de l'organisme", role: "proprev", blocs: [{ p: "Accusé de réception sous 48 h ouvrées, analyse sous 5 jours, réponse écrite sous 10 jours ouvrés." }, { k: "accuse", l: "Accusé de réception envoyé le", type: "date", requis: true }, ouvert("cause", "Analyse et cause", true), ouvert("reponse", "Réponse et action mise en place", true), { k: "cloture", l: "Clôture le", type: "date", requis: true }, choix("amelioration", "Action d'amélioration à inscrire au plan")] },
      { titre: "En cas de désaccord", blocs: [{ p: "Vous pouvez saisir la direction de {organisme}. Pour un litige lié au contrat d'apprentissage, vous pouvez saisir le médiateur de l'apprentissage de la chambre consulaire compétente." }] },
    ],
  },
  accord_mediation: {
    nom: "Accord de médiation interne", indicateurs: [30, 31], famille: "Vie de l'organisme", quand: "Le jour de la rencontre, si les personnes sont d'accord", pour: "aucun", membres: true, quiSigne: "Personnes en désaccord et médiateur, qui signent", signent: ["proprev"],
    sections: [{ titre: "Accord", role: "proprev", blocs: [
      { p: "Pas de médiation interne pour des violences, un harcèlement ou une discrimination : la procédure de signalement s'applique." },
      { k: "date", l: "Date de la rencontre", type: "date", requis: true }, { k: "mediateur", l: "Médiateur", requis: true }, ouvert("objet", "Objet du désaccord", true), { lignes: "engagements", l: "Engagements de chacun", colonnes: ["Personne", "Engagement", "Pour le"], n: 5 }, { k: "suivi", l: "Point de suivi, un mois après", type: "date", requis: true },
    ] }],
  },
  alea: {
    nom: "Fiche difficulté ou aléa", indicateurs: [31], famille: "Vie de l'organisme", quand: "Le jour même", pour: "aucun", signent: ["proprev"],
    sections: [{ titre: "Difficulté ou aléa", role: "proprev", blocs: [
      { k: "date", l: "Date", type: "date", requis: true }, { k: "constate", l: "Constaté par", requis: true }, choix("type", "Type", ["Difficulté", "Aléa"]), choix("nature", "Nature", ["Humaine", "Technique", "Organisationnelle"]), ouvert("description", "Description", true), ouvert("solution", "Solution immédiate", true),
      { k: "informes", l: "Personnes informées", requis: true }, ouvert("cause", "Cause"), ouvert("amelioration", "Action d'amélioration, si cela peut se reproduire"),
    ] }],
  },
  amelioration: {
    nom: "Synthèse et plan d'amélioration", indicateurs: [32, 33], famille: "Vie de l'organisme", quand: "Après chaque recueil d'avis, au moins une fois par an", pour: "aucun", membres: true, signent: ["proprev"],
    sections: [{ titre: "Synthèse", role: "proprev", blocs: [
      { k: "periode", l: "Période et formations concernées", requis: true }, ouvert("sources", "Sources analysées et taux de retour", true), ouvert("forts", "Points forts", true), ouvert("faibles", "Points à améliorer et causes", true), ouvert("risques", "Risques sur la qualité (absences, compétences, partenariats, heures non réalisées)"),
      { lignes: "actions", l: "Plan d'action", colonnes: ["Action", "Responsable", "Échéance", "Résultat"], n: 6 }, { k: "partage", l: "Partagé avec l'équipe pédagogique le", type: "date" },
    ] }],
  },
  mention: {
    nom: "Mention complémentaire à un document signé", indicateurs: [], famille: "Vie de l'organisme", quand: "Quand un document déjà signé est incomplet : on le complète, on ne le modifie jamais", pour: "apprenant", signent: ["proprev"],
    sections: [entete(POUR_APPRENANT), { titre: "Mention", role: "proprev", blocs: [{ k: "document", l: "Document complété et sa date", requis: true }, ouvert("objet", "Ce qui manque ou doit être précisé", true), ouvert("mention", "Mention et preuves à l'appui", true), { p: "Le document d'origine n'est pas modifié : la présente mention le complète." }] }],
  },
};
export const FAMILLES = [...new Set(Object.values(MODELES).map((m) => m.famille))];

/** Blocs de compétences publiés par France Compétences, proposés tant que la session n'a pas les siens. */
export const BLOCS_CONNUS: Record<string, string> = {
  "37275": `Bloc 1 : concevoir et préparer la formation
- Élaborer la progression pédagogique d'une formation à partir d'une demande
- Concevoir un scénario pédagogique et d'accompagnement
- Concevoir des activités d'apprentissage et d'évaluation
Bloc 2 : animer une formation et évaluer les acquis
- Animer une formation et faciliter les apprentissages
- Évaluer les acquis de formation des apprenants
- Remédier aux difficultés individuelles d'apprentissage
Bloc 3 : accompagner les apprenants en formation
- Accompagner les apprenants dans leur parcours de formation
- Accueillir un apprenant et co-construire son parcours
- Tutorer les apprenants à distance
- Accompagner le développement professionnel des apprenants
Bloc 4 : inscrire sa pratique dans une démarche de qualité et de responsabilité sociale
- Respecter et faire respecter la réglementation en formation
- Réaliser une veille pour maintenir son expertise
- Analyser ses pratiques professionnelles`,
  "40990": `Bloc 1 : concevoir, organiser, mettre en œuvre et piloter des prestations de transport routier de marchandises jusqu'à la clôture des dossiers
- Étudier la faisabilité des demandes de transport, les tarifer et transmettre une proposition technique
- Affecter, affréter et planifier les moyens adaptés à la réalisation des opérations
- Encadrer au quotidien une équipe de conducteurs dans le respect des réglementations
- Coordonner l'exécution des opérations et contrôler l'atteinte des objectifs de qualité et de rentabilité
Bloc 2 : piloter les trafics réguliers sous contrat de sous-traitance
- Négocier et contractualiser les opérations de transport régulièrement sous-traitées
- Superviser les opérations de traction, de groupage, de dégroupage et de camionnage
- Assurer le service après-vente des opérations de livraison et de retour de marchandises
Bloc 3 : optimiser l'ensemble des moyens liés à l'activité de transport
- Animer et superviser l'activité du personnel du service exploitation
- Reconstituer les indicateurs de performance de l'activité et préconiser des mesures correctives`,
};

export type Reglage = { k: string; l: string; long?: boolean; aide?: string; email?: boolean };
export const REGLAGES_ORGANISME: Reglage[] = [
  { k: "ref_peda", l: "Référent pédagogique", aide: "Nom, téléphone, e-mail : repris tel quel dans les documents." }, { k: "ref_admin", l: "Référent administratif" }, { k: "ref_handicap", l: "Référent handicap" },
  { k: "signataire_nom", l: "Personne qui signe pour l'organisme" }, { k: "signataire_email", l: "Son e-mail", email: true }, { k: "contact_email", l: "E-mail de contact dans les documents", email: true }, { k: "acces", l: "Accès au lieu de formation", aide: "Transports, étage, stationnement." },
];
export const REGLAGES_SESSION: Reglage[] = [
  { k: "formation", l: "Intitulé exact à écrire dans les documents" }, { k: "rncp", l: "Code RNCP (chiffres seulement)", aide: "Vide s'il n'y en a pas." }, { k: "heures", l: "Durée en heures" }, { k: "horaires", l: "Horaires", aide: "Ex. 9 h 00 à 12 h 30 et 13 h 30 à 17 h 00" },
  { k: "rythme", l: "Rythme", aide: "Ex. lundi et mardi au centre, le reste en entreprise." }, { k: "examen", l: "Examen : période et lieu" }, { k: "objectifs", l: "Objectifs de la formation", long: true },
  { k: "blocs", l: "Blocs et compétences", long: true, aide: "Un bloc par ligne, puis ses compétences, une par ligne, avec un tiret devant." },
];
/** Modèle interne : un PDF que l'équipe dépose pour le remettre ou le faire signer. */
export const LIBRE = "libre";
export const ROLES_DOC: Record<Role, string> = { apprenant: "Apprenant", representant: "Représentant légal", entreprise: "Entreprise ou maître d'apprentissage", formateur: "Formateur", financeur: "Financeur", proprev: "Proprev Formation" };
export const nomRole = (r: string) => ROLES_DOC[r as Role] ?? "Signataire";
export const ETATS_DOC: Record<string, [string, string]> = {
  brouillon: ["à préparer", "warn"], programme: ["programmé", "info"], envoye: ["envoyé, en attente", "info"], a_traiter: ["à terminer par vous", "warn"], en_signature: ["en signature", "info"], archive: ["archivé", "ok"], annule: ["annulé", ""],
};
/** Toutes les personnes d'un modèle : celles qui remplissent, signent ou reçoivent. Le représentant légal vient des réponses de l'apprenant. */
export function remplissentOuRecoivent(m: Modele): Role[] {
  return [...new Set([...m.sections.flatMap((s) => (s.role ? [s.role] : [])), ...(m.signent ?? []), ...(m.remise ?? [])])].filter((r) => r !== "representant");
}
