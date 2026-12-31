import type { Bloc, Champ, Modele, Section } from "./qualiopi";

/**
 * Tests de positionnement en ligne, un par formation : dix questions simples, la situation de la personne, ce qu'elle sait déjà faire et ses besoins.
 * Les bonnes réponses restent sur le serveur : ne jamais importer ce fichier dans un composant client.
 * Règles vérifiées le 31/12/2026 : fiches RNCP 40990, 39796, 39795, 38575, 41862 et 37275 (France Compétences) ; temps de conduite, règlement (CE) 561/2006.
 */
type Question = { theme: string; q: string; ok: string; non: [string, string]; /** place de la bonne réponse */ place: 0 | 1 | 2 };
type Test = { nom: string; reconnait: RegExp; /** activités du titre, pour l'auto-évaluation */ activites: string[]; permis?: boolean; questions: Question[] };
const q = (theme: string, question: string, place: 0 | 1 | 2, ok: string, ...non: [string, string]): Question => ({ theme, q: question, ok, non, place });
export const NE_SAIT_PAS = "Je ne sais pas";

const PAUSE = q("Règles de conduite", "Après 4 h 30 de conduite, un conducteur de poids lourd doit avoir fait au total une pause d'au moins :", 1, "45 minutes", "10 minutes", "3 heures");
const CHRONO = q("Règles de conduite", "À quoi sert le chronotachygraphe d'un camion ?", 0, "À enregistrer les temps de conduite et de repos", "À peser la marchandise", "À calculer le prix du transport");

