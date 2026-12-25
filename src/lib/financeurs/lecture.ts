import { FINANCEURS } from "@/data/financeurs";

/** Règles de lecture des mails des financeurs : fonctions pures, sans base ni réseau. Chaque format reconnu vient d'un vrai mail reçu. */
export const NATURES = {
  accord: ["Accord", "ok"], refus: ["Refus", "crit"], complement: ["Pièce ou correction demandée", "warn"], paiement: ["Paiement", "ok"], paiement_bloque: ["Paiement bloqué", "crit"],
  annule: ["Demande annulée", "crit"], acces: ["Compte ou accès", "warn"], a_lire: ["À lire", "info"],
} as const;
export type Nature = keyof typeof NATURES;
export type MailRecu = { de: string; sujet: string; texte: string };
export type Lecture = { nature: Nature; numero_dossier: string | null; numero_facture: string | null; montant: number | null; formation: string | null; entreprise: string | null; resume: string };

const VIDE = { numero_dossier: null, numero_facture: null, montant: null, formation: null, entreprise: null };
const domaine = (adresse: string) => adresse.toLowerCase().split("@").pop()?.trim() ?? "";
/** Le vrai domaine d'envoi, jamais un nom affiché : « akto.fr@exemple.com » n'est pas AKTO. */
export const financeurDe = (adresse: string) => FINANCEURS.find((f) => f.domaines.some((d) => domaine(adresse) === d || domaine(adresse).endsWith(`.${d}`)));

const plat = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/’/g, "'");
/** Codes de connexion, lettres d'information, réponses d'absence : jamais ouverts ni enregistrés. */
export function sansInteret(de: string, sujet: string) {
  const a = de.toLowerCase(), s = plat(sujet), f = financeurDe(de);
  if (!f) return true;
  if (f.nom === "Filiz") return !/cles?\b.*(api|opco)/.test(s);
  return /^(reponse automatique|automatic reply|absence)/.test(s)
    || /\bcodes?\b.*(verification|confirmation|acces|otp|securite|authentification)|access code|\botp\b|mots? de passe|cybersecurite/.test(s)
    || /^votre export/.test(s) || /webinaire|newsletter|enquete|atelier|invitation/.test(s)
    || /^(equipe-)?communication[.@-]|^(service-employeur|enquete|newsletter|info-marketing)/.test(a) || /@(email|satisfaction|message)\.francetravail\.fr$/.test(a);
}

/** Numéro comparable d'un document à l'autre : sans espace, tiret ni casse. */
export const cleNumero = (n?: string | null) => (n ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
export function montantFr(t?: string | null) {
  const n = Number((t ?? "").replace(/[\s\u00a0\u202f]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));
  return t && Number.isFinite(n) && n > 0 ? n : null;
}
const court = (t: string, n = 500) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);
const FACTURE = /\bFA-\d{4}(?:-\d{2})?-\d{2,4}\b/;
const NOMBRE = String.raw`(\d{1,3}(?:[ .\u00a0\u202f]\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?!\d)`;

