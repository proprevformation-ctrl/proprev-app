/** Minuscules sans accents ni ponctuation typographique : sert à la recherche et au contrôle des citations. */
export function normaliser(t: string) {
  return t
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/œ/g, "oe").replace(/æ/g, "ae")
    .replace(/[’‘`´]/g, "'").replace(/[«»“”"]/g, " ").replace(/[‐-―]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

const TAILLE = 1400;

/** Coupe un texte en passages d'environ 1 400 caractères, aux paragraphes puis aux phrases, avec un léger recouvrement. */
export function decouper(texte: string): string[] {
  const propre = texte.replace(/\u0000/g, "").replace(/\r/g, "").replace(/[ \t\u00a0]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!propre) return [];
  const morceaux = propre.split(/\n+/).flatMap((p) => {
    if (p.length <= TAILLE) return [p];
    const phrases = p.split(/(?<=[.!?;:]) /);
    return phrases.flatMap((s) => s.match(new RegExp(`[\\s\\S]{1,${TAILLE}}`, "g")) ?? []);
  });
  const passages: string[] = [];
  let courant: string[] = [];
  let taille = 0;
  for (const m of morceaux) {
    if (taille && taille + m.length > TAILLE) {
      passages.push(courant.join("\n"));
      // le dernier morceau est répété s'il est court : une liste garde son titre
      const dernier = courant[courant.length - 1];
      courant = dernier.length < 200 && courant.length > 1 ? [dernier] : [];
      taille = courant.reduce((n, x) => n + x.length + 1, 0);
    }
    courant.push(m);
    taille += m.length + 1;
  }
  if (courant.length) passages.push(courant.join("\n"));
  return passages;
}
