import type { Reseau } from "@/data/communication";

export type Alerte = { niveau: "bloquant" | "attention"; detail: string };

const REGLES: { motif: RegExp; niveau: Alerte["niveau"]; detail: string }[] = [
  { motif: /\bCPF\b|compte personnel de formation/i, niveau: "bloquant", detail: "Ne parlez pas du CPF : le démarchage sur le CPF est interdit, y compris sur les réseaux sociaux." },
  { motif: /gratuit|100 ?% (financ|pris)|enti[èe]rement financ|z[ée]ro reste|reste à charge (nul|z[ée]ro)|sans frais/i, niveau: "bloquant", detail: "Promesse de gratuité ou de financement total : le financement dépend de l'accord du financeur." },
  { motif: /(emploi|embauche|r[ée]ussite|dipl[ôo]me|titre|r[ée]sultat)s? garanti|garanti[re]?\w* (un |votre |l')?(emploi|embauche|r[ée]ussite|financement)/i, niveau: "bloquant", detail: "Aucune garantie d'emploi, de réussite ou de financement ne peut être promise." },
  { motif: /agr[ée]{1,3}s? (par|de) l['’][ÉEée]tat|agr[ée]ment de l['’][ÉEée]tat/i, niveau: "bloquant", detail: "La déclaration d'activité ne vaut pas agrément de l'État." },
  { motif: /\[[^\]]*\]|\bXX+\b/, niveau: "bloquant", detail: "Il reste un passage à compléter entre crochets." },
  { motif: /qualiopi/i, niveau: "attention", detail: "Si vous citez Qualiopi, précisez les catégories du certificat : « actions de formation » et « actions de formation par apprentissage »." },
  { motif: /\bjeunes?\b|moins de \d+ ans|dynamique|jeune (homme|femme)/i, niveau: "attention", detail: "Évitez les critères d'âge ou de sexe : ils peuvent être discriminatoires dans une offre." },
  { motif: /\bCACES\b.*obligatoire|obligatoire.*\bCACES\b/i, niveau: "attention", detail: "La loi impose une formation à la conduite et une autorisation de l'employeur, pas le CACES lui-même." },
  { motif: /n° ?1\b|\bleader\b|\bmeilleure?s?\b/i, niveau: "attention", detail: "Affirmation à prouver : gardez-la seulement si vous avez une source." },
];

const LIMITES: Record<Reseau, number> = { linkedin: 3000, facebook: 5000 };

/** Relecture automatique avant validation (publicité des organismes de formation : Code du travail, art. L6352-13). */
export function controlerPost(texte: string, reseau: Reseau): Alerte[] {
  const alertes = REGLES.filter((r) => r.motif.test(texte)).map(({ niveau, detail }) => ({ niveau, detail }) as Alerte);
  if (!texte.trim()) alertes.push({ niveau: "bloquant", detail: "Le texte est vide." });
  if (texte.length > LIMITES[reseau]) alertes.push({ niveau: "bloquant", detail: `Texte trop long : ${texte.length} caractères pour ${LIMITES[reseau]} au maximum.` });
  if (!/https?:\/\//.test(texte)) alertes.push({ niveau: "attention", detail: "Il n'y a pas de lien vers le formulaire." });
  return alertes;
}
export const bloque = (alertes: Alerte[]) => alertes.some((a) => a.niveau === "bloquant");
