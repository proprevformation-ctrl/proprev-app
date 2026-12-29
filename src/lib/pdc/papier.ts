import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage } from "pdf-lib";
import type { Donnees } from "@/data/alternance";
import { LOGO_JPEG } from "@/data/logo";
import { COORDONNEES } from "@/data/pdc";
import type { Zone } from "../pdfTexte";
import { latin } from "../signature";

const L = 595.28, H = 841.89, M = 51, LARGEUR = L - 2 * M, HAUT = H - 112, BAS = 92;
export const VERT = rgb(0.122, 0.302, 0.239), VERT_VIF = rgb(0.13, 0.47, 0.27), ROUGE = rgb(0.75, 0.1, 0.1), BLEU = rgb(0.18, 0.45, 0.71);
const NOIR = rgb(0, 0, 0), GRIS = rgb(0.4, 0.4, 0.4), TRAIT = rgb(0.45, 0.6, 0.54), BLANC = rgb(1, 1, 1);

/** Un morceau de texte ; entre crochets, il est en gras : ["Durée"]. */
export type Morceau = string | [string];
export type Cellule = { t?: string; gras?: boolean; images?: PDFImage[]; /** Petite mention en bas de la case, sous la signature. */ note?: string };
type Style = { taille?: number; x?: number; largeur?: number; apres?: number; centre?: boolean; droite?: boolean; italique?: boolean; couleur?: ReturnType<typeof rgb> };

/** Largeur telle qu'elle sera dessinée : pdf-lib mesure avec le crénage des lettres, mais écrit sans. */
const mesure = (f: PDFFont, t: string, taille: number) => Array.from(t).reduce((l, c) => l + f.widthOfTextAtSize(c, taille), 0);

