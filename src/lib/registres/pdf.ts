import "server-only";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { SupabaseClient } from "@supabase/supabase-js";
import QRCode from "qrcode";
import { NIVEAUX, REGISTRES, type Registre } from "@/data/registres";
import { dateFr, dateHeureFr } from "../format";
import { nouveauDocument } from "../pdfTexte";
import { latin } from "../signature";
import { champsEtape, enClair, MENTION, REPONSE_ABSENCE } from "./lecture";
import { COLONNES_FICHE, lienParler, type Envoi, type Fiche } from "./moteur";
import { defEtape, ETATS_ETAPE, etatEtape, finPeriode, nomPeriode } from "./regles";

const L = 495, PIED = "Cockpit Proprev Formation";
const pied = (r: Registre, t: string) => `${PIED} · ${t} · Qualiopi, indicateur${REGISTRES[r].indicateurs.length > 1 ? "s" : ""} ${REGISTRES[r].indicateurs.join(", ")} · édité le ${dateHeureFr(new Date().toISOString())}`;

/** Une fiche complète, avec l'heure réelle de chaque étape et la copie des messages. */
export async function pdfFiche(f: Fiche, envois: Envoi[], pieces: { nom: string; created_at: string }[]) {
  const d = REGISTRES[f.registre], doc = await nouveauDocument(`${d.un} ${f.reference}`, pied(f.registre, f.reference)), ordre = d.etapes.map((e) => e.k);
  doc.texte(`${d.un} ${f.reference}`, { gras: true, taille: 15, apres: 8 });
  doc.tableau([], [["Reçue le", dateHeureFr(f.recu_le)], ["Enregistrée le", dateHeureFr(f.created_at)], ...(f.nom ? [["Personne", f.nom]] : []), ...(f.sessions ? [["Session", f.sessions.intitule]] : []), ...(f.registre === "absence" ? [["Niveau de réponse", NIVEAUX[f.niveau]]] : []), ["Clôture", f.clos_le ? dateHeureFr(f.clos_le) : "Fiche ouverte"]], [150, L - 150], false, true);
  doc.titre("Déclaration"); doc.tableau([], enClair(d.champs, f.donnees), [150, L - 150], false, true);
  doc.titre("Étapes");
  for (const e of f.etapes_registre.filter((x) => x.etape !== "mention").sort((a, b) => ordre.indexOf(a.etape) - ordre.indexOf(b.etape) || a.rang - b.rang)) {
    doc.tableau([], [[defEtape(f.registre, e.etape)?.l ?? e.etape, `${ETATS_ETAPE[etatEtape(e)][0]}${e.fait_le ? `, enregistré le ${dateHeureFr(e.fait_le)} par ${e.fait_par}` : ""}${e.echeance ? `\nDate limite : ${dateHeureFr(e.echeance)}` : ""}`], ...enClair(champsEtape(f.registre, e.etape), e.reponses)], [170, L - 170], false, true);
  }
  const m = f.etapes_registre.filter((e) => e.etape === "mention").sort((a, b) => a.rang - b.rang);
  if (m.length) { doc.titre("Mentions"); for (const e of m) doc.tableau([], [[`${e.fait_par}`, dateHeureFr(e.fait_le)], ...enClair([REPONSE_ABSENCE[0], { ...MENTION[0], l: "Texte" }], e.reponses)], [170, L - 170], false, true); }
  if (pieces.length) { doc.titre("Pièces reçues"); doc.tableau([], pieces.map((p) => [p.nom, dateHeureFr(p.created_at)]), [330, L - 330], false, true); }
  const partis = envois.filter((x) => x.statut === "envoye");
  if (partis.length) { doc.titre("Messages envoyés"); for (const x of partis) doc.tableau([], [["Envoyé le", dateHeureFr(x.quand)], ["À", `${x.nom ?? ""} <${x.destinataire}>`], ["Objet", x.sujet], ["Message", x.texte]], [90, L - 90], false, true); }
  return doc.finir();
}

