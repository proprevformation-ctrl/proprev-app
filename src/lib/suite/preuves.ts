import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { client } from "@/data/pdc";
import { circuits, signe } from "../alternance/dossier";
import { lireOrganisme, parOrdre } from "../pdc/demande";
import { seancesFeuille } from "../pdc/emargement";
import { feuillePdc } from "../pdc/fin";
import { nomFichier } from "../qualiopi/contenu";
import { pdfPreuve } from "../qualiopi/pdf";
import { toutClos } from "./etapes";
import { lireFaits } from "./moteur";

/** Indicateurs prouvés par chaque pièce d'un dossier de formation. */
const POUR = { accord: [5, 9], information: [1, 5, 6, 9, 15], emargement: [12], certificats: [11, 12], attestations: [11], envois: [11] };
export type Preuve = { indicateurs: number[]; nom: string; octets: Uint8Array };

/** Dossiers de formation qui ont au moins un document signé ou un envoi, pour toutes les sessions ou une seule. */
export async function dossiersAvecPreuves(sb: SupabaseClient, session: string | null, indicateur: number) {
  if (indicateur && !Object.values(POUR).some((l) => l.includes(indicateur))) return [];
  const ids: string[] = [];
  for (let i = 0; ; i += 500) {
    let r = sb.from("demandes_pdc").select("dossier_id, dossiers!inner(session_id, signatures(statut), envois_suite(statut))");
    if (session) r = r.eq("dossiers.session_id", session);
    const { data, error } = await r.order("dossier_id").range(i, i + 499);
    if (error) throw new Error(error.message);
    for (const x of data as unknown as { dossier_id: string; dossiers: { signatures: { statut: string }[]; envois_suite: { statut: string }[] } }[]) if (x.dossiers.signatures.some((s) => s.statut === "signe") || x.dossiers.envois_suite.some((e) => e.statut === "envoye")) ids.push(x.dossier_id);
    if (data.length < 500) return ids;
  }
}

/** Preuves d'un dossier : document signé, émargement, certificats, attestations et relevés des mails partis. Rien n'est créé ni signé ici. */
export async function preuvesDossier(admin: SupabaseClient, dossierId: string, absents: string[]): Promise<Preuve[]> {
  const f = await lireFaits(admin, dossierId), l: Preuve[] = [];
  if (!f) return l;
  const d = f.x.donnees, qui = nomFichier(`${d.denomination ?? ""} ${d.intitule ?? ""}`.trim(), 70), ajouter = (indicateurs: number[], nom: string, octets: Uint8Array) => l.push({ indicateurs, nom: `${nom} - ${qui}`, octets });
  const noms = { convention: "Convention signée", contrat: "Contrat signé", certificats: "Certificats de réalisation", attestations: "Attestations de formation" } as const;
  for (const doc of ["convention", "contrat", "certificats", "attestations"] as const) {
    const c = circuits(f.signatures, doc);
    if (!c || !signe(c)) continue;
    const chemin = c.toSorted((a, b) => a.ordre - b.ordre).at(-1)!.fichier_signe, { data } = chemin ? await admin.storage.from("documents").download(chemin) : { data: null };
    if (data) ajouter(doc === "certificats" || doc === "attestations" ? POUR[doc] : POUR.accord, noms[doc], new Uint8Array(await data.arrayBuffer())); else absents.push(`${noms[doc]} - ${qui}`);
  }
  if (f.session && toutClos(f) && f.memesDates && f.session.seances.some((s) => s.emargements.some((e) => e.apprenant_id)))
    ajouter(POUR.emargement, "Feuille d'émargement", await feuillePdc(d, parOrdre(f.x.salaries_pdc), lireOrganisme(f.x.dossiers.organismes).organisme, await seancesFeuille(f.session)));
  for (const [debut, indicateurs, nom] of [["avant:", POUR.information, client(d) === "particulier" ? "Information du stagiaire" : "Information des stagiaires"], ["fin:", POUR.envois, "Envoi des documents de fin"]] as const) {
    const envois = f.envois.filter((e) => e.cle.startsWith(debut) && e.statut === "envoye" && e.destinataire && e.sujet).map((e) => ({ quand: e.quand, nom: e.nom, destinataire: e.destinataire!, sujet: e.sujet!, texte: e.texte ?? "", pieces: e.pieces }));
    if (envois.length) ajouter([...indicateurs], `${nom}, preuve d'envoi`, await pdfPreuve(`${nom} : ${d.intitule}`, "Cockpit Proprev Formation", envois, []));
  }
  return l;
}
