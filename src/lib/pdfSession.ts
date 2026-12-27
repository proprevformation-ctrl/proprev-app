import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import type { SupabaseClient } from "@supabase/supabase-js";
import { duree } from "./cours";
import { aConfirmer, cleEmargement, etatSeance, horaire, nomComplet, type Emargement, type Personne, type Seance } from "./emargement";
import { dateFr, dateHeureFr } from "./format";
import { latin } from "./signature";
import { supabaseAdmin } from "./supabase/admin";

const L = 841.89, H = 595.28, M = 34;
const GRIS = rgb(0.45, 0.45, 0.45), TRAIT = rgb(0.7, 0.7, 0.7);
const MODES: Record<string, string> = { qr: "QR code en classe", lien: "lien personnel", tablette: "appareil du formateur", papier: "feuille papier scannée" };

type Session = { id: string; intitule: string; date_debut: string; date_fin: string; lieu: string | null; distanciel: boolean; formateur_id: string | null; organismes: { nom: string; siret: string | null; nda: string | null; adresse: string | null } | null; formateurs: { id: string; nom: string } | null };
type A = { id: string; nom: string; prenom: string | null };

async function lire(sb: SupabaseClient, id: string) {
  const [{ data: s }, { data: ins }] = await Promise.all([
    sb.from("sessions").select("*, organismes(nom, siret, nda, adresse), formateurs(id, nom)").eq("id", id).maybeSingle(),
    sb.from("session_apprenants").select("apprenants(id, nom, prenom)").eq("session_id", id),
  ]);
  const apprenants = (ins ?? []).map((x) => x.apprenants as unknown as A).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  return s ? { s: s as unknown as Session, apprenants } : null;
}

function couper(t: string, police: PDFFont, taille: number, largeur: number) {
  let x = latin(t);
  if (police.widthOfTextAtSize(x, taille) <= largeur) return x;
  while (x && police.widthOfTextAtSize(x + "…", taille) > largeur) x = x.slice(0, -1);
  return x + "…";
}

async function preparer(titre: string, s: Session) {
  const doc = await PDFDocument.create();
  doc.setTitle(`${titre} - ${s.intitule}`); doc.setLanguage("fr-FR");
  const n = await doc.embedFont(StandardFonts.Helvetica), g = await doc.embedFont(StandardFonts.HelveticaBold);
  const ecrire = (p: PDFPage, t: string, x: number, y: number, o: { taille?: number; gras?: boolean; largeur?: number; gris?: boolean } = {}) => {
    const police = o.gras ? g : n, taille = o.taille ?? 8;
    p.drawText(couper(t, police, taille, o.largeur ?? L - M - x), { x, y, size: taille, font: police, color: o.gris ? GRIS : rgb(0, 0, 0) });
  };
  const o = s.organismes;
  const page = () => {
    const p = doc.addPage([L, H]);
    ecrire(p, titre, M, H - 44, { taille: 15, gras: true });
    ecrire(p, `${o?.nom ?? "Organisme à préciser"} · SIRET ${o?.siret ?? "à compléter"} · N° de déclaration d'activité ${o?.nda ?? "à compléter"}${o?.adresse ? ` · ${o.adresse}` : ""}`, M, H - 60);
    ecrire(p, `Formation : ${s.intitule}`, M, H - 76, { taille: 10, gras: true });
    ecrire(p, `Du ${dateFr(s.date_debut)} au ${dateFr(s.date_fin)} · ${s.distanciel ? "À distance" : `Lieu : ${s.lieu ?? "à compléter"}`} · Formateur : ${s.formateurs?.nom ?? "à compléter"}`, M, H - 90);
    return p;
  };
  const finir = async () => {
    const pages = doc.getPages();
    pages.forEach((p, i) => ecrire(p, `Édité par le Cockpit Proprev le ${dateHeureFr(new Date().toISOString())} · page ${i + 1} sur ${pages.length}`, M, 18, { taille: 7, gris: true }));
    return doc.save();
  };
  return { doc, ecrire, page, finir };
}

