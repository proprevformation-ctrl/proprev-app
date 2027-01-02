import { normaliser } from "./texte";

/** Nombre de lettres à changer pour passer d'un mot à l'autre. */
function ecart(a: string, b: string) {
  let ligne = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const suite = [i];
    for (let j = 1; j <= b.length; j++) suite.push(Math.min(suite[j - 1] + 1, ligne[j] + 1, ligne[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    ligne = suite;
  }
  return ligne[b.length];
}

const mots = (t: string) => normaliser(t).split(/[^a-z0-9]+/).filter((m) => m.length > 1);

/**
 * De 0 à 1 : à quel point une recherche ressemble à un nom, un mail ou un téléphone.
 * Tolère l'ordre des mots et une orthographe approximative (« Naser Adala » pour « ADALLA Nasser »).
 */
export function ressemblance(recherche: string, fiche: string) {
  const r = mots(recherche), f = mots(fiche);
  if (!r.length || !f.length) return 0;
  const notes = r.map((m) => Math.max(...f.map((x) => {
    if (x === m) return 1;
    // un numéro ne ressemble pas à un autre : il est le même ou non
    if (/\d/.test(m) || /\d/.test(x)) return 0;
    return 1 - ecart(m, x) / Math.max(m.length, x.length);
  })));
  return notes.reduce((s, n) => s + n, 0) / notes.length;
}

/** Cache les numéros de sécurité sociale et les IBAN qui traîneraient dans une note. */
export function masquer(t: string) {
  return t
    .replace(/\b[A-Z]{2}\d{2}(?:[ .]?[A-Z0-9]{4}){3,7}(?:[ .]?[A-Z0-9]{1,4})?\b/g, "[IBAN masqué]")
    .replace(/(?<!\d)[1278][ .]?\d{2}[ .]?(?:0[1-9]|1[0-2]|[2-9]\d)[ .]?(?:\d{2}|2[AB])[ .]?\d{3}[ .]?\d{3}(?:[ .]?\d{2})?(?!\d)/gi, "[numéro de sécurité sociale masqué]");
}
