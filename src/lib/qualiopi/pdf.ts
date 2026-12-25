import "server-only";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { nomRole } from "@/data/qualiopi";
import { dateFr, dateHeureFr } from "../format";
import { nouveauDocument, type Zone } from "../pdfTexte";
import { latin } from "../signature";
import { dateValide, estChamp, estGrille, estLignes, type Reponses, type SectionPrete } from "./contenu";

const L = 495; // largeur utile d'une page
const POINTS = "." .repeat(110);
const coche = (o: string, v: string[] | null) => `[${v?.includes(o) ? "X" : "  "}] ${o}`;

/** Le document complet. `vierge` : version à imprimer et à remplir à la main. */
export async function pdfDocument(o: {
  titre: string; pied: string; sections: SectionPrete[]; reponses: Record<string, Reponses>; pieces: { role: string; cle: string; nom: string }[];
  signataires: { role: string; nom: string }[]; vierge?: boolean;
}): Promise<{ octets: Uint8Array; zones: Zone[] }> {
  const d = await nouveauDocument(o.titre, o.pied);
  d.texte(o.titre, { gras: true, taille: 15, apres: 8 });
  for (const s of o.sections) {
    if (s.titre) d.titre(s.titre + (s.role === "proprev" ? " (cadre réservé à l'organisme)" : ""));
    const r = o.vierge ? {} : o.reponses[s.role ?? ""] ?? {};
    let infos: string[][] = [];
    const vider = () => { if (infos.length) d.tableau([], infos, [185, L - 185], false, true); infos = []; };
    for (const b of s.blocs) {
      if (estChamp(b)) {
        const v = r[b.k], options = b.options;
        if (b.type === "fichier") infos.push([b.l, o.vierge ? "[  ] joint" : o.pieces.filter((p) => p.role === s.role && p.cle === b.k).map((p) => p.nom).join(", ") || "Non joint"]);
        else if (options) infos.push([b.l, options.map((x) => coche(x, v ? v.split("\n") : null)).join("    ")]);
        else infos.push([b.l, v ? (b.type === "date" && dateValide(v) ? dateFr(v) : v) : o.vierge ? (b.type === "long" ? "\n\n\n\n" : " ") : "Sans réponse"]);
        continue;
      }
      vider();
      if ("p" in b) d.texte(b.p);
      else if ("ul" in b) { b.ul.forEach((x) => d.texte(`•  ${x}`, { x: 58, apres: 3 })); d.espace(4); }
      else if ("info" in b) d.tableau([], b.info, [150, L - 150], false, true);
      else if ("tab" in b) { const n = b.tab[0].length; d.tableau(b.tab[0], b.tab.slice(1), n === 2 ? [150, L - 150] : Array(n).fill(L / n), false, true); }
      else if (estGrille(b)) {
        if (!b.options.length) { b.lignes.forEach((x) => d.texte(`•  ${x}`, { x: 58, apres: 3 })); d.espace(4); continue; }
        const c = Math.min(80, 230 / b.options.length);
        d.tableau([b.l ?? "Question", ...b.options], b.lignes.map((x, i) => [x, ...b.options.map((y) => (r[`${b.grille}.${i}`] === y ? "[X]" : "[  ]"))]), [L - c * b.options.length, ...b.options.map(() => c)], false, true);
      } else if (estLignes(b)) {
        d.texte(b.l, { gras: true });
        const lignes = Array.from({ length: b.n }, (_, i) => b.colonnes.map((_, j) => r[`${b.lignes}.${i}.${j}`] ?? "")).filter((l) => o.vierge || l.some(Boolean));
        d.tableau(b.colonnes, lignes.length ? lignes : [b.colonnes.map((_, j) => (j ? "" : "Aucune ligne"))], b.colonnes.map(() => L / b.colonnes.length), false, true);
      }
    }
    vider();
  }
  const zones: Zone[] = [];
  if (o.signataires.length) {
    d.titre("Signatures", 150);
    if (o.vierge) d.texte(`Date : ${POINTS.slice(0, 40)}`);
    for (let i = 0; i < o.signataires.length; i += 3) {
      zones.push(...d.signatures(o.signataires.slice(i, i + 3).map((s) => ({ titre: nomRole(s.role), detail: s.nom }))));
      d.espace(10);
    }
  }
  return { octets: await d.finir(), zones };
}

/** Ajoute une page de signatures à un PDF déposé par l'équipe. */
export async function ajouterPageSignatures(pdf: Uint8Array, titre: string, signataires: { role: string; nom: string }[]): Promise<{ octets: Uint8Array; zones: Zone[] }> {
  const doc = await PDFDocument.load(pdf), n = await doc.embedFont(StandardFonts.Helvetica), g = await doc.embedFont(StandardFonts.HelveticaBold), zones: Zone[] = [];
  for (let i = 0; i < signataires.length; i += 10) {
    const page = doc.addPage([595.28, 841.89]);
    page.drawText("Signatures", { x: 50, y: 780, size: 15, font: g });
    page.drawText(latin(titre).slice(0, 95), { x: 50, y: 762, size: 9, font: n });
    signataires.slice(i, i + 10).forEach((s, k) => {
      const x = 50 + (k % 2) * 255, y = 625 - Math.floor(k / 2) * 135;
      page.drawRectangle({ x, y, width: 240, height: 118, borderColor: rgb(0.7, 0.7, 0.7), borderWidth: 0.8 });
      page.drawText(latin(s.nom).slice(0, 48), { x: x + 8, y: y + 102, size: 9, font: g });
      zones.push({ page: doc.getPageCount() - 1, x: x + 8, y: y + 6, l: 224, h: 84 });
    });
  }
  return { octets: await doc.save(), zones };
}

/** Preuve d'envoi (remplace la capture d'écran du mail). */
export async function pdfPreuve(titre: string, pied: string, envois: { quand: string; nom: string | null; destinataire: string; sujet: string; texte: string; pieces: string[] }[], recus: { nom: string | null; role: string; recu_le: string | null }[]) {
  const d = await nouveauDocument(`Preuve d'envoi : ${titre}`, pied);
  d.texte("PREUVE D'ENVOI", { gras: true, taille: 15, apres: 2 });
  d.texte(titre, { gras: true, taille: 11, apres: 10 });
  d.texte("Relevé automatique des mails envoyés par le Cockpit pour ce document. Date et heure de Paris. Les liens personnels sont masqués.", { gris: true, taille: 8.5 });
  envois.forEach((e, i) => {
    d.titre(`Mail ${i + 1}`);
    d.tableau([], [["Envoyé le", dateHeureFr(e.quand)], ["À", `${e.nom ?? ""} <${e.destinataire}>`], ["Objet", e.sujet], ["Pièces jointes", e.pieces.join("\n") || "Aucune"], ["Message", e.texte]], [110, L - 110], false, true);
  });
  const r = recus.filter((x) => x.recu_le);
  if (r.length) { d.titre("Réponses reçues"); d.tableau([], r.map((x) => [`${x.nom ?? nomRole(x.role)}`, dateHeureFr(x.recu_le)]), [250, L - 250], false, true); }
  return d.finir();
}