/** Feuille d'émargement : une colonne par demi-journée, les signatures, puis le détail des preuves. */
export async function feuilleEmargement(sb: SupabaseClient, id: string, du = "0001-01-01", au = "9999-12-31") {
  const r = await lire(sb, id);
  if (!r) return null;
  const { s, apprenants } = r;
  const { data } = await sb.from("seances").select("id, session_id, date, debut, fin, formateur_id, cloturee_le, cloturee_par, empreinte_cloture, formateurs(id, nom), emargements(*, formateurs(nom))").eq("session_id", id).gte("date", du).lte("date", au).order("date").order("debut");
  const seances = ((data ?? []) as unknown as (Omit<Seance, "secret"> & { empreinte_cloture: string | null; formateurs: { id: string; nom: string } | null; emargements: (Emargement & { annule_le: string | null; formateurs: { nom: string } | null })[] })[])
    .map((x) => ({ ...x, formateur: x.formateurs ?? s.formateurs, liste: x.emargements.filter((e) => !e.annule_le) }));
  const { doc, ecrire, page, finir } = await preparer("Feuille d'émargement", s);

  const images = new Map<string, PDFImage>();
  const aLire = seances.flatMap((x) => x.liste).filter((e) => e.fichier);
  for (let i = 0; i < aLire.length; i += 12) {
    await Promise.all(aLire.slice(i, i + 12).map(async (e) => {
      const { data: f } = await supabaseAdmin().storage.from("documents").download(e.fichier!);
      if (!f) throw new Error("Une signature n'a pas pu être lue. Réessayez.");
      images.set(e.id, await doc.embedPng(await f.arrayBuffer()));
    }));
  }

  const COL = 6, LIG = 11, nomL = 150, colL = (L - 2 * M - nomL) / COL, ligH = 32, haut = H - 104;
  const personnes: Personne[] = apprenants.map((a) => ({ cle: `a:${a.id}`, id: a.id, nom: nomComplet(a), role: "apprenant" }));
  for (let c = 0; c < Math.max(1, seances.length); c += COL) {
    const cols = seances.slice(c, c + COL);
    for (let l = 0; l < Math.max(1, personnes.length); l += LIG) {
      const p = page();
      const lignes = personnes.slice(l, l + LIG);
      const nb = lignes.length + 1; // la dernière ligne est celle du formateur
      ecrire(p, "Nom et prénom", M + 4, haut - 16, { gras: true });
      cols.forEach((x, i) => {
        const gx = M + nomL + i * colL;
        ecrire(p, dateFr(x.date), gx + 4, haut - 11, { gras: true, largeur: colL - 8 });
        ecrire(p, horaire(x), gx + 4, haut - 21, { largeur: colL - 8 });
      });
      const yBas = haut - 26 - nb * ligH;
      for (let k = 0; k <= nb; k++) p.drawLine({ start: { x: M, y: haut - 26 - k * ligH }, end: { x: L - M, y: haut - 26 - k * ligH }, thickness: 0.5, color: TRAIT });
      for (let k = 0; k <= COL; k++) p.drawLine({ start: { x: M + nomL + k * colL, y: haut }, end: { x: M + nomL + k * colL, y: yBas }, thickness: 0.5, color: TRAIT });
      const caseSignature = (e: Emargement | undefined, x: (typeof seances)[number], gx: number, y: number, bas: number) => {
        if (e?.fichier) {
          const t = images.get(e.id)!.scaleToFit(colL - 10, bas);
          p.drawImage(images.get(e.id)!, { x: gx + 5, y: y + ligH - bas - 2, ...t });
        } else if (e) ecrire(p, "Voir feuille papier", gx + 5, y + 14, { taille: 7, largeur: colL - 10 });
        else if (etatSeance(x) === "close") ecrire(p, "Absent", gx + 5, y + 12, { gris: true });
        if (e?.apprenant_id) ecrire(p, aConfirmer(e) ? "Présence non confirmée" : "Présence confirmée", gx + 5, y + 2, { taille: 5.5, gris: !aConfirmer(e), gras: aConfirmer(e), largeur: colL - 10 });
      };
      lignes.forEach((q, k) => {
        const y = haut - 26 - (k + 1) * ligH;
        ecrire(p, q.nom, M + 4, y + 12, { taille: 9, largeur: nomL - 8 });
        cols.forEach((x, i) => caseSignature(x.liste.find((e) => cleEmargement(e) === q.cle), x, M + nomL + i * colL, y, 22));
      });
      ecrire(p, "Formateur", M + 4, yBas + 12, { taille: 9, gras: true });
      cols.forEach((x, i) => {
        const gx = M + nomL + i * colL;
        const signe = x.liste.find((e) => e.formateur_id); // le nom du signataire, même si la session a changé de formateur depuis
        caseSignature(signe, x, gx, yBas, 20);
        ecrire(p, signe?.formateurs?.nom ?? x.formateur?.nom ?? "", gx + 5, yBas + 3, { taille: 6.5, largeur: colL - 10 });
      });
    }
  }

  // détail des preuves
  const noms = new Map(personnes.map((x) => [x.cle, x.nom]));
  let p: PDFPage | null = null, y = 0;
  const ligne = (t: string, x = M, o = {}) => { if (!p || y < 46) { p = page(); ecrire(p, "Détail des signatures", M, H - 112, { taille: 11, gras: true }); y = H - 130; } ecrire(p, t, x, y, o); };
  for (const x of seances.filter((z) => z.liste.length)) {
    ligne(`${dateFr(x.date)}, ${horaire(x)} · ${x.cloturee_le ? `clôturée par ${x.cloturee_par} le ${dateHeureFr(x.cloturee_le)}` : "pas encore clôturée"}`, M, { gras: true }); y -= 11;
    if (x.empreinte_cloture) { ligne(`Empreinte de clôture (SHA-256) : ${x.empreinte_cloture}`, M, { taille: 7, gris: true }); y -= 11; }
    for (const e of [...x.liste].sort((a, b) => a.signe_le.localeCompare(b.signe_le))) {
      ligne(`${e.formateurs ? `${e.formateurs.nom} (formateur)` : noms.get(cleEmargement(e)) ?? "Personne retirée de la session"} · ${e.mode === "papier" ? `feuille scannée enregistrée le ${dateHeureFr(e.signe_le)}` : `signé le ${dateHeureFr(e.signe_le)} · ${MODES[e.mode]} · adresse IP ${e.ip}`}${e.empreinte ? ` · empreinte ${e.empreinte.slice(0, 16)}` : ""}${!e.apprenant_id ? "" : e.confirme_le ? ` · présence confirmée par ${e.confirme_par} le ${dateHeureFr(e.confirme_le)}` : " · PRÉSENCE NON CONFIRMÉE PAR LE FORMATEUR"}`, M + 10, { taille: 7.5 });
      y -= 11;
    }
    y -= 5;
  }
  // les feuilles papier originales suivent, pour un seul document à transmettre
  const { data: papiers } = await sb.from("documents_session").select("fichier, seances!inner(date)").eq("session_id", id).gte("seances.date", du).lte("seances.date", au).eq("type", "feuille_papier").order("created_at");
  const fichiers = await Promise.all((papiers ?? []).map((d) => supabaseAdmin().storage.from("documents").download(d.fichier)));
  const octets = await finir();
  if (!fichiers.length) return octets;
  const complet = await PDFDocument.load(octets);
  for (const f of fichiers) {
    if (!f.data) throw new Error("Une feuille papier n'a pas pu être lue. Réessayez.");
    const src = await PDFDocument.load(await f.data.arrayBuffer());
    (await complet.copyPages(src, src.getPageIndices())).forEach((x) => complet.addPage(x));
  }
  return complet.save();
}

