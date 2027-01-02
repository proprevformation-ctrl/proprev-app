import IMAGES from "./images-cours.json";

/** Images des cours : fichier dans public/cours-images, avec l'auteur et la licence à afficher. */
export type ImageCours = { alt: string; auteur: string; licence: string; source: string };
export const images = IMAGES as Record<string, ImageCours>;

export type Activite =
  | { type: "cartes"; consigne: string; cartes: { recto: string; verso: string }[] }
  | { type: "tri"; consigne: string; categories: string[]; items: { texte: string; categorie: number }[]; explication?: string }
  | { type: "ordre"; consigne: string; etapes: string[]; explication?: string }
  | { type: "vraifaux"; consigne: string; items: { texte: string; vrai: boolean; explication: string }[] }
  | { type: "calcul"; consigne: string; items: { question: string; reponse: number; unite: string; explication: string }[] }
  | { type: "choix"; consigne: string; situation: string; options: { texte: string; bon: boolean; suite: string }[] };
export type TypeActivite = Activite["type"];
export const TYPES_ACTIVITE: Record<TypeActivite, string> = {
  cartes: "Cartes mémoire", tri: "Jeu de tri", ordre: "Remettre en ordre", vraifaux: "Vrai ou faux", calcul: "Défi calcul", choix: "À vous de décider",
};

/** Nombre écrit à la française : « 1 250,50 », ou durée : « 2 h 30 » vaut 2,5. */
export const nombre = (t: string) => { const h = /^\s*(\d+)\s*(?:h|:)\s*([0-5]?\d)?\s*$/i.exec(t); if (h) return Number(h[1]) + Number(h[2] ?? 0) / 60; const n = t.replace(/[\s\u00a0\u202f€%]/g, "").replace("−", "-").replace(",", "."); return n && !isNaN(Number(n)) ? Number(n) : null; };
/** Juste à l'arrondi près : 0,5 % d'écart, ou un centime pour les petits nombres. */
export const bonCalcul = (donne: number, attendu: number) => Math.abs(donne - attendu) <= Math.max(Math.abs(attendu) * 0.005, 0.011);

/**
 * Lit une activité écrite dans une leçon entre « :::type Consigne » et « ::: ». Renvoie un message clair si elle est mal écrite.
 * cartes : « recto | verso » ; tri : « # catégorie » puis « - élément | numéro de la catégorie » ; ordre : « 1. étape » dans le bon ordre ;
 * vraifaux : « V | phrase | explication » ou « F | … » ; calcul : « question | 45,5 | € | explication » ;
 * choix : la situation, puis « * bonne décision | conséquence » et « - autre décision | conséquence ».
 */
