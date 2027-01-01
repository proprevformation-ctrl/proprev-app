import type { Champ } from "./qualiopi";

/**
 * Registres suivis dans le temps, repris des procédures de Proprev (indicateurs 12, 14, 15, 30, 31).
 * Aucun nom de personne ici. Ne pas renommer une clé (`k`) en service : les réponses reçues y sont attachées.
 */
export type Registre = "absence" | "difficulte" | "reclamation" | "signalement" | "mediation";
/** `jour` : le jour même ; `heures` : heure pour heure ; `jours` : jours calendaires ; `ouvres` : jours ouvrés. Le délai compte depuis la réception. */
export type Delai = { jour?: true; heures?: number; jours?: number; ouvres?: number };
export type Etape = {
  k: string; l: string; delai?: Delai; aide?: string; champs: Champ[];
  /** dernière étape : l'enregistrer ferme la fiche */ cloture?: true;
  /** se répète chaque semaine tant que la personne répond « Oui » */ hebdo?: true;
  /** ajoutée quand cette étape est faite ; son délai compte depuis ce moment */ apres?: string;
  /** le texte saisi part par mail à la personne */ envoie?: string;
};

const OUINON = ["Oui", "Non"];
const texte = (k: string, l: string, requis = true, aide?: string): Champ => ({ k, l, type: "long", requis, aide });
const choix = (k: string, l: string, options: string[], requis = true): Champ => ({ k, l, type: "choix", options, requis });
const cases = (k: string, l: string, options: string[], requis = true): Champ => ({ k, l, type: "cases", options, requis });
const ameliorer = [choix("amelioration", "Le problème peut-il se reproduire ?", OUINON), { ...texte("action", "Si oui, l'action d'amélioration à mettre au plan", false), si: ["amelioration", "Oui"] as [string, string] }];
const continuer = choix("continuer", "Faire un nouveau point dans une semaine ?", OUINON);

export const SIGNAUX = ["Absence", "Retard", "Difficulté pédagogique", "Difficulté en entreprise", "Difficulté personnelle ou matérielle", "Envie d'arrêter"];
export const NIVEAUX: Record<number, string> = { 1: "Relance", 2: "Entretien", 3: "Risque de rupture", 4: "Contrat rompu" };
/** Étapes d'une absence, ajoutées niveau par niveau. */
export const ETAPES_NIVEAU: Record<number, string[]> = { 1: ["relance", "employeur"], 2: ["entretien", "maitre"], 3: ["rencontre", "point"], 4: ["rupture", "point"] };

export const NATURES = ["Violence", "Violence sexiste ou sexuelle", "Harcèlement moral", "Harcèlement sexuel", "Agissement sexiste", "Discrimination"];
export const LIEUX = ["Au centre", "En entreprise", "En marge du centre", "En ligne"];
export const QUALITES = ["Apprenant", "Entreprise", "Formateur", "Financeur", "Autre"];