/** Relevé d'activité en ligne : temps, avancement et résultats de chaque apprenant, pour justifier l'assiduité à distance. */
export async function releveActivite(sb: SupabaseClient, id: string) {
  const r = await lire(sb, id);
  if (!r) return null;
  const { s, apprenants } = r;
  const ids = apprenants.map((a) => a.id);
  const [{ data: sc }, { data: prog }, { data: cx }] = await Promise.all([
    sb.from("session_cours").select("cours(titre, lecons(id, titre, type, ordre, duree_minutes))").eq("session_id", id),
    sb.from("progression").select("*").in("apprenant_id", ids),
    sb.from("connexions_espace").select("apprenant_id, quand").in("apprenant_id", ids).order("quand"),
  ]);
  const lecons = (sc ?? []).map((x) => x.cours as unknown as { titre: string; lecons: { id: string; titre: string; type: string; ordre: number; duree_minutes: number }[] })
    .flatMap((c) => [...c.lecons].sort((a, b) => a.ordre - b.ordre).map((l) => ({ ...l, cours: c.titre })));
  const { ecrire, page, finir } = await preparer("Relevé d'activité de formation en ligne", s);
  for (const a of apprenants) {
    let p = page(), y = H - 116;
    const cs = (cx ?? []).filter((c) => c.apprenant_id === a.id);
    const pr = new Map((prog ?? []).filter((x) => x.apprenant_id === a.id).map((x) => [x.lecon_id, x]));
    const total = lecons.reduce((t, l) => t + (pr.get(l.id)?.temps_secondes ?? 0), 0);
    ecrire(p, nomComplet(a), M, y, { taille: 12, gras: true }); y -= 16;
    ecrire(p, `Temps mesuré : ${duree(total)} · leçons terminées : ${lecons.filter((l) => pr.get(l.id)?.termine_le).length} sur ${lecons.length} · connexions : ${cs.length}${cs.length ? ` · première le ${dateHeureFr(cs[0].quand)}, dernière le ${dateHeureFr(cs[cs.length - 1].quand)}` : ""}`, M, y, { taille: 9 }); y -= 22;
    const X = [M, 390, 470, 545, 650, 745];
    const entete = () => { ["Leçon", "Durée prévue", "Temps mesuré", "Commencée le", "Terminée le", "Quiz"].forEach((t, i) => ecrire(p, t, X[i], y, { gras: true })); y -= 14; };
    entete();
    for (const l of lecons) {
      if (y < 46) { p = page(); y = H - 116; entete(); }
      const x = pr.get(l.id);
      ecrire(p, `${l.cours} · ${l.titre}`, X[0], y, { largeur: X[1] - X[0] - 10 });
      [`${l.duree_minutes} min`, x ? duree(x.temps_secondes) : "—", x ? dateHeureFr(x.commence_le) : "—", x?.termine_le ? dateHeureFr(x.termine_le) : "—", x?.score != null ? `${x.score} % (${x.essais} essai${x.essais > 1 ? "s" : ""})` : ""]
        .forEach((t, i) => ecrire(p, t, X[i + 1], y));
      y -= 13;
    }
  }
  if (!apprenants.length) page();
  return finir();
}