type Verif = { periode: string; nom: string; nombre: number; confirme_le: string };
/** Registre à montrer en audit. Les registres confidentiels sortent sans nom et sans récit. Null s'il n'y a rien à montrer. */
export async function pdfRegistre(sb: SupabaseClient, r: Registre, o: { session?: string | null; vide?: boolean } = {}): Promise<Uint8Array | null> {
  const d = REGISTRES[r], { data: v } = d.periode ? await sb.from("verifications_registre").select("periode, nom, nombre, confirme_le").eq("registre", r).order("periode") : { data: [] }, verifs = (v ?? []) as Verif[];
  let entetes: string[], lignes: string[][], largeurs: number[];
  if (d.confidentiel) {
    const { data, error } = await sb.rpc("registre_anonyme", { r });
    if (error) throw new Error(error.message);
    type A = { reference: string; recu_le: string; nature: string | null; lieu: string | null; mesures: string | null; suites: string | null; clos_le: string | null };
    entetes = ["Référence", "Date", r === "signalement" ? "Nature et lieu" : "Demandeur", "Mesures et services alertés", "Suites", "Clôture"]; largeurs = [82, 58, 110, 120, 70, 55];
    lignes = (data as A[]).map((x) => [x.reference, dateFr(x.recu_le), [x.nature, x.lieu].filter(Boolean).join("\n"), x.mesures ?? "", x.suites ?? "", x.clos_le ? dateFr(x.clos_le) : "En cours"]);
  } else {
    const l: Fiche[] = [];
    for (let i = 0; ; i += 500) {
      let q = sb.from("fiches_registre").select(COLONNES_FICHE).eq("registre", r);
      if (o.session) q = q.eq("session_id", o.session);
      const { data, error } = await q.order("recu_le").order("id").range(i, i + 499);
      if (error) throw new Error(error.message);
      l.push(...(data as unknown as Fiche[]));
      if (data.length < 500) break;
    }
    const quoi = (f: Fiche) => (r === "absence" ? `${f.donnees.signal?.split("\n").join(", ")} du ${dateFr(f.donnees.date)}` : r === "difficulte" ? `${f.donnees.type}, ${f.donnees.nature?.toLowerCase()} : ${f.donnees.description}` : `${f.donnees.qualite} : ${f.donnees.objet}`);
    const fin = (f: Fiche) => { const e = f.etapes_registre.find((x) => x.fait_le && defEtape(r, x.etape)?.cloture); return e ? enClair(defEtape(r, e.etape)!.champs, e.reponses).map((x) => x[1]).join("\n") : ""; };
    entetes = ["Référence, date", "Personne", r === "absence" ? "Signal" : "Objet", "Actions, avec leur date", "Suite et résultat"]; largeurs = [78, 85, 110, 137, 85];
    lignes = l.map((f) => [`${f.reference}\n${dateFr(f.recu_le)}`, [f.nom, f.sessions?.intitule].filter(Boolean).join("\n"), quoi(f), f.etapes_registre.filter((e) => e.fait_le && e.etape !== "mention" && !e.reponses.sans_objet && !defEtape(r, e.etape)?.cloture).sort((a, b) => a.fait_le!.localeCompare(b.fait_le!)).map((e) => `${dateHeureFr(e.fait_le)} : ${defEtape(r, e.etape)?.l}`).join("\n"), f.clos_le ? `${fin(f)}\nClôturée le ${dateFr(f.clos_le)}` : "En cours"]);
  }
  if (!lignes.length && !verifs.length && !o.vide) return null;
  const doc = await nouveauDocument(`Registre : ${d.nom}`, pied(r, `Registre ${d.nom.toLowerCase()}`));
  doc.texte(`Registre : ${d.nom}`, { gras: true, taille: 15, apres: 6 });
  doc.texte(d.confidentiel ? "Version sans nom et sans récit. Les fiches complètes sont lues seulement par le responsable du registre et son suppléant." : "Chaque étape porte l'heure réelle de son enregistrement. Une étape enregistrée ne se modifie plus.", { gris: true, taille: 8.5, apres: 8 });
  if (lignes.length) doc.tableau(entetes, lignes, largeurs, false, true); else doc.texte("Aucune fiche à ce jour.");
  if (verifs.length) { doc.titre("Vérifications"); doc.tableau(["Période", "Constat", "Confirmé par"], verifs.map((x) => [nomPeriode(x.periode), x.nombre ? `${x.nombre} fiche(s)` : `${d.neant} au ${dateFr(finPeriode(x.periode))}`, `${x.nom}, le ${dateHeureFr(x.confirme_le)}`]), [150, 170, L - 320], false, true); }
  return doc.finir();
}

/** Affiche du centre : une page, un QR code vers « À qui parler ? ». */
export async function pdfAffiche(noms: { signalement: string[]; mediation: string[] }) {
  const doc = await PDFDocument.create(), page = doc.addPage([595.28, 841.89]), n = await doc.embedFont(StandardFonts.Helvetica), g = await doc.embedFont(StandardFonts.HelveticaBold), vert = rgb(0.055, 0.416, 0.357);
  doc.setTitle("À qui parler ?"); doc.setLanguage("fr-FR");
  const centre = (t: string, y: number, taille: number, gras = false, couleur = rgb(0.08, 0.14, 0.12)) => { const p = gras ? g : n, x = latin(t); page.drawText(x, { x: (595.28 - p.widthOfTextAtSize(x, taille)) / 2, y, size: taille, font: p, color: couleur }); };
  centre("À qui parler ?", 760, 44, true, vert);
  centre("Réclamation, désaccord, violence, harcèlement, discrimination", 726, 15);
  page.drawRectangle({ x: 60, y: 660, width: 475.28, height: 46, color: rgb(0.72, 0.22, 0.16) });
  centre("Danger immédiat : 17 ou 112, SMS au 114", 676, 19, true, rgb(1, 1, 1));
  const qr = await doc.embedPng(await QRCode.toBuffer(lienParler(), { width: 900, margin: 1, errorCorrectionLevel: "M" }));
  page.drawImage(qr, { x: 172, y: 392, width: 251, height: 251 });
  centre("Scannez avec votre téléphone", 366, 17, true);
  centre(lienParler().replace(/^https?:\/\//, ""), 346, 12);
  let y = 306;
  if (noms.signalement.length) { centre(`Signalement confidentiel : ${noms.signalement.join(", suppléant : ")}`, y, 12.5); y -= 20; }
  if (noms.mediation.length) { centre(`Médiation interne : ${noms.mediation.join(", suppléant : ")}`, y, 12.5); y -= 20; }
  y -= 14;
  for (const t of ["Violences faites aux femmes : 3919", "Cyberharcèlement : 3018", "Défenseur des droits : 09 69 39 00 00", "Droit du travail, inspection du travail : 0 806 000 126"]) { centre(t, y, 13); y -= 21; }
  centre("Personne ne peut être sanctionné pour avoir subi, refusé ou signalé de bonne foi de tels faits.", 92, 10.5);
  centre("PROPREV FORMATION", 62, 11, true, vert);
  return doc.save();
}
