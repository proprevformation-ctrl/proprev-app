import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { latin } from "./signature";

export type Zone = { page: number; x: number; y: number; l: number; h: number };
const L = 595.28, H = 841.89, M = 50, GRIS = rgb(0.4, 0.4, 0.4), TRAIT = rgb(0.7, 0.7, 0.7);

/** Petit traitement de texte pour les PDF en format portrait : paragraphes, tableaux et cadres de signature, avec saut de page. */
export async function nouveauDocument(titre: string, pied: string) {
  const doc = await PDFDocument.create();
  doc.setTitle(titre); doc.setLanguage("fr-FR");
  const n = await doc.embedFont(StandardFonts.Helvetica), g = await doc.embedFont(StandardFonts.HelveticaBold);
  let page = doc.addPage([L, H]), y = H - M;
  const place = (h: number) => { if (y - h < M) { page = doc.addPage([L, H]); y = H - M; } };
  const couper = (t: string, police: PDFFont, taille: number, largeur: number) => {
    const lignes: string[] = [];
    for (const para of t.split("\n")) {
      let ligne = "";
      for (let mot of latin(para).split(" ")) {
        while (police.widthOfTextAtSize(mot, taille) > largeur && mot.length > 1) { // mot plus long que la ligne
          let k = mot.length;
          while (k > 1 && police.widthOfTextAtSize(mot.slice(0, k), taille) > largeur) k--;
          if (ligne) { lignes.push(ligne); ligne = ""; }
          lignes.push(mot.slice(0, k)); mot = mot.slice(k);
        }
        const essai = ligne ? `${ligne} ${mot}` : mot;
        if (police.widthOfTextAtSize(essai, taille) > largeur) { lignes.push(ligne); ligne = mot; } else ligne = essai;
      }
      lignes.push(ligne);
    }
    return lignes;
  };
  const texte = (t: string, o: { gras?: boolean; taille?: number; gris?: boolean; apres?: number; x?: number; largeur?: number } = {}) => {
    const taille = o.taille ?? 9.5, police = o.gras ? g : n, x = o.x ?? M;
    for (const l of couper(t, police, taille, o.largeur ?? L - M - x)) {
      place(taille * 1.4); y -= taille * 1.4;
      page.drawText(l, { x, y: y + taille * 0.3, size: taille, font: police, color: o.gris ? GRIS : rgb(0, 0, 0) });
    }
    y -= o.apres ?? 5;
  };
  return {
    texte,
    /** `suite` : hauteur de ce qui doit rester sous le titre, sur la même page. */
    titre: (t: string, suite = 22) => { place(24 + suite); y -= 8; texte(t, { gras: true, taille: 11 }); },
    espace: (h: number) => { y -= h; },
    nouvellePage: () => { page = doc.addPage([L, H]); y = H - M; },
    /** Les nombres (colonnes après la première) sont alignés à droite, sauf avec `gauche`. Sans en-têtes, la première colonne est en gras. */
    tableau: (entetes: string[], lignes: string[][], largeurs: number[], totalEnGras = false, gauche = false) => {
      const taille = 8.5, ligne = (cellules: string[], gras: boolean) => {
        const police = (i: number) => (gras || (!entetes.length && !i) ? g : n), cs = cellules.map((c, i) => couper(c, police(i), taille, largeurs[i] - 8));
        // une cellule plus haute qu'une page continue sur la suivante
        const max = 60, reste = cs.map((c) => c.splice(max)), h = Math.max(...cs.map((c) => c.length)) * 11 + 7;
        place(h);
        let x = M;
        cs.forEach((c, i) => {
          page.drawRectangle({ x, y: y - h, width: largeurs[i], height: h, borderColor: TRAIT, borderWidth: 0.6 });
          c.forEach((l, k) => page.drawText(l, { x: i && !gauche ? x + largeurs[i] - 4 - police(i).widthOfTextAtSize(l, taille) : x + 4, y: y - 12 - k * 11, size: taille, font: police(i) }));
          x += largeurs[i];
        });
        y -= h;
        if (reste.some((c) => c.length)) ligne(reste.map((c) => c.join("\n")), gras);
      };
      if (entetes.length) { place(64); ligne(entetes, true); } // pas d'en-tête seul en bas de page
      lignes.forEach((l, i) => ligne(l, totalEnGras && i === lignes.length - 1));
      y -= 10;
    },
    /** Cadres de signature côte à côte ; renvoie leur emplacement. */
    signatures: (cadres: { titre: string; detail: string }[]): Zone[] => {
      const h = 118, l = (L - 2 * M - 16 * (cadres.length - 1)) / cadres.length;
      place(h + 6); y -= h;
      return cadres.map((c, i) => {
        const x = M + i * (l + 16);
        page.drawRectangle({ x, y, width: l, height: h, borderColor: TRAIT, borderWidth: 0.8 });
        const t = latin(c.titre);
        page.drawText(t, { x: x + 8, y: y + h - 16, size: Math.min(9, (9 * (l - 16)) / g.widthOfTextAtSize(t, 9)), font: g });
        couper(c.detail, n, 8, l - 16).slice(0, 2).forEach((t, k) => page.drawText(t, { x: x + 8, y: y + h - 28 - k * 10, size: 8, font: n }));
        return { page: doc.getPageCount() - 1, x: x + 8, y: y + 6, l: l - 16, h: 68 };
      });
    },
    finir: async () => {
      const pages = doc.getPages();
      pages.forEach((p, i) => couper(`${pied} · page ${i + 1} sur ${pages.length}`, n, 7, L - 2 * M).forEach((t, k) => p.drawText(t, { x: M, y: 30 - k * 9, size: 7, font: n, color: GRIS })));
      return doc.save();
    },
  };
}
