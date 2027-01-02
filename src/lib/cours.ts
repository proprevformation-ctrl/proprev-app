import { decouper } from "./activites";

export type Question = { enonce: string; choix: { texte: string; juste: boolean }[]; explication?: string };
export const TYPES_LECON: Record<string, string> = { texte: "Texte", video: "Vidéo", document: "Document PDF", quiz: "Quiz" };

/**
 * Quiz écrit en texte simple : l'énoncé, puis un choix par ligne (« * » bonne réponse, « - » mauvaise),
 * une explication facultative montrée après la réponse (« > »), une ligne vide entre deux questions.
 */
export function lireQuiz(texte: string): { questions: Question[] } | { erreur: string } {
  const blocs = texte.replace(/\r/g, "").split(/\n\s*\n/).map((b) => b.split("\n").map((l) => l.trim()).filter(Boolean)).filter((b) => b.length);
  if (!blocs.length) return { erreur: "Écrivez au moins une question." };
  const questions: Question[] = [];
  for (const b of blocs) {
    const choix = b.filter((l) => /^[*-]/.test(l)).map((l) => ({ texte: l.slice(1).trim(), juste: l[0] === "*" }));
    const explication = b.filter((l) => l[0] === ">").map((l) => l.slice(1).trim()).join(" ");
    const enonce = b.filter((l) => !/^[*>-]/.test(l)).join(" ");
    if (!enonce) return { erreur: "Une question n'a pas d'énoncé." };
    if (choix.length < 2 || choix.some((c) => !c.texte)) return { erreur: `« ${enonce} » : il faut au moins deux choix.` };
    if (!choix.some((c) => c.juste)) return { erreur: `« ${enonce} » : marquez la bonne réponse avec une étoile (*).` };
    questions.push({ enonce, choix, ...(explication && { explication }) });
  }
  return { questions };
}
export const ecrireQuiz = (q: Question[] | null) => (q ?? []).map((x) => [x.enonce, ...x.choix.map((c) => `${c.juste ? "*" : "-"} ${c.texte}`), ...(x.explication ? [`> ${x.explication}`] : [])].join("\n")).join("\n\n");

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

export type LeconPreparee = { titre: string; type: "texte" | "quiz"; duree_minutes: number; seuil: number; contenu: string | null; questions: Question[] | null };

/**
 * Cours préparé dans un fichier texte : « # Titre », une description, puis une ligne par leçon :
 * « === texte | 25 | Titre » ou « === quiz | 10 | 70 | Titre » (minutes, puis score à atteindre), suivie de son contenu.
 */
export function lireFichierCours(texte: string): { titre: string; description: string | null; lecons: LeconPreparee[] } | { erreur: string } {
  const [tete, ...blocs] = texte.replace(/^\uFEFF/, "").replace(/\r/g, "").split(/^(?==== )/m);
  const titre = /^# (.+)$/m.exec(tete)?.[1].trim();
  if (!titre) return { erreur: "Le fichier doit commencer par le titre du cours (« # Titre »)." };
  if (!blocs.length) return { erreur: "Le fichier ne contient aucune leçon." };
  const lecons: LeconPreparee[] = [];
  for (const b of blocs) {
    const fin = b.indexOf("\n") < 0 ? b.length : b.indexOf("\n");
    const [type, minutes, ...reste] = b.slice(4, fin).split("|").map((x) => x.trim());
    const corps = b.slice(fin).trim(), duree_minutes = Number(minutes);
    const seuil = type === "quiz" ? Number(reste.shift()) : 70, nom = reste.join(" | ");
    if (!nom || !["texte", "quiz"].includes(type) || !Number.isInteger(duree_minutes) || duree_minutes < 1 || !Number.isInteger(seuil) || seuil < 0 || seuil > 100) return { erreur: `Ligne de leçon incorrecte : « ${b.slice(0, fin)} ».` };
    if (!corps) return { erreur: `« ${nom} » est vide.` };
    if (type === "texte") {
      const { erreurs } = decouper(corps);
      if (erreurs.length) return { erreur: `« ${nom} » : ${erreurs[0]}` };
    }
    if (type === "texte") { lecons.push({ titre: nom, type, duree_minutes, seuil, contenu: corps, questions: null }); continue; }
    // une image placée avant la première question illustre le questionnaire
    const image = /^!\[[^\]\n]*\]\([^)\n]*\)(?=\s*(\n|$))/.exec(corps)?.[0] ?? "";
    const { erreurs } = decouper(image), q = lireQuiz(corps.slice(image.length));
    if (erreurs.length) return { erreur: `« ${nom} » : ${erreurs[0]}` };
    if ("erreur" in q) return { erreur: `« ${nom} » : ${q.erreur}` };
    lecons.push({ titre: nom, type: "quiz", duree_minutes, seuil, contenu: image || null, questions: q.questions });
  }
  return { titre, description: tete.replace(/^# .+$/m, "").trim() || null, lecons };
}

/** Étapes d'un cours : les leçons « 3. Titre » d'une même séquence vont ensemble, les autres restent seules. */
export function etapes<L extends { titre: string }>(lecons: L[]) {
  const r: { numero: string | null; titre: string; lecons: L[] }[] = [];
  for (const l of lecons) {
    const m = /^(\d+)\. (.+)$/.exec(l.titre), derniere = r.at(-1);
    if (m && derniere?.numero === m[1]) derniere.lecons.push(l);
    else r.push({ numero: m?.[1] ?? null, titre: m?.[2] ?? l.titre, lecons: [l] });
  }
  return r;
}

type Avancee = { type: string; termine: boolean; score: number | null };
/** Points et badges, calculés sur les leçons vraiment terminées : rien à enregistrer en plus. */
export function recompenses(lecons: Avancee[]) {
  const finies = lecons.filter((l) => l.termine), parfaits = finies.filter((l) => l.type === "quiz" && l.score === 100).length;
  const part = lecons.length ? finies.length / lecons.length : 0;
  const points = finies.reduce((t, l) => t + (l.type === "quiz" ? (l.score === 100 ? 30 : 20) : 10), 0);
  const grade = part === 1 ? "Expert du module" : part >= 0.66 ? "Exploitant confirmé" : part >= 0.33 ? "Exploitant" : part > 0 ? "Apprenti exploitant" : "Prêt au départ";
  const badges = [
    { signe: "🚦", nom: "Premier départ", regle: "terminer une leçon", obtenu: finies.length > 0 },
    { signe: "🎯", nom: "Sans faute", regle: "un quiz à 100 %", obtenu: parfaits > 0 },
    { signe: "🛣️", nom: "Mi-parcours", regle: "la moitié des leçons", obtenu: part >= 0.5 },
    { signe: "🏅", nom: "Série parfaite", regle: "cinq quiz à 100 %", obtenu: parfaits >= 5 },
    { signe: "🏁", nom: "Arrivée", regle: "toutes les leçons", obtenu: part === 1 },
  ];
  return { points, grade, badges };
}