/** Papier à en-tête des modèles PROPREV (logo en haut, coordonnées en bas de chaque page) et de quoi le remplir. */
export async function nouveauPapier(titre: string, o: Donnees) {
  const doc = await PDFDocument.create();
  doc.setTitle(titre); doc.setLanguage("fr-FR");
  const [n, g, i] = await Promise.all([StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.HelveticaOblique].map((f) => doc.embedFont(f)));
  const logo = await doc.embedJpg(LOGO_JPEG);
  const pied = [
    `${o.denomination} — ${COORDONNEES.adresse} — Siret : ${o.siret} — APE : ${COORDONNEES.ape}`,
    `Tél : ${COORDONNEES.telephone} — ${COORDONNEES.courriel}`,
    `Déclaration d'activité n° ${o.nda} auprès de la DRIEETS ${o.region} — Cet enregistrement ne vaut pas agrément de l'État`,
  ];
  const ajouter = () => {
    const p = doc.addPage([L, H]);
    p.drawImage(logo, { x: L / 2 - 28, y: H - 99, width: 56, height: 57.5 });
    p.drawLine({ start: { x: M, y: 78 }, end: { x: L - M, y: 78 }, thickness: 1.2, color: VERT });
    pied.map(latin).forEach((t, k) => { const s = Math.min(7.5, (LARGEUR / mesure(n, t, 100)) * 100); p.drawText(t, { x: (L - mesure(n, t, s)) / 2, y: 67 - k * 11, size: s, font: n, color: GRIS }); });
    return p;
  };
  let page = ajouter(), y = HAUT;
  const nouvellePage = () => { page = ajouter(); y = HAUT; };
  const place = (h: number) => { if (y - h < BAS) nouvellePage(); };

  type Mot = { t: string; f: PDFFont; colle: boolean };
  const couper = (morceaux: Morceau[], base: PDFFont, taille: number, largeur: number) => {
    const lignes: Mot[][] = [[]];
    let reste = largeur, colle = true;
    const poser = (t: string, f: PDFFont) => {
      const l = mesure(f, t, taille), esp = colle || !lignes.at(-1)!.length ? 0 : mesure(base, " ", taille);
      if (l > largeur && t.length > 1) { // mot plus long que la ligne
        let k = t.length;
        while (k > 1 && mesure(f, t.slice(0, k), taille) > largeur) k--;
        poser(t.slice(0, k), f); colle = false; poser(t.slice(k), f);
        return;
      }
      if (l + esp > reste && lignes.at(-1)!.length) { lignes.push([]); reste = largeur; lignes.at(-1)!.push({ t, f, colle: true }); reste -= l; } else { lignes.at(-1)!.push({ t, f, colle: colle || !lignes.at(-1)!.length }); reste -= l + esp; }
      colle = true;
    };
    for (const m of morceaux) {
      const f = typeof m === "string" ? base : g, t = latin(typeof m === "string" ? m : m[0]);
      t.split(" ").forEach((mot, k) => { if (k) colle = false; if (mot) poser(mot, f); });
    }
    return lignes;
  };
  const longueur = (l: Mot[], base: PDFFont, taille: number) => l.reduce((s, m) => s + mesure(m.f, m.t, taille) + (m.colle ? 0 : mesure(base, " ", taille)), 0);

  const texte = (t: Morceau | Morceau[], s: Style = {}) => {
    // un seul morceau en gras s'écrit [["texte"]] ou ["texte"]
    const taille = s.taille ?? 10, base = s.italique ? i : n, x = s.x ?? M, largeur = s.largeur ?? L - M - x;
    for (const l of couper(Array.isArray(t) && typeof t[0] !== "string" || Array.isArray(t) && t.length > 1 ? (t as Morceau[]) : [t as Morceau], base, taille, largeur)) {
      place(taille * 1.4); y -= taille * 1.4;
      const w = longueur(l, base, taille);
      let cx = s.centre ? x + (largeur - w) / 2 : s.droite ? x + largeur - w : x;
      for (const m of l) {
        if (!m.colle) cx += mesure(base, " ", taille);
        page.drawText(m.t, { x: cx, y: y + taille * 0.3, size: taille, font: m.f, color: s.couleur ?? NOIR });
        cx += mesure(m.f, m.t, taille);
      }
    }
    y -= s.apres ?? 5;
  };
  const tableau = (entetes: string[], lignes: Cellule[][], largeurs: number[], hauteur: number) => {
    const taille = 8.5, total = largeurs.reduce((a, b) => a + b, 0), ls = largeurs.map((l) => (l / total) * LARGEUR);
    const rang = (cs: Cellule[], tete: boolean) => {
      const textes = cs.map((c, k) => (c.t ?? "").split("\n").flatMap((t) => couper([tete || c.gras ? [t] : t], n, taille, ls[k] - 8)));
      const h = Math.max(tete ? 0 : hauteur, ...textes.map((t) => t.length * 12 + 10));
      place(h);
      let x = M;
      cs.forEach((c, k) => {
        page.drawRectangle({ x, y: y - h, width: ls[k], height: h, borderColor: TRAIT, borderWidth: 0.6, color: tete ? VERT : undefined });
        const haut = y - (h - textes[k].length * 12) / 2;
        textes[k].forEach((l, j) => {
          let cx = x + (ls[k] - longueur(l, n, taille)) / 2;
          for (const m of l) { if (!m.colle) cx += mesure(n, " ", taille); page.drawText(m.t, { x: cx, y: haut - 9 - j * 12, size: taille, font: m.f, color: tete ? BLANC : NOIR }); cx += mesure(m.f, m.t, taille); }
        });
        const notes = (c.note ?? "").split("\n").filter(Boolean).map(latin), bas = notes.length * 7;
        notes.forEach((t, j) => page.drawText(t, { x: x + (ls[k] - mesure(n, t, 6)) / 2, y: y - h + 3.5 + (notes.length - 1 - j) * 7, size: 6, font: n, color: GRIS }));
        const nb = c.images?.length ?? 0;
        c.images?.forEach((im, j) => { const l = (ls[k] - 8) / nb, t = im.scaleToFit(l - 4, h - 8 - bas); page.drawImage(im, { x: x + 4 + j * l + (l - t.width) / 2, y: y - h + bas + (h - bas - t.height) / 2, ...t }); });
        x += ls[k];
      });
      y -= h;
    };
    rang(entetes.map((t) => ({ t })), true);
    lignes.forEach((l) => rang(l, false));
    y -= 14;
  };
  return {
    doc, texte, nouvellePage, tableau,
    espace: (h: number) => { y -= h; },
    /** Garde ensemble ce qui suit : change de page s'il reste moins de `h` points. */
    reserver: place,
    grandTitre: (t: string, sous: string, couleur = NOIR) => { texte([[t]], { taille: 16, centre: true, couleur, apres: sous ? 3 : 8 }); if (sous) texte(sous, { taille: 8, centre: true, apres: 8 }); },
    article: (t: string) => {
      place(48); y -= 7; texte([[t]], { taille: 10.5, apres: 1 });
      page.drawLine({ start: { x: M, y }, end: { x: L - M, y }, thickness: 0.6, color: GRIS }); y -= 5;
    },
    puces: (ls: string[], gras = false) => { ls.forEach((t) => { place(14); const p = page, y0 = y; texte(gras ? [[t]] : t, { x: M + 24, apres: 1 }); p.drawText("•", { x: M + 12, y: y0 - 11, size: 10, font: n }); }); y -= 5; },
    /** Texte centré en gras dans un cadre de couleur. */
    cadre: (ls: string[], couleur: ReturnType<typeof rgb>) => {
      const x = M + 36, l = LARGEUR - 72, lignes = ls.flatMap((t) => couper([[t]], n, 12, l - 20)), h = lignes.length * 18 + 16;
      place(h + 8);
      page.drawRectangle({ x, y: y - h, width: l, height: h, borderColor: couleur, borderWidth: 1.4 });
      lignes.forEach((m, k) => { let cx = x + (l - longueur(m, n, 12)) / 2; for (const w of m) { if (!w.colle) cx += mesure(n, " ", 12); page.drawText(w.t, { x: cx, y: y - 21 - k * 18, size: 12, font: w.f }); cx += mesure(w.f, w.t, 12); } });
      y -= h + 10;
    },
    /** Place libre pour une signature et un cachet ; renvoie son emplacement. */
    zone: (x: number, l: number, h: number): Zone => { place(h); y -= h; return { page: doc.getPageCount() - 1, x, y, l, h }; },
    signatures: (cadres: { titre: string; lignes: string[] }[]): Zone[] => {
      const h = 112, l = (LARGEUR - 16 * (cadres.length - 1)) / cadres.length;
      place(h + 4); y -= h;
      return cadres.map((c, k) => {
        const x = M + k * (l + 16);
        page.drawRectangle({ x, y, width: l, height: h, borderColor: GRIS, borderWidth: 0.7 });
        page.drawText(latin(c.titre), { x: x + 7, y: y + h - 14, size: 9, font: g });
        c.lignes.forEach((t, j) => page.drawText(latin(t), { x: x + 7, y: y + h - 26 - j * 10, size: 8, font: n }));
        return { page: doc.getPageCount() - 1, x: x + 7, y: y + 4, l: l - 14, h: h - 34 - c.lignes.length * 8 };
      });
    },
    /** Ajoute les pages d'un autre PDF, telles quelles. */
    joindre: async (octets: Uint8Array) => { const src = await PDFDocument.load(octets); (await doc.copyPages(src, src.getPageIndices())).forEach((p) => doc.addPage(p)); },
  };
}
export const MARGE = M, LARGEUR_UTILE = LARGEUR;