// l'ordre compte : « tous véhicules » avant « porteur »
export const TESTS_FORMATION: Record<string, Test> = {
  test_gotrm: {
    nom: "GOTRM", reconnait: /\bgotrm\b|gestionnaire des op[ée]rations de transport routier de marchandises/i,
    activites: ["Répondre à une demande de transport et donner un prix", "Planifier des tournées et affecter des conducteurs", "Confier un transport à un sous-traitant", "Suivre les livraisons et prévenir les clients", "Encadrer une équipe", "Utiliser un tableur et une messagerie"],
    questions: [
      q("Calcul", "Un camion part à 8 h 00 et roule 3 h 30 sans arrêt. À quelle heure arrive-t-il ?", 1, "11 h 30", "11 h 00", "12 h 30"),
      q("Calcul", "Un client expédie 12 palettes de 400 kg chacune. Quel est le poids total ?", 2, "4 800 kg", "480 kg", "3 200 kg"),
      q("Compréhension", "Un client écrit : « Livraison possible le mardi et le jeudi, de 8 h à 12 h. » Quand pouvez-vous livrer ?", 0, "Le jeudi à 10 h", "Le mardi à 14 h", "Le mercredi à 9 h"),
      q("Métier", "Quel est le travail principal d'un exploitant transport ?", 1, "Organiser et suivre les transports", "Réparer les camions", "Conduire toute la journée"),
      q("Documents", "Quel document accompagne la marchandise pendant un transport ?", 0, "La lettre de voiture", "Le bulletin de paie", "Le contrat de travail"),
      PAUSE, CHRONO,
      q("Sous-traitance", "Que veut dire « affréter » un transport ?", 2, "Le confier à une autre entreprise de transport", "Acheter un camion", "Embaucher un conducteur"),
      q("Relation client", "Un camion est bloqué et la livraison sera en retard. Que faites-vous en premier ?", 1, "Je préviens le client et je propose une nouvelle heure", "J'attends que le client appelle", "J'annule la livraison sans rien dire"),
      q("Gestion", "Un transport est vendu 500 €. Il coûte 420 € à l'entreprise. Combien gagne-t-elle ?", 0, "80 €", "120 €", "920 €"),
    ],
  },
  test_ctrmtv: {
    nom: "conducteur tous véhicules (super lourd)", permis: true, reconnait: /\bctrmtv\b|marchandises sur tous v[ée]hicules/i,
    activites: ["Contrôler un véhicule avant de partir", "Atteler et dételer une remorque", "Conduire et manœuvrer un véhicule long", "Charger, attacher et livrer la marchandise", "Remplir les documents de transport", "Réagir en cas de panne ou d'accident"],
    questions: [
      q("Calcul", "Votre remorque peut porter 24 000 kg. Elle contient déjà 18 500 kg. Combien pouvez-vous encore charger ?", 1, "5 500 kg", "4 500 kg", "6 500 kg"),
      q("Calcul", "Vous devez arriver à 10 h 15. La route dure 1 h 45. À quelle heure partez-vous au plus tard ?", 0, "8 h 30", "8 h 45", "9 h 00"),
      q("Compréhension", "Un panneau dit : « Quai 4. Moteur arrêté. Gilet et chaussures de sécurité obligatoires. » Que faites-vous ?", 2, "J'arrête le moteur et je mets mon gilet et mes chaussures de sécurité", "Je laisse tourner le moteur et je mets mon gilet", "Je descends en baskets"),
      q("Permis", "Quel permis faut-il pour conduire un tracteur avec une semi-remorque de 40 tonnes ?", 2, "Le permis CE", "Le permis B", "Le permis C1"),
      PAUSE, CHRONO,
      q("Attelage", "Après avoir attelé une semi-remorque, que faut-il faire avant de rouler ?", 1, "Vérifier que l'attelage est bien verrouillé", "Lever les béquilles, puis partir sans contrôle", "Klaxonner"),
      q("Conduite", "Dans un virage, l'arrière d'une semi-remorque :", 0, "passe plus à l'intérieur du virage que le tracteur", "suit exactement les roues du tracteur", "reste toujours tout droit"),
      q("Livraison", "Le client voit un carton abîmé à la livraison. Que faites-vous ?", 1, "Je le note sur le document de livraison et je préviens mon entreprise", "Je repars sans rien dire", "Je cache le carton"),
      q("Sécurité", "Vous arrivez le premier sur un accident. Dans quel ordre agissez-vous ?", 0, "Protéger, alerter, secourir", "Secourir, repartir, alerter", "Prendre des photos, alerter, protéger"),
    ],
  },
  test_ctrmp: {
    nom: "conducteur sur porteur (poids lourd)", permis: true, reconnait: /\bctrmp\b|marchandises sur porteur/i,
    activites: ["Contrôler un véhicule avant de partir", "Conduire et manœuvrer un camion", "Charger, attacher et livrer la marchandise", "Remplir les documents de transport", "Préparer un itinéraire", "Réagir en cas de panne ou d'accident"],
    questions: [
      q("Calcul", "Votre camion peut porter 9 000 kg. Il contient déjà 6 500 kg. Combien pouvez-vous encore charger ?", 1, "2 500 kg", "1 500 kg", "3 500 kg"),
      q("Calcul", "Vous devez arriver à 10 h 15. La route dure 1 h 45. À quelle heure partez-vous au plus tard ?", 0, "8 h 30", "8 h 45", "9 h 00"),
      q("Compréhension", "Un panneau dit : « Quai 4. Moteur arrêté. Gilet et chaussures de sécurité obligatoires. » Que faites-vous ?", 2, "J'arrête le moteur et je mets mon gilet et mes chaussures de sécurité", "Je laisse tourner le moteur et je mets mon gilet", "Je descends en baskets"),
      q("Permis", "Quel permis faut-il pour conduire un camion porteur de 19 tonnes, sans remorque ?", 1, "Le permis C", "Le permis B", "Le permis D"),
      PAUSE, CHRONO,
      q("Contrôles", "Que faites-vous avant de prendre la route avec un camion ?", 2, "Le tour du véhicule : pneus, feux, niveaux, chargement", "Je règle seulement la radio", "Rien, si le camion a roulé hier"),
      q("Chargement", "Pourquoi faut-il attacher la marchandise ?", 0, "Pour qu'elle ne bouge pas et ne tombe pas", "Pour qu'elle soit plus légère", "Pour rouler plus vite"),
      q("Livraison", "Le client voit un carton abîmé à la livraison. Que faites-vous ?", 1, "Je le note sur le document de livraison et je préviens mon entreprise", "Je repars sans rien dire", "Je cache le carton"),
      q("Sécurité", "Vous arrivez le premier sur un accident. Dans quel ordre agissez-vous ?", 0, "Protéger, alerter, secourir", "Secourir, repartir, alerter", "Prendre des photos, alerter, protéger"),
    ],
  },
  test_rpms: {
    nom: "RPMS", reconnait: /\brpms\b|responsable de petite (et|ou) moyenne structure/i,
    activites: ["Animer une équipe", "Vendre un produit ou un service", "Organiser le travail et la production", "Lire un bilan et un compte de résultat", "Écrire un compte rendu ou un rapport", "Utiliser un tableur et une messagerie"],
    questions: [
      q("Calcul", "Une entreprise encaisse 10 000 € de ventes et dépense 8 500 €. Que lui reste-t-il ?", 0, "1 500 €", "2 500 €", "18 500 €"),
      q("Calcul", "Un article coûte 250 €. Vous accordez 10 % de remise. Quel est le nouveau prix ?", 2, "225 €", "240 €", "200 €"),
      q("Compréhension", "Vous lisez : « La réunion de lundi est reportée au mercredi, même heure. » Quand a lieu la réunion ?", 1, "Mercredi, à la même heure que prévu", "Lundi, à la même heure", "Mercredi, à une autre heure"),
      q("Gestion", "Que montre le compte de résultat ?", 0, "Ce que l'entreprise a gagné et dépensé pendant l'année", "La liste des salariés", "Le plan des locaux"),
      q("Gestion", "Que montre le bilan d'une entreprise ?", 2, "Ce qu'elle possède et ce qu'elle doit", "Les horaires d'ouverture", "Les avis des clients"),
      q("Gestion", "La trésorerie, c'est :", 1, "l'argent disponible tout de suite", "le nombre de clients", "la valeur du local"),
      q("Équipe", "Deux salariés se disputent. Que fait un bon responsable ?", 0, "Il écoute chacun et cherche une solution avec eux", "Il fait comme s'il n'avait rien vu", "Il donne raison au plus ancien sans écouter"),
      q("Équipe", "Déléguer une tâche, c'est :", 1, "la confier à quelqu'un, l'aider et vérifier le résultat", "la faire soi-même", "l'abandonner"),
      q("Organisation", "Quel objectif est le plus clair ?", 2, "Augmenter les ventes de 5 % avant le 30 juin", "Faire mieux", "Vendre beaucoup un jour"),
      q("Clients", "Avant de lancer un nouveau service, que faut-il faire en premier ?", 0, "Étudier les besoins des clients et les concurrents", "Baisser tous les prix", "Commander un grand stock"),
    ],
  },
  test_ecsr: {
    nom: "moniteur auto-école (ECSR)", permis: true, reconnait: /\becsr\b|enseignante? de la conduite|moniteur (d')?auto/i,
    activites: ["Expliquer une règle du code de la route", "Accompagner une personne qui apprend à conduire", "Parler devant un groupe", "Préparer une séance", "Repérer les dangers sur la route", "Utiliser un ordinateur ou une tablette"],
    questions: [
      q("Calcul", "Vous roulez à 60 km/h. Quelle distance faites-vous en 30 minutes ?", 1, "30 km", "20 km", "60 km"),
      q("Calcul", "Une séance va de 13 h 00 à 15 h 00, avec 15 minutes de pause. Combien de temps de travail reste-t-il ?", 0, "1 h 45", "1 h 30", "2 h 15"),
      q("Code de la route", "En ville, sans autre panneau, la vitesse maximale est de :", 1, "50 km/h", "30 km/h", "70 km/h"),
      q("Code de la route", "À un croisement sans panneau ni feu, à qui laissez-vous le passage ?", 2, "Aux véhicules qui viennent de droite", "Aux véhicules qui viennent de gauche", "À personne"),
      q("Sécurité routière", "Quelle distance de sécurité gardez-vous avec la voiture de devant ?", 0, "Au moins 2 secondes", "Une demi-seconde", "La longueur d'un pas"),
      q("Sécurité routière", "Un jeune conducteur en permis probatoire veut conduire. Combien de verres d'alcool peut-il boire avant ?", 2, "Aucun", "Deux", "Trois"),
      q("Pédagogie", "Un élève cale trois fois et stresse. Que faites-vous ?", 1, "Je le rassure, j'explique et on recommence plus simplement", "Je me fâche", "J'arrête sa formation"),
      q("Pédagogie", "Avant une séance de conduite, le moniteur :", 0, "choisit un objectif adapté au niveau de l'élève", "fait la même chose avec tout le monde", "laisse l'élève décider de tout"),
      q("Pédagogie", "L'élève fait une erreur dangereuse. Que faites-vous ?", 2, "J'interviens tout de suite, puis j'explique", "Je ne dis rien", "J'attends la prochaine leçon"),
      q("Prévention", "À quoi sert une action de sensibilisation à la sécurité routière ?", 1, "À faire comprendre les risques et changer les comportements", "À vendre des voitures", "À remplacer le permis de conduire"),
    ],
  },
  test_fpa: {
    nom: "FPA (formateur)", reconnait: /\bfpa\b|formateur professionnel d'adultes/i,
    activites: ["Expliquer votre métier à quelqu'un", "Parler devant un groupe", "Préparer une séance ou un support", "Vérifier ce qu'une personne a compris", "Accompagner une personne en difficulté", "Utiliser Word, Excel ou PowerPoint"],
    questions: [
      q("Calcul", "Vous avez 12 participants. Vous faites des groupes de 3. Combien de groupes avez-vous ?", 1, "4", "3", "6"),
      q("Calcul", "Une matinée va de 9 h 00 à 12 h 30, avec 15 minutes de pause. Quelle est la durée de formation ?", 2, "3 h 15", "3 h 00", "3 h 45"),
      q("Compréhension", "« Un adulte apprend mieux quand il comprend à quoi sert ce qu'il apprend, et quand il pratique. » Selon cette phrase, qu'est-ce qui aide un adulte ?", 0, "Comprendre l'utilité et pratiquer", "Écouter longtemps sans rien faire", "Apprendre par cœur"),
      q("Bureautique", "Quel logiciel sert surtout à faire des tableaux et des calculs ?", 1, "Excel", "Word", "PowerPoint"),
      q("Pédagogie", "Un objectif de formation dit :", 0, "ce que la personne saura faire à la fin", "le prix de la formation", "le nom du formateur"),
      q("Pédagogie", "Avant de préparer une formation, que faut-il connaître en premier ?", 2, "Les participants et leurs besoins", "La couleur des supports", "Le nombre de chaises"),
      q("Animation", "Un participant n'a pas compris. Que faites-vous ?", 1, "J'explique autrement, avec un exemple", "Je répète la même phrase plus fort", "Je passe à la suite"),
      q("Évaluation", "Pourquoi poser des questions pendant la formation ?", 0, "Pour voir ce qui est compris et aider", "Pour punir ceux qui se trompent", "Pour gagner du temps"),
      q("Règles", "À quoi sert la feuille d'émargement ?", 2, "À prouver la présence de chacun", "À noter les participants", "À commander les repas"),
      q("Accueil", "Une personne en situation de handicap s'inscrit. Que faites-vous ?", 1, "Je vois avec elle et le référent handicap ce dont elle a besoin", "Je refuse son inscription", "Je préviens tout le groupe"),
    ],
  },
};

const radio = (k: string, l: string, options: string[]): Champ => ({ k, l, type: "choix", options, requis: true });
const options = (x: Question) => { const o: string[] = [...x.non]; o.splice(x.place, 0, x.ok); return [...o, NE_SAIT_PAS]; };
const modele = (t: Test): Modele => ({
  nom: `Test de positionnement ${t.nom}`, indicateurs: [8, 10], famille: "Avant la formation", quand: "Avant l'entrée en formation, ou dès que possible si elle a commencé. En ligne, rien à imprimer", pour: "apprenant", minutes: 10,
  sections: [
    { titre: "", blocs: [{ info: [["Candidat", "{apprenant}"], ["Formation", "{formation}"]] }, { p: "Ce n'est pas un examen. Ce test sert à connaître votre point de départ, pour adapter la formation. Répondez seul(e). Si vous ne savez pas, cochez « Je ne sais pas » : c'est une bonne information pour nous." }] },
    { titre: "1. Votre situation", role: "apprenant", blocs: [
      radio("diplome", "Votre plus haut diplôme", ["Pas de diplôme", "CAP ou BEP", "Bac", "Bac + 2", "Bac + 3 ou plus", "Autre diplôme ou titre"]), { k: "diplome_nom", l: "Si vous en avez un : son nom et l'année" },
      radio("experience", "Avez-vous déjà travaillé dans ce métier ou un métier proche ?", ["Non, jamais", "Oui, moins d'un an", "Oui, de 1 à 3 ans", "Oui, plus de 3 ans"]), { k: "poste", l: "Si oui, quel poste ?" },
      ...(t.permis ? [{ k: "permis", l: "Les permis que vous avez aujourd'hui", type: "cases", options: ["Aucun", "B", "C1", "C", "CE", "D"], requis: true } satisfies Champ] : []),
    ] },
    { titre: "2. Dix questions simples", role: "apprenant", blocs: t.questions.map((x, i): Bloc => radio(`t${i + 1}`, `${i + 1}. ${x.q}`, options(x))) },
    { titre: "3. Ce que vous savez déjà faire", role: "apprenant", blocs: [{ p: "1 = je n'ai jamais fait, 2 = j'ai déjà vu faire, 3 = je le fais avec de l'aide, 4 = je le fais seul(e)." }, { grille: "auto", options: ["1", "2", "3", "4"], lignes: t.activites }] },
    { titre: "4. Vos besoins", role: "apprenant", blocs: [
      { k: "attentes", l: "Pourquoi voulez-vous suivre cette formation ? Qu'en attendez-vous ?", type: "long", requis: true },
      radio("amenagement", "Avez-vous besoin d'une adaptation (handicap, langue, lecture, horaires) ?", ["Non", "Oui", "Je préfère en parler"]), { k: "amenagement_detail", l: "Si oui, laquelle ? N'écrivez pas de maladie ni de diagnostic", type: "long", si: ["amenagement", "Oui"] },
      { k: "seul", l: "Confirmation", type: "cases", options: ["J'ai répondu moi-même à ce test"], requis: true },
    ] },
    { titre: "Lecture du test et adaptation", role: "proprev", blocs: [
      { k: "lu_par", l: "Test lu par (prénom et nom)", requis: true }, { k: "lu_le", l: "Lu le", type: "date", requis: true },
      radio("conclusion", "Conclusion", ["Parcours prévu, sans changement", "Parcours prévu, avec un renforcement", "Échange à prévoir avec la personne"]), { k: "adaptation", l: "Ce qui est adapté ou renforcé", type: "long", si: ["conclusion", "Parcours prévu, avec un renforcement"] },
    ] },
  ],
});
export const MODELES_TESTS: Record<string, Modele> = Object.fromEntries(Object.entries(TESTS_FORMATION).map(([k, t]) => [k, modele(t)]));

/** Le test d'une formation, d'après son intitulé. */
export const testDeFormation = (intitule?: string | null) => Object.entries(TESTS_FORMATION).find(([, t]) => t.reconnait.test((intitule ?? "").replace(/’/g, "'")))?.[0] ?? null;

/** Nombre de bonnes réponses et thèmes à renforcer. Sert à adapter la formation, jamais à refuser quelqu'un. */
export function resultatTest(cle: string | null, r: Record<string, string>) {
  const t = cle && Object.hasOwn(TESTS_FORMATION, cle) ? TESTS_FORMATION[cle] : null;
  if (!t) return null;
  const rates = t.questions.filter((x, i) => r[`t${i + 1}`] !== x.ok);
  return { bonnes: t.questions.length - rates.length, total: t.questions.length, themes: [...new Set(rates.map((x) => x.theme))] };
}
/** Résultat ajouté au document quand la personne a répondu : c'est la preuve de la date et du mode de réponse. */
export function sectionResultat(cle: string | null, p: { reponses: Record<string, string>; email: string | null; recu: string }): Section | null {
  const r = resultatTest(cle, p.reponses);
  return r && { titre: "Résultat", blocs: [{ info: [["Répondu en ligne le", `${p.recu} (heure de Paris)`], ["Lien personnel envoyé à", p.email || "adresse non connue"], ["Bonnes réponses", `${r.bonnes} sur ${r.total}`], ["À renforcer", r.themes.join(", ") || "Rien de particulier"]] }] };
}