type Def = { nom: string; un: string; indicateurs: number[]; confidentiel?: true; periode?: "mois" | "trimestre"; neant?: string; /** déclaration */ champs: Champ[]; etapes: Etape[] };
export const REGISTRES: Record<Registre, Def> = {
  absence: {
    nom: "Absences et ruptures", un: "Absence ou signal", indicateurs: [12], periode: "mois", neant: "Aucune absence ni aucun signal",
    champs: [
      cases("signal", "Signal", SIGNAUX), { k: "date", l: "Date", type: "date", requis: true }, choix("prevenu", "La personne avait-elle prévenu ?", OUINON),
      texte("faits", "Ce qui se passe", false, "Pas de détail médical."),
    ],
    etapes: [
      { k: "relance", l: "Appeler ou écrire à la personne", delai: { jour: true }, champs: [cases("moyen", "Comment", ["Mail", "Appel", "Message"]), texte("resultat", "Ce qui a été dit, le motif donné", false, "Pas de détail médical.")] },
      { k: "employeur", l: "Informer l'employeur", delai: { jour: true }, champs: [cases("moyen", "Comment", ["Mail", "Appel", "Message"]), { k: "qui", l: "Personne prévenue", requis: true }] },
      { k: "entretien", l: "Entretien individuel", delai: { jours: 7 }, champs: [{ k: "date", l: "Date de l'entretien", type: "date", requis: true }, texte("constats", "Constats"), texte("suite", "Remédiation ou adaptation décidée")] },
      { k: "maitre", l: "Point avec l'entreprise", delai: { jours: 7 }, champs: [{ k: "qui", l: "Personne rencontrée ou appelée", requis: true }, texte("suite", "Ce qui est convenu")] },
      { k: "rencontre", l: "Rencontre à trois et plan d'action", delai: { jours: 7 }, champs: [{ k: "date", l: "Date de la rencontre", type: "date", requis: true }, texte("plan", "Plan d'action : quoi, qui, pour quand"), texte("partenaires", "Partenaires sollicités, médiateur de l'apprentissage", false)] },
      { k: "rupture", l: "Entretien après la rupture du contrat", delai: { heures: 48 }, aide: "La personne peut continuer sa formation au centre pendant 6 mois au plus.", champs: [{ k: "date", l: "Date de l'entretien", type: "date", requis: true }, texte("plan", "Recherche d'un nouvel employeur, aides, orientation (Mission locale, France Travail)")] },
      { k: "point", l: "Point de la semaine", delai: { jours: 7 }, hebdo: true, champs: [texte("suite", "Où en est la situation"), continuer] },
      { k: "conclusion", l: "Conclusion", cloture: true, champs: [choix("resultat", "Résultat", ["Absence justifiée", "Absence non justifiée", "Erreur : la personne était présente", "Situation réglée", "Arrêt de la formation"]), texte("suite", "Suite et résultat", false)] },
    ],
  },
  difficulte: {
    nom: "Difficultés et aléas", un: "Difficulté ou aléa", indicateurs: [31],
    champs: [
      choix("type", "Type", ["Difficulté", "Aléa"]), choix("nature", "Nature", ["Humaine", "Technique", "Organisationnelle"]), { k: "constate", l: "Constaté par", requis: true },
      texte("description", "Ce qui se passe"),
    ],
    etapes: [
      { k: "agir", l: "Trouver une solution immédiate", delai: { jour: true }, champs: [texte("solution", "Solution mise en place")], aide: "Une demi-journée reportée ne change pas l'émargement toute seule : la direction décide de la nouvelle date." },
      { k: "informer", l: "Informer l'apprenant et, si besoin, l'entreprise", delai: { jour: true }, champs: [cases("informes", "Personnes informées", ["Apprenant", "Entreprise", "Formateur", "Autre"]), { k: "detail", l: "Comment" }] },
      { k: "analyser", l: "Chercher la cause et clôturer", cloture: true, champs: [texte("cause", "Cause"), ...ameliorer] },
    ],
  },
  reclamation: {
    nom: "Réclamations", un: "Réclamation", indicateurs: [31],
    champs: [
      choix("qualite", "Qui réclame", QUALITES), { k: "date", l: "Date des faits", type: "date" },
      texte("objet", "Ce qui est dû et n'a pas été reçu, ou le droit à faire respecter"), texte("demande", "Ce que la personne demande"),
    ],
    etapes: [
      { k: "accuse", l: "Accuser réception", delai: { ouvres: 2 }, champs: [choix("moyen", "Comment", ["Mail", "Courrier", "Remis en main propre"])] },
      { k: "analyser", l: "Analyser", delai: { ouvres: 5 }, champs: [texte("cause", "Échanges menés et cause trouvée")] },
      { k: "repondre", l: "Répondre par écrit", delai: { ouvres: 10 }, envoie: "reponse", champs: [texte("reponse", "Votre réponse, avec la solution retenue"), texte("action", "Action mise en place", false, "Note interne : elle ne part pas dans le mail.")] },
      { k: "cloture", l: "Vérifier avec la personne et clôturer", cloture: true, champs: [choix("satisfait", "La solution lui convient-elle ?", ["Oui", "Non", "Pas de réponse"]), ...ameliorer] },
    ],
  },
  signalement: {
    nom: "Signalements", un: "Signalement", indicateurs: [12, 14, 15], confidentiel: true, periode: "trimestre", neant: "Aucun signalement",
    champs: [
      choix("qui", "Personne qui signale", ["Victime", "Témoin", "Autre"]), cases("lieu", "Lieu des faits", LIEUX), cases("nature", "Nature", NATURES),
      texte("faits", "Faits rapportés : dates, propos, témoins"), texte("souhaits", "Souhaits de la personne", false),
    ],
    etapes: [
      { k: "recevoir", l: "Recevoir et écouter la personne", delai: { jour: true }, aide: "Seul à seul, sans juger ni minimiser.", champs: [texte("notes", "Ce que la personne a dit")] },
      { k: "proteger", l: "Protéger", delai: { jour: true }, aide: "Danger immédiat : 17 ou 112. Faits en entreprise : la personne n'y retourne pas sans solution de protection.", champs: [cases("mesures", "Mesures prises", ["Appel du 17 ou du 112", "Séparation des personnes", "Séances aménagées", "Pas de retour en entreprise sans protection", "Aucune mesure nécessaire"]), texte("notes", "Précisions", false)] },
      { k: "alerter", l: "Alerter les services utiles", delai: { heures: 24 }, aide: "Ne prévenez pas l'employeur s'il est mis en cause. Mineur ou personne vulnérable : signalement sans délai aux autorités.", champs: [cases("alertes", "Personnes et services alertés", ["17 ou 112", "Employeur", "Inspection du travail", "Médecin du travail", "Représentants légaux", "Autorité judiciaire", "Aucun, à la demande de la personne"]), texte("notes", "Dates, heures et précisions", false)] },
      { k: "orienter", l: "Orienter la personne", delai: { heures: 24 }, champs: [cases("orientation", "Informations données", ["Dépôt de plainte", "Courrier au procureur", "Associations", "Soins", "Accompagnement proposé"])] },
      { k: "verifier", l: "Vérifier les faits", delai: { ouvres: 5 }, aide: "Entendre chaque personne séparément. En entreprise, l'enquête revient à l'employeur.", champs: [texte("notes", "Personnes entendues et constats")] },
      { k: "decider", l: "Décider", delai: { ouvres: 10 }, champs: [cases("mesures", "Mesures décidées", ["Sanction prévue au règlement intérieur", "Fin de mission d'un intervenant", "Maintien avec mesures de protection", "Aide à la rupture du contrat", "Aucune mesure"]), texte("notes", "Motifs", false)] },
      ...([["semaine", "Point à 1 semaine", 7], ["mois", "Point à 1 mois", 30], ["trimestre", "Point à 3 mois", 91]] as const).map(([k, l, jours]): Etape => ({ k, l, delai: { jours }, champs: [choix("etat", "Situation", ["La personne va mieux", "Difficultés persistantes", "Personne non jointe"]), texte("notes", "Notes", false)] })),
      { k: "cloture", l: "Clôturer", cloture: true, champs: [choix("suite", "Suite", ["Faits établis, mesures prises", "Faits non établis", "Transmis aux autorités", "Suivi terminé à la demande de la personne"]), texte("notes", "Action d'amélioration, sans nom", false)] },
    ],
  },
  mediation: {
    nom: "Médiations", un: "Demande de médiation", indicateurs: [30], confidentiel: true, periode: "trimestre", neant: "Aucune demande",
    champs: [choix("qualite", "Qui demande", QUALITES), { k: "avec", l: "Désaccord avec", requis: true }, texte("objet", "Le désaccord")],
    etapes: [
      { k: "accuse", l: "Accuser réception et vérifier que la médiation convient", delai: { ouvres: 2 }, aide: "Violence, harcèlement ou discrimination : ouvrez un signalement, pas une médiation.", champs: [choix("adaptee", "La médiation convient-elle ?", OUINON)] },
      { k: "ecouter", l: "Recevoir chaque personne séparément", delai: { ouvres: 5 }, champs: [texte("notes", "Notes")] },
      { k: "rencontrer", l: "Réunir les personnes et écrire l'accord", delai: { ouvres: 10 }, champs: [{ k: "date", l: "Date de la rencontre", type: "date", requis: true }, choix("suite", "Résultat", ["Accord trouvé", "Accord partiel", "Pas d'accord"]), texte("notes", "Engagements de chacun")] },
      { k: "suivi", l: "Vérifier que l'accord est respecté et clôturer", delai: { jours: 30 }, apres: "rencontrer", cloture: true, champs: [choix("suite", "Un mois après", ["Accord respecté", "Accord en partie respecté", "Accord non respecté"]), texte("notes", "Notes", false)] },
    ],
  },
};
export const ROLES_REGISTRE = [
  { k: "suivi", l: "Absences, difficultés et réclamations", aide: "Reçoit les alertes de délai. La direction et la gestion voient ces fiches." },
  { k: "signalement", l: "Référent signalements", aide: "Seul à lire les signalements, avec son suppléant." },
  { k: "signalement_suppleant", l: "Suppléant du référent signalements", aide: "Traite seul si le référent est mis en cause." },
  { k: "mediation", l: "Médiateur interne", aide: "Il n'enseigne pas et n'évalue pas les apprenants." },
  { k: "mediation_suppleant", l: "Suppléant du médiateur", aide: "Traite seul si le médiateur est concerné." },
] as const;
export const estRegistre = (v: unknown): v is Registre => typeof v === "string" && Object.hasOwn(REGISTRES, v);
/** Ce que le public voit et remplit. */
export const PUBLIC: Record<"reclamation" | "mediation" | "signalement", { titre: string; pour: string; nom: boolean; champs: string[] }> = {
  reclamation: { titre: "Faire une réclamation", pour: "Un document, une séance ou un droit qui vous est dû.", nom: true, champs: ["qualite", "date", "objet", "demande"] },
  mediation: { titre: "Demander une médiation", pour: "Un désaccord avec le centre, un formateur ou l'entreprise, à régler par le dialogue. Gratuit et confidentiel.", nom: true, champs: ["qualite", "avec", "objet"] },
  signalement: { titre: "Signaler en confidentialité", pour: "Violence, harcèlement, sexisme ou discrimination, que vous soyez victime ou témoin.", nom: false, champs: ["qui", "lieu", "nature", "faits", "souhaits"] },
};