export function lireActivite(type: string, consigne: string, corps: string): Activite | { erreur: string } {
  const l = corps.split("\n").map((x) => x.trim()).filter(Boolean);
  const non = (t: string) => ({ erreur: `Activité « ${type} ${consigne} » : ${t}` });
  const explication = l.filter((x) => x.startsWith("> ")).map((x) => x.slice(2)).join(" ") || undefined;
  const colonnes = l.map((x) => x.split("|").map((c) => c.trim()));
  if (!consigne) return non("il manque la consigne.");
  if (type === "cartes") {
    if (l.length < 2 || colonnes.some((c) => c.length !== 2 || c.some((x) => !x))) return non("écrivez au moins deux cartes « recto | verso ».");
    return { type, consigne, cartes: colonnes.map(([recto, verso]) => ({ recto, verso })) };
  }
  if (type === "tri") {
    const categories: string[] = [], items: { texte: string; categorie: number }[] = [];
    for (const x of l) if (x.startsWith("# ")) categories.push(x.slice(2)); else if (x.startsWith("- ")) { const [texte, n] = x.slice(2).split("|").map((y) => y.trim()); items.push({ texte, categorie: Number(n) - 1 }); }
    if (categories.length < 2 || categories.length > 4 || items.length < 3 || items.some((i) => !i.texte || !categories[i.categorie])) return non("il faut deux à quatre catégories « # » et au moins trois éléments « - élément | numéro de la catégorie ».");
    return { type, consigne, categories, items, explication };
  }
  if (type === "ordre") {
    const etapes = l.filter((x) => /^\d+\. /.test(x)).map((x) => x.replace(/^\d+\. /, ""));
    if (etapes.length < 3) return non("il faut au moins trois étapes « 1. ».");
    return { type, consigne, etapes, explication };
  }
  if (type === "vraifaux") {
    if (l.length < 2 || colonnes.some((c) => c.length !== 3 || !/^[VF]$/.test(c[0]) || !c[1] || !c[2])) return non("écrivez « V | phrase | explication » ou « F | phrase | explication ».");
    return { type, consigne, items: colonnes.map(([v, texte, explication]) => ({ vrai: v === "V", texte, explication })) };
  }
  if (type === "calcul") {
    if (!l.length || colonnes.some((c) => c.length !== 4 || nombre(c[1]) === null || !c[3])) return non("écrivez « question | réponse | unité | explication ».");
    return { type, consigne, items: colonnes.map(([question, r, unite, explication]) => ({ question, reponse: nombre(r)!, unite, explication })) };
  }
  if (type === "choix") {
    const lignes = l.filter((x) => /^[*-] /.test(x)), situation = l.filter((x) => !/^[*-] /.test(x)).join("\n");
    const options = lignes.map((x) => { const [texte, suite] = x.slice(2).split("|").map((c) => c.trim()); return { texte, suite, bon: x[0] === "*" }; });
    if (!situation || options.length < 2 || options.some((o) => !o.suite) || !options.some((o) => o.bon)) return non("écrivez la situation, puis « * décision | conséquence » et « - décision | conséquence ».");
    return { type, consigne, situation, options };
  }
  return non(`type inconnu (${Object.keys(TYPES_ACTIVITE).join(", ")}).`);
}

export type Partie = { genre: "texte" | "correction"; texte: string } | { genre: "activite"; activite: Activite } | { genre: "image"; nom: string; legende: string };

/** Découpe une leçon en textes, corrections, activités et images. Les erreurs sont signalées au chargement du cours. */
export function decouper(contenu: string): { parties: Partie[]; erreurs: string[] } {
  const parties: Partie[] = [], erreurs: string[] = [];
  const re = /^:::(\w+)[ \t]*(.*)\n([\s\S]*?)^:::[ \t]*$|^!\[([^\]\n]*)\]\(([\w-]+)\)[ \t]*$/gm;
  const texte = contenu.replace(/\r/g, "");
  let fin = 0;
  const suite = (t: string) => { if (t.trim()) parties.push({ genre: "texte", texte: t }); };
  for (const m of texte.matchAll(re)) {
    suite(texte.slice(fin, m.index));
    fin = m.index + m[0].length;
    if (m[5]) { if (images[m[5]]) parties.push({ genre: "image", nom: m[5], legende: m[4] }); else erreurs.push(`Image inconnue : ${m[5]}.`); continue; }
    if (m[1] === "correction") { parties.push({ genre: "correction", texte: m[3] }); continue; }
    const a = lireActivite(m[1], m[2].trim(), m[3]);
    if ("erreur" in a) { erreurs.push(a.erreur); suite(m[3]); } else parties.push({ genre: "activite", activite: a });
  }
  const reste = texte.slice(fin);
  if (/^:::/m.test(reste)) erreurs.push("Un bloc « ::: » n'est pas fermé.");
  suite(reste);
  return { parties, erreurs };
}

/** Mélange toujours pareil pour un même texte : le serveur et le navigateur affichent le même ordre. */
export function melanger<T>(t: T[], graine: string): number[] {
  let h = 2166136261;
  for (const c of graine) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const r = t.map((_, i) => i);
  for (let i = r.length - 1; i > 0; i--) { h = Math.imul(h ^ (h >>> 15), 2246822519) + i; const j = (h >>> 0) % (i + 1); [r[i], r[j]] = [r[j], r[i]]; }
  return r.every((x, i) => x === i) && r.length > 1 ? [...r.slice(1), r[0]] : r;
}
