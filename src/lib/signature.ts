import "server-only";
import { createHash } from "node:crypto";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

export function empreinte(octets: Uint8Array) {
  return createHash("sha256").update(octets).digest("hex");
}

export function lienSignature(jeton: string) {
  return `${(process.env.APP_URL ?? "").replace(/\/$/, "")}/signer/${jeton}`;
}

/** Les polices PDF standard ne couvrent que l'alphabet latin : on remplace le reste pour ne pas faire échouer la signature. */
const LETTRES: Record<string, string> = { Ł: "L", ł: "l", Đ: "D", đ: "d", ı: "i", Ħ: "H", ħ: "h" };
const AUTORISES = new Set("’‘“”–—€…•œŒ".split(""));
export function latin(t: string) {
  return Array.from(t).map((c) => {
    if (/\s/.test(c)) return " ";
    if (c.charCodeAt(0) <= 255 || AUTORISES.has(c)) return c;
    if (LETTRES[c]) return LETTRES[c];
    const base = c.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return base.length === 1 && base.charCodeAt(0) <= 255 ? base : "?";
  }).join("");
}

type Emplacement = { page: number; x: number; y: number; l: number; h: number };
type Preuve = {
  titre: string; signataire: string; email: string; signeLe: Date; ip: string; agent: string;
  empreinteOriginale: string; reference: string;
  /** Emplacements prévus dans le document (page à partir de 0) ; sinon en bas de la dernière page. */
  zone?: Emplacement | Emplacement[] | null;
};

/**
 * Signature électronique simple (règlement eIDAS) : on pose l'image de la signature sur la dernière page
 * et on ajoute une page de preuve (qui, quand, d'où, empreinte du document d'origine).
 */
export async function apposerSignature(pdf: Uint8Array, signaturePng: Uint8Array, p: Preuve) {
  const doc = await PDFDocument.load(pdf);
  const police = await doc.embedFont(StandardFonts.Helvetica);
  const gras = await doc.embedFont(StandardFonts.HelveticaBold);
  const image = await doc.embedPng(signaturePng);
  const mention = latin(`Signé par ${p.signataire} le ${p.signeLe.toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}`);
  if (p.zone) for (const { x, y, l, h, page: no } of [p.zone].flat()) {
    const page = doc.getPage(no), t = image.scaleToFit(l, h - 10);
    page.drawImage(image, { x, y: y + 9, ...t });
    page.drawText(mention, { x, y: y + 1, size: Math.min(6.5, (l / police.widthOfTextAtSize(mention, 100)) * 100), font: police, color: rgb(0.2, 0.2, 0.2) });
  } else {
    const derniere = doc.getPage(doc.getPageCount() - 1);
    const { width } = derniere.getSize();
    const l = 170, h = (image.height / image.width) * l;
    derniere.drawRectangle({ x: width - l - 50, y: 40, width: l + 20, height: h + 34, color: rgb(1, 1, 1), borderColor: rgb(0.6, 0.6, 0.6), borderWidth: 0.6 });
    derniere.drawImage(image, { x: width - l - 40, y: 58, width: l, height: h });
    derniere.drawText(mention, { x: width - l - 44, y: 46, size: 7, font: police, color: rgb(0.2, 0.2, 0.2) });
  }

  const preuve = doc.addPage([595.28, 841.89]);
  let y = 780;
  const ligne = (t: string, gros = false) => { preuve.drawText(latin(t), { x: 50, y, size: gros ? 15 : 10, font: gros ? gras : police }); y -= gros ? 30 : 18; };
  ligne("Certificat de signature électronique", true);
  ligne(`Document : ${p.titre}`);
  ligne(`Référence : ${p.reference}`);
  ligne(`Signataire : ${p.signataire} <${p.email}>`);
  ligne(`Date et heure : ${p.signeLe.toLocaleString("fr-FR", { timeZone: "Europe/Paris" })} (heure de Paris)`);
  ligne(`Adresse IP : ${p.ip}`);
  ligne(`Navigateur : ${p.agent.slice(0, 95)}`);
  ligne("Empreinte SHA-256 du document présenté au signataire :");
  ligne(p.empreinteOriginale);
  y -= 10;
  ligne("Le signataire a ouvert le document par son lien personnel (e-mail, espace personnel, ou sur place),");
  ligne("a coché « J'ai lu le document et je l'accepte », puis a tracé sa signature.");
  ligne("Signature électronique simple au sens du règlement (UE) n° 910/2014 (eIDAS), article 25.");
  ligne("Émis par le Cockpit Proprev Formation.");
  return doc.save();
}
