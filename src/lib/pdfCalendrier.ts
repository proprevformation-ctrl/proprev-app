import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { annee, NOMS_TYPES, nomBarre, nomMois, semaines, type Promotion } from "./classement";
import { dateFr, dateHeureFr } from "./format";
import { latin } from "./signature";

const L = 841.89, H = 595.28, M = 30;
const NOIR = rgb(0.08, 0.14, 0.12), GRIS = rgb(0.45, 0.45, 0.45), TRAIT = rgb(0.8, 0.84, 0.82);
const FOND: Record<string, ReturnType<typeof rgb>> = { alternance: rgb(0.8, 0.92, 0.85), contrat_pro: rgb(0.82, 0.89, 0.97), pdc: rgb(0.99, 0.9, 0.74) };
const AUTRE = rgb(0.9, 0.86, 0.95);

function couper(t: string, police: PDFFont, taille: number, largeur: number) {
  let x = latin(t);
  if (police.widthOfTextAtSize(x, taille) <= largeur) return x;
  while (x && police.widthOfTextAtSize(x + "…", taille) > largeur) x = x.slice(0, -1);
  return x ? x + "…" : "";
}

/** Calendrier à imprimer, A4 paysage : un mois en grille, ou une année en frise. */
export async function pdfCalendrier(l: Promotion[], vue: "mois" | "annee", mois: string, sousTitre: string) {
  const doc = await PDFDocument.create();
  const titre = `Calendrier des formations, ${vue === "mois" ? nomMois(mois) : mois.slice(0, 4)}`;
  doc.setTitle(titre); doc.setLanguage("fr-FR");
  const n = await doc.embedFont(StandardFonts.Helvetica), g = await doc.embedFont(StandardFonts.HelveticaBold);
  const ecrire = (p: PDFPage, t: string, x: number, y: number, largeur: number, o: { taille?: number; gras?: boolean; gris?: boolean } = {}) => {
    const police = o.gras ? g : n, taille = o.taille ?? 8;
    p.drawText(couper(t, police, taille, largeur), { x, y, size: taille, font: police, color: o.gris ? GRIS : NOIR });
  };
  const page = () => {
    const p = doc.addPage([L, H]);
    ecrire(p, titre, M, H - 40, 500, { taille: 16, gras: true });
    ecrire(p, sousTitre, M, H - 55, L - 2 * M, { taille: 9, gris: true });
    let x = M;
    for (const [t, nom] of [["alternance", NOMS_TYPES.alternance], ["contrat_pro", NOMS_TYPES.contrat_pro], ["pdc", NOMS_TYPES.pdc], ["autre", "Autres financements"]]) {
      p.drawRectangle({ x, y: H - 72, width: 9, height: 9, color: FOND[t] ?? AUTRE });
      ecrire(p, nom, x + 13, H - 71, 200);
      x += 30 + n.widthOfTextAtSize(latin(nom), 8);
    }
    return p;
  };
  const haut = H - 84, bas = 32;

  if (vue === "mois") {
    const HB = 13, TETE = 14, col = (L - 2 * M) / 7;
    let p = page(), y = haut;
    const jours = () => { ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"].forEach((j, i) => ecrire(p, j, M + i * col + 4, y - 10, col - 8, { gras: true })); y -= 15; };
    jours();
    const sems = semaines(mois, l);
    const minimum = (haut - 15 - bas) / sems.length;
    const naturel = (s: { lignes: number }) => TETE + s.lignes * HB + 4;
    // des semaines de même hauteur quand tout tient sur une page
    const egales = sems.every((s) => naturel(s) <= minimum);
    for (const s of sems) {
      const parPage = Math.floor((haut - 15 - bas - TETE - 4) / HB);
      for (let c = 0; c < Math.max(1, s.lignes); c += parPage) {
        const lignes = Math.min(parPage, s.lignes - c), h = egales ? minimum : Math.max(50, naturel({ lignes }));
        if (y - h < bas - 1) { p = page(); y = haut; jours(); }
        s.jours.forEach((j, i) => {
          const dedans = j.startsWith(mois);
          p.drawRectangle({ x: M + i * col, y: y - h, width: col, height: h, borderColor: TRAIT, borderWidth: 0.5, color: dedans ? undefined : rgb(0.97, 0.97, 0.97) });
          ecrire(p, String(Number(j.slice(8))), M + i * col + 4, y - 10, 20, { gras: dedans, gris: !dedans });
        });
        for (const b of s.barres.filter((z) => z.ligne >= c && z.ligne < c + parPage)) {
          const x = M + b.de * col + 2, w = (b.a - b.de + 1) * col - 4, by = y - TETE - (b.ligne - c + 1) * HB;
          p.drawRectangle({ x, y: by, width: w, height: HB - 2, color: FOND[b.p.type] ?? AUTRE });
          ecrire(p, nomBarre(b.p), x + 4, by + 3, w - 8, { taille: 7.5 });
        }
        y -= h;
      }
    }
  } else {
    const nomL = 270, HB = 17, x0 = M + nomL, w = L - M - x0, an = mois.slice(0, 4);
    const lignes = annee(an, l), parPage = Math.floor((haut - 16 - bas) / HB);
    for (let c = 0; c < Math.max(1, lignes.length); c += parPage) {
      const p = page(), part = lignes.slice(c, c + parPage), fin = haut - 16 - Math.max(1, part.length) * HB;
      for (let i = 0; i < 12; i++) {
        const x = x0 + (w * i) / 12;
        ecrire(p, nomMois(`${an}-${String(i + 1).padStart(2, "0")}`).split(" ")[0], x + 3, haut - 10, w / 12 - 4, { gras: true, taille: 7 });
        p.drawLine({ start: { x, y: haut }, end: { x, y: fin }, thickness: 0.5, color: TRAIT });
      }
      if (!part.length) ecrire(p, "Aucune formation datée sur cette année.", M, haut - 30, nomL);
      part.forEach((r, i) => {
        const y = haut - 16 - (i + 1) * HB;
        p.drawLine({ start: { x: M, y: y + HB }, end: { x: L - M, y: y + HB }, thickness: 0.5, color: TRAIT });
        ecrire(p, nomBarre(r.p), M, y + 5, nomL - 8);
        const bx = x0 + r.x * w, bl = Math.max(3, r.l * w), dates = r.p.debut === r.p.fin ? dateFr(r.p.debut) : `${dateFr(r.p.debut)} au ${dateFr(r.p.fin)}`;
        p.drawRectangle({ x: bx, y: y + 3, width: bl, height: HB - 6, color: FOND[r.p.type] ?? AUTRE });
        const tl = n.widthOfTextAtSize(dates, 7);
        // les dates se lisent dans la barre, sinon à côté
        p.drawText(dates, { x: tl + 6 < bl ? bx + 3 : bx + bl + 3 + tl < L - M ? bx + bl + 3 : bx - tl - 3, y: y + 6, size: 7, font: n, color: NOIR });
      });
    }
  }
  const pages = doc.getPages();
  pages.forEach((p, i) => ecrire(p, `Édité par le Cockpit Proprev le ${dateHeureFr(new Date().toISOString())} · page ${i + 1} sur ${pages.length}`, M, 16, 500, { taille: 7, gris: true }));
  return doc.save();
}
