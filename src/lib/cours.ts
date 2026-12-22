export type Question = { enonce: string; choix: { texte: string; juste: boolean }[] };
export const TYPES_LECON: Record<string, string> = { texte: "Texte", video: "Vidéo", document: "Document PDF", quiz: "Quiz" };

/**
 * Quiz écrit en texte simple : l'énoncé, puis un choix par ligne (« * » bonne réponse, « - » mauvaise),
 * une ligne vide entre deux questions.
 */
export function lireQuiz(texte: string): { questions: Question[] } | { erreur: string } {
  const blocs = texte.replace(/\r/g, "").split(/\n\s*\n/).map((b) => b.split("\n").map((l) => l.trim()).filter(Boolean)).filter((b) => b.length);
  if (!blocs.length) return { erreur: "Écrivez au moins une question." };
  const questions: Question[] = [];
  for (const b of blocs) {
    const choix = b.filter((l) => /^[*-]/.test(l)).map((l) => ({ texte: l.slice(1).trim(), juste: l[0] === "*" }));
    const enonce = b.filter((l) => !/^[*-]/.test(l)).join(" ");
    if (!enonce) return { erreur: "Une question n'a pas d'énoncé." };
    if (choix.length < 2 || choix.some((c) => !c.texte)) return { erreur: `« ${enonce} » : il faut au moins deux choix.` };
    if (!choix.some((c) => c.juste)) return { erreur: `« ${enonce} » : marquez la bonne réponse avec une étoile (*).` };
    questions.push({ enonce, choix });
  }
  return { questions };
}
export const ecrireQuiz = (q: Question[] | null) => (q ?? []).map((x) => [x.enonce, ...x.choix.map((c) => `${c.juste ? "*" : "-"} ${c.texte}`)].join("\n")).join("\n\n");

/** Une question est juste si toutes les bonnes réponses, et seulement elles, sont cochées. */
export function corriger(questions: Question[], reponses: number[][]) {
  const justes = questions.map((q, i) => q.choix.every((c, j) => c.juste === (reponses[i] ?? []).includes(j)));
  return { justes, score: Math.round((justes.filter(Boolean).length / questions.length) * 100) };
}

/** Adresse du lecteur intégré pour YouTube et Vimeo ; null pour les autres sites (lien simple). */
export function lecteurVideo(url: string) {
  try {
    const u = new URL(url);
    const hote = u.hostname.replace(/^(www|m)\./, "");
    const yt = hote === "youtu.be" ? u.pathname.slice(1) : hote === "youtube.com" ? (u.searchParams.get("v") ?? /^\/(?:embed|shorts|live)\/([^/]+)/.exec(u.pathname)?.[1]) : null;
    if (yt && /^[\w-]{6,20}$/.test(yt)) return `https://www.youtube-nocookie.com/embed/${yt}`;
    const vimeo = hote === "vimeo.com" ? /^\/(\d+)/.exec(u.pathname)?.[1] : null;
    if (vimeo) return `https://player.vimeo.com/video/${vimeo}?dnt=1`;
  } catch { /* adresse invalide */ }
  return null;
}
export const urlHttps = (u: string | null) => { try { return u && new URL(u).protocol === "https:" ? u : null; } catch { return null; } };

export function duree(secondes: number) {
  const m = Math.round(secondes / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
}
