import { Zip, ZipPassThrough } from "fflate";
import { INDICATEURS } from "@/data/qualiopi";
import { moi, peutEcrire } from "@/lib/auth";
import { aujourdhuiParis } from "@/lib/dates";
import { journaliser } from "@/lib/journal";
import { nomFichier } from "@/lib/qualiopi/contenu";
import { pdfPreuve } from "@/lib/qualiopi/pdf";
import { REGISTRES, type Registre } from "@/data/registres";
import { lireFiche, type Envoi } from "@/lib/registres/moteur";
import { pdfFiche, pdfRegistre } from "@/lib/registres/pdf";
import { dossiersAvecPreuves, preuvesDossier } from "@/lib/suite/preuves";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServeur } from "@/lib/supabase/server";
import { refus } from "../garde";

export const maxDuration = 300;

type D = { id: string; titre: string; indicateurs: number[]; fichier: string; participants_qualiopi: { nom: string | null; role: string; recu_le: string | null }[]; pieces_qualiopi: { nom: string; fichier: string }[]; envois_qualiopi: { quand: string; nom: string | null; destinataire: string; sujet: string; texte: string; pieces: string[] }[] };

/** Dossier d'audit : un dossier par indicateur, avec chaque document, ses pièces et sa preuve d'envoi, puis les preuves des dossiers de formation. Envoyé au fil de l'eau. */
export async function GET(request: Request) {
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) return refus("Réservé à la direction et à la gestion.", 403);
  const q = new URL(request.url).searchParams, session = q.get("session"), ind = Number(q.get("indicateur")) || 0, sb = await supabaseServeur(), docs: D[] = [];
  if (session && !/^[0-9a-f-]{36}$/i.test(session)) return refus("Session inconnue.");
  for (let i = 0; ; i += 500) {
    let r = sb.from("documents_qualiopi").select("id, titre, indicateurs, fichier, participants_qualiopi(nom, role, recu_le), pieces_qualiopi(nom, fichier), envois_qualiopi(quand, nom, destinataire, sujet, texte, pieces)").eq("statut", "archive");
    // les documents de l'organisme (sans session) servent aussi à l'audit d'une session
    if (session) r = r.or(`session_id.eq.${session},session_id.is.null`);
    if (ind) r = r.contains("indicateurs", [ind]);
    const { data, error } = await r.order("titre").order("id").range(i, i + 499);
    if (error) return refus("Le dossier n'a pas pu être préparé.", 500);
    docs.push(...(data as unknown as D[]));
    if (data.length < 500) break;
  }
  const formations = await dossiersAvecPreuves(sb, session, ind).catch(() => null);
  if (!formations) return refus("Le dossier n'a pas pu être préparé.", 500);
  // registres : lus avec les droits de la personne connectée, sans nom pour les signalements et les médiations
  const registres: [Registre, Uint8Array][] = [];
  try { for (const r of Object.keys(REGISTRES) as Registre[]) if (!ind || REGISTRES[r].indicateurs.includes(ind)) { const o = await pdfRegistre(sb, r, { session }); if (o) registres.push([r, o]); } } catch (e) { console.error("Dossier d'audit, registres :", (e as Error).message); return refus("Le dossier n'a pas pu être préparé.", 500); }
  if (!docs.length && !formations.length && !registres.length) return refus("Aucun document archivé pour ce choix.", 404);
  await journaliser(sb, m.id, "document qualiopi", null, "dossier d'audit téléchargé", { nombre: docs.length, formations: formations.length, session, indicateur: ind || null });
  const admin = supabaseAdmin(), stockage = admin.storage.from("documents"), pris = new Set<string>();
  const libre = (dossier: string, nom: string, ext: string) => { let c = `${dossier}/${nom}.${ext}`; for (let i = 2; pris.has(c.toLowerCase()); i++) c = `${dossier}/${nom} (${i}).${ext}`; pris.add(c.toLowerCase()); return c; };
  async function* fichiers(): AsyncGenerator<[string, Uint8Array]> {
    const absents: string[] = [], rangement = (n: number) => (n ? `INDI ${String(n).padStart(2, "0")} ${nomFichier(INDICATEURS[n], 60)}` : "Sans indicateur");
    for (const d of docs) {
      const dossiers = (ind ? [ind] : d.indicateurs.length ? d.indicateurs : [0]).map(rangement), nom = nomFichier(d.titre);
      const lire = async (c: string) => { const { data } = await stockage.download(c); if (!data) absents.push(`${d.titre} (${c.split("/").at(-1)})`); return data && new Uint8Array(await data.arrayBuffer()); };
      const lot: [string, string, Uint8Array][] = [], o = await lire(d.fichier);
      if (o) lot.push([nom, d.fichier.split(".").at(-1)!, o]);
      for (const p of d.pieces_qualiopi) { const x = await lire(p.fichier); if (x) lot.push([`${nom} - ${nomFichier(p.nom.replace(/\.\w+$/, ""), 40)}`, p.fichier.split(".").at(-1)!, x]); }
      if (d.envois_qualiopi.length) lot.push([`${nom} - preuve d'envoi`, "pdf", await pdfPreuve(d.titre, "Cockpit Proprev Formation", d.envois_qualiopi.sort((a, b) => a.quand.localeCompare(b.quand)), d.participants_qualiopi)]);
      for (const x of dossiers) for (const [n, e, b] of lot) yield [libre(x, n, e), b];
    }
    for (const id of formations!) {
      const preuves = await preuvesDossier(admin, id, absents).catch((e: Error) => { console.error("Dossier d'audit :", e.message); absents.push(`Dossier de formation ${id}`); return []; });
      for (const p of preuves) for (const n of p.indicateurs) if (!ind || n === ind) yield [libre(rangement(n), nomFichier(p.nom, 140), "pdf"), p.octets];
    }
    for (const [r, o] of registres) for (const n of REGISTRES[r].indicateurs) if (!ind || n === ind) yield [libre(rangement(n), `Registre ${REGISTRES[r].nom}`, "pdf"), o];
    // accusés, réponses et suites : une fiche par réclamation, difficulté ou aléa
    if (!ind || ind === 31) {
      let q = sb.from("fiches_registre").select("id").in("registre", ["reclamation", "difficulte"]);
      if (session) q = q.eq("session_id", session);
      const { data: fiches, error } = await q.order("reference").limit(1000);
      if (error) absents.push("Fiches de réclamation et de difficulté");
      for (const { id } of fiches ?? []) {
        const [f, { data: envois }, { data: pieces }] = await Promise.all([lireFiche(sb, id), sb.from("envois_registre").select("*").eq("fiche_id", id).order("quand"), sb.from("pieces_registre").select("nom, created_at").eq("fiche_id", id)]);
        if (f) yield [libre(rangement(31), f.reference, "pdf"), await pdfFiche(f, (envois ?? []) as Envoi[], pieces ?? [])];
      }
    }
    if (absents.length) yield ["A LIRE - fichiers introuvables.txt", new TextEncoder().encode(`Ces fichiers n'ont pas pu être lus :\n${absents.join("\n")}\n`)];
  }
  const source = fichiers();
  let sortie: ReadableStreamDefaultController<Uint8Array>;
  const zip = new Zip((e, bloc, dernier) => { if (e) return sortie.error(e); sortie.enqueue(bloc); if (dernier) sortie.close(); });
  const flux = new ReadableStream<Uint8Array>({
    start(c) { sortie = c; },
    async pull() {
      try {
        const { value, done } = await source.next();
        if (done) return zip.end();
        const f = new ZipPassThrough(value[0]);
        zip.add(f); f.push(value[1], true);
      } catch (e) { console.error("Dossier d'audit :", e); sortie.error(e); }
    },
    async cancel() { await source.return(undefined); },
  });
  return new Response(flux, { headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="Dossier-Qualiopi-${ind ? `INDI-${ind}-` : ""}${aujourdhuiParis()}.zip"`, "cache-control": "private, no-store" } });
}
