export function dateFr(iso?: string | null) {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? iso + "T00:00:00" : iso);
  return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

export function dateHeureFr(iso?: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Paris" });
}

export function euros(n?: number | string | null) {
  if (n === null || n === undefined || n === "") return "—";
  return Number(n).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
}

/** Nombre de jours entre aujourd'hui et une date (négatif = dépassé). */
export function joursAvant(iso?: string | null) {
  if (!iso) return null;
  const d = new Date(iso + "T00:00:00");
  const t = new Date();
  t.setHours(0, 0, 0, 0);
  return Math.round((d.getTime() - t.getTime()) / 864e5);
}

export const STATUTS_DOSSIER: Record<string, string> = {
  a_preparer: "À préparer",
  depose: "Déposé",
  en_analyse: "En analyse",
  accorde: "Accordé",
  refuse: "Refusé",
  realise: "Réalisé",
  facture: "Facturé",
  paye: "Payé",
  annule: "Annulé",
};

export const TYPES_DOSSIER: Record<string, string> = {
  pdc: "Plan de développement (PDC)",
  alternance: "Apprentissage",
  contrat_pro: "Contrat de professionnalisation",
  cpf: "CPF (EDOF)",
  poei: "POEI (France Travail)",
  afpr: "AFPR (remplacée par la POEI)",
  agefice: "AGEFICE",
  faf: "FAF (FAFCEA, FIF PL…)",
  autofinancement: "Autofinancement",
  autre: "Autre",
};

export const STATUTS_TACHE: Record<string, string> = {
  a_faire: "À faire",
  en_cours: "En cours",
  bloque: "Bloqué",
  fait: "Fait",
};

export const ROLES: Record<string, string> = {
  direction: "Direction",
  gestion: "Gestion administrative",
  commercial: "Commercial",
  formateur: "Formateur",
};

/** Valeur texte d'un champ de formulaire, ou null si vide. */
export function champ(f: FormData, nom: string) {
  const v = f.get(nom);
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t === "" ? null : t;
}