/** Un mail peut parler de plusieurs dossiers : une lecture par dossier ou par facture. */
export function lireMail(m: MailRecu): Lecture[] {
  // les liens de suivi et les marques de mise en forme gênent la lecture
  const t = m.texte.replace(/[<[]*https?:\/\/\S+/g, " ").replace(/<(?:mailto|tel):[^>]*>/gi, "").replace(/\[image[^\]]*\]/gi, " ").replace(/[*|]/g, " ").replace(/\s+/g, " ").trim(), s = plat(m.sujet), f = financeurDe(m.de)?.nom;
  const prendre = (r: RegExp) => r.exec(t)?.[1]?.trim() || null;

  if (f === "AKTO" && /courriers? disponibles?/.test(s)) {
    const l = t.split(/Num[ée]ro de dossier\s*:/i).slice(1).flatMap((b): Lecture[] => {
      const numero = /^\s*([A-Z0-9-]{6,})/i.exec(b)?.[1], courrier = /Courrier\s*:\s*(.+?)(?=\s*-\s*Stagiaire|\s+Pour consulter|$)/i.exec(b)?.[1] ?? "", c = plat(courrier);
      const formation = /Libell[ée] de la formation\s*:\s*(.+?)\s*-\s*Organisme de formation/i.exec(b)?.[1] ?? null;
      return numero ? [{ ...VIDE, nature: /refus/.test(c) ? "refus" : /accord/.test(c) ? "accord" : "a_lire", numero_dossier: numero, formation, resume: `Nouveau courrier AKTO : ${court(courrier.trim() || "à ouvrir", 120)}. Le détail est sur Mon Espace.` }] : [];
    });
    if (l.length) return l;
  }

  if (f === "AFDAS" && /virement/.test(s)) {
    const l = [...t.matchAll(new RegExp(String.raw`(FA-\d{4}(?:-\d{2})?-\d{2,4})(?:\s+(?!V\s)\S+)?\s+V\s+${NOMBRE}`, "g"))].map((x): Lecture => ({ ...VIDE, nature: "paiement", numero_facture: x[1], montant: montantFr(x[2]), resume: "Virement émis par l'AFDAS. Vérifiez qu'il est bien arrivé sur le compte." }));
    if (l.length) return l;
  }

  if (f === "Chorus Pro") {
    const l = [...t.matchAll(/la facture n°\s*([\w./-]+)\s+est pass[ée]e au statut\s+(.+?)\s*(?::\s*(.+?))?(?=\s+\d{14}\s|\s+Afin d'acquitter|\s+Cordialement|$)/gi)].map((x): Lecture => ({
      ...VIDE, nature: /rejet|suspend/.test(plat(x[2])) ? "paiement_bloque" : /paiement|payee/.test(plat(x[2])) ? "paiement" : "a_lire", numero_facture: x[1], resume: court(`Facture passée au statut « ${x[2]} »${x[3] ? ` : ${x[3]}` : ""}.`),
    }));
    if (l.length) return l;
  }

  if (f === "France Travail") {
    const numero = /n°\s*(\w{8,})/.exec(m.sujet)?.[1];
    if (numero && /demande d'aide/.test(s)) {
      const nature: Nature = /annul/.test(s) ? "annule" : /nouveau devis|complement|piece/.test(s) ? "complement" : /refus/.test(s) ? "refus" : /accept|accord/.test(s) ? "accord" : "a_lire";
      return [{ ...VIDE, nature, numero_dossier: numero, resume: court([m.sujet.split(/\s[-:]\s/).slice(1).join(" : ") || m.sujet, prendre(/Motif\s*:\s*(.+?)(?=\s+Vous avez la possibilit|\s+Pour s[ée]lectionner|\s+Cordialement|$)/)].filter(Boolean).join(". Motif : ")) }];
    }
  }

  const base = {
    ...VIDE,
    numero_dossier: prendre(/R[ée]f[ée]rence dossier\s*:\s*([\w-]{5,})/i) ?? /\bdossiers?\s*(?:n°\s*|:\s*)?((?=[A-Z0-9-]*\d{5})[A-Z0-9-]{6,})/i.exec(`${m.sujet} ${t}`)?.[1] ?? null,
    numero_facture: FACTURE.exec(`${m.sujet} ${t}`)?.[0] ?? null,
    formation: prendre(/Intitul[ée]\s*:\s*(.+?)(?=\s+Dispositif\s*:|\s+Raison sociale|\s+Madame|$)/)?.slice(0, 200) ?? null,
    entreprise: prendre(/Raison sociale Entreprise\s*:\s*(.+?)(?=\s+Madame|$)/i)?.slice(0, 200) ?? null,
  };
  const corps = t.replace(/^.*?(?:Bonjour|Madame, Monsieur)[^,]{0,60},\s*/i, ""), p = plat(corps);
  const resume = court(prendre(/motif\(s\) de non-conformit[ée]\s*:\s*(.+?)(?=\s*-{5,}|\s+Nous vous invitons|$)/i) ?? corps);
  // seulement le sujet pour les cas ambigus : le corps d'un mail écrit par une personne se lit
  const nature: Nature = /(paiement|virement).*(rejet|retourne)/.test(s) || /\br\.?i\.?b\.?\b.{0,40}(n'est plus|invalide|rejete)|virement nous a ete retourne/.test(p) ? "paiement_bloque"
    : /non conforme|complementaires?\b|pieces? manquantes?|a completer/.test(s) ? "complement"
    : /\b(comptes?|acces|cles?|rib|etablissement)\b/.test(s) ? "acces" : "a_lire";
  return [{ ...base, nature, montant: nature === "paiement_bloque" ? montantFr(new RegExp(`${NOMBRE}\\s*(?:€|euros?)`, "i").exec(t)?.[1]) : null, resume }];
}
