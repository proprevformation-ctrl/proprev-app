import { normaliser } from "./texte";

export type Passage = { id: number; texte: string; titre: string; lien: string | null; modifie_le: string | null; a_confirmer: boolean };
export type Source = { titre: string; lien: string | null; extrait: string; modifie_le: string | null };
export type Sortie = {
  statut: "repondu" | "a_confirmer" | "direction" | "precision";
  reponse: string;
  citations: { passage: string; extrait: string }[];
  motif: string;
};
export type Verdict = { statut: Sortie["statut"]; reponse: string | null; sources: Source[]; motif: string | null };

/**
 * Dernier mot sur la réponse, hors de l'IA : chaque citation doit se retrouver mot pour mot dans un document lu.
 * Sans preuve, la réponse n'est pas montrée et la question part à la direction.
 */
export function verdict(s: Sortie, passages: Map<string, Passage>, documentsAJour: boolean): Verdict {
  const motif = s.motif.trim() || null;
  if (s.statut === "precision") return { statut: "precision", reponse: s.reponse.trim(), sources: [], motif: null };
  if (s.statut === "direction") return { statut: "direction", reponse: null, sources: [], motif: motif ?? "Aucun document ne permet de répondre avec certitude." };

  const sources: Source[] = [];
  const cites: Passage[] = [];
  for (const c of s.citations) {
    const p = passages.get(c.passage);
    const extrait = normaliser(c.extrait);
    if (!p || extrait.length < 15 || !normaliser(p.texte).includes(extrait)) {
      return { statut: "direction", reponse: null, sources: [], motif: "La réponse proposée citait un passage introuvable dans les documents : elle a été écartée." };
    }
    cites.push(p);
    sources.push({ titre: p.titre, lien: p.lien, extrait: c.extrait.trim(), modifie_le: p.modifie_le });
  }
  if (!sources.length || !s.reponse.trim()) return { statut: "direction", reponse: null, sources: [], motif: "Aucun document ne vient appuyer la réponse." };

  const raisons = [
    s.statut === "a_confirmer" ? motif ?? "Les documents ne permettent pas d'être certain." : null,
    cites.some((p) => p.a_confirmer) ? "Une des sources est elle-même marquée « à confirmer »." : null,
    documentsAJour ? null : "La dernière mise à jour des documents n'a pas abouti : une version plus récente existe peut-être.",
  ].filter(Boolean);
  return { statut: raisons.length ? "a_confirmer" : "repondu", reponse: s.reponse.trim(), sources, motif: raisons.join(" ") || null };
}
