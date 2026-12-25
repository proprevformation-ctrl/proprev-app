import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MODELES } from "@/data/qualiopi";
import { envoyerMail, type PieceJointe } from "../mail";
import { empreinte } from "../signature";
import { nomFichier } from "./contenu";

type Personne = { nom: string | null; email: string };

/** Envoie un mail et en garde la trace exacte (sans le lien personnel) : c'est la preuve d'envoi demandée en audit. */
export async function envoyerEtTracer(admin: SupabaseClient, documentId: string, p: Personne, m: { sujet: string; texte: string; pieces?: PieceJointe[] }) {
  await envoyerMail({ a: p.email, ...m });
  const { error } = await admin.from("envois_qualiopi").insert({
    document_id: documentId, nom: p.nom, destinataire: p.email, sujet: m.sujet, pieces: m.pieces?.map((x) => x.nom) ?? [],
    texte: m.texte.replace(/https?:\/\/\S+\/(document|signer)\/[0-9a-f]{48}/g, "[lien personnel]"),
  });
  if (error) console.error("Preuve d'envoi non enregistrée :", error.message);
}

/** Pièces déjà archivées, jointes à un mail. 15 Mo au plus en tout. */
export async function lirePieces(admin: SupabaseClient, ids: string[]): Promise<PieceJointe[]> {
  if (!ids.length) return [];
  const { data } = await admin.from("documents_qualiopi").select("titre, fichier").in("id", ids).eq("statut", "archive");
  const pieces: PieceJointe[] = [];
  let total = 0;
  for (const d of data ?? []) {
    const { data: f } = await admin.storage.from("documents").download(d.fichier);
    if (!f) throw new Error(`La pièce jointe « ${d.titre} » est introuvable.`);
    const contenu = Buffer.from(await f.arrayBuffer());
    if ((total += contenu.length) > 15 * 1024 * 1024) throw new Error("Les pièces jointes dépassent 15 Mo : retirez-en une.");
    pieces.push({ nom: `${nomFichier(d.titre)}.${d.fichier.split(".").at(-1)}`, contenu });
  }
  return pieces;
}

/** Programme de la formation, remis avec la convocation (article L.6353-8 du code du travail). */
async function programmeDe(admin: SupabaseClient, sessionId: string | null): Promise<PieceJointe[]> {
  if (!sessionId) return [];
  const { data } = await admin.from("sessions").select("formations(programme, programme_nom)").eq("id", sessionId).maybeSingle(), f = data?.formations as unknown as { programme: string | null; programme_nom: string | null } | null;
  if (!f?.programme) return [];
  const { data: pdf } = await admin.storage.from("documents").download(f.programme);
  if (!pdf) throw new Error("Le programme de la formation est introuvable.");
  return [{ nom: `Programme - ${nomFichier((f.programme_nom ?? "formation").replace(/\.pdf$/i, ""))}.pdf`, contenu: Buffer.from(await pdf.arrayBuffer()), type: "application/pdf" }];
}

/** Envoie la version définitive en pièce jointe. */
export async function remettre(admin: SupabaseClient, d: { id: string; titre: string }, p: Personne, octets: Uint8Array, joints: PieceJointe[] = []) {
  await envoyerEtTracer(admin, d.id, p, {
    sujet: d.titre, pieces: [{ nom: `${nomFichier(d.titre)}.pdf`, contenu: Buffer.from(octets), type: "application/pdf" }, ...joints],
    texte: `Bonjour ${p.nom ?? ""},\n\nVous trouverez en pièce jointe le document « ${d.titre} »${joints.length ? ", avec les documents qui l'accompagnent" : ""}.\n\nPour toute question, répondez simplement à ce mail.\n\nBien cordialement,\nL'équipe Proprev Formation`,
  });
}

/** Fige la version définitive, puis l'envoie à ceux qui doivent la recevoir. Sans effet si elle est déjà archivée. */
export async function archiver(admin: SupabaseClient, id: string, octets: Uint8Array, o: { dejaEnvoye?: string[] } = {}) {
  const chemin = `qualiopi/archives/${id}/${crypto.randomUUID()}.pdf`;
  const { error: e1 } = await admin.storage.from("documents").upload(chemin, octets, { contentType: "application/pdf" });
  if (e1) throw new Error(e1.message);
  const { data: d, error } = await admin.from("documents_qualiopi").update({ statut: "archive", fichier: chemin, empreinte: empreinte(octets), archive_le: new Date().toISOString(), erreur: null, updated_at: new Date().toISOString() })
    .eq("id", id).is("archive_le", null).neq("statut", "annule").select("id, titre, modele, session_id, joints, participants_qualiopi(role, nom, email)").maybeSingle();
  if (error || !d) { await admin.storage.from("documents").remove([chemin]); if (error) throw new Error(error.message); return; }
  await admin.from("journal").insert({ qui: null, objet: "document qualiopi", objet_id: id, action: "archivé", details: { empreinte: empreinte(octets) } });
  const roles: string[] = MODELES[d.modele]?.remise ?? [], echecs: string[] = [];
  const pour = d.participants_qualiopi.filter((p) => (roles.includes(p.role) || p.role.startsWith("destinataire")) && p.email && !o.dejaEnvoye?.includes(p.email));
  if (!pour.length) return;
  let joints: PieceJointe[] = [];
  try { joints = [...await lirePieces(admin, d.joints), ...(d.modele === "convocation" ? await programmeDe(admin, d.session_id) : [])]; } catch (e) { echecs.push((e as Error).message); }
  for (const p of pour) {
    try { await remettre(admin, d, p, octets, joints); } catch (e) { echecs.push(`${p.nom ?? p.email} : mail non parti (${(e as Error).message})`); }
  }
  if (echecs.length) await admin.from("documents_qualiopi").update({ erreur: echecs.join("\n").slice(0, 500) }).eq("id", id);
}

/** Appelé quand la dernière personne a signé. Renvoie false si ce circuit n'est pas un document Qualiopi. */
export async function archiverSigne(admin: SupabaseClient, groupe: string, octets: Uint8Array) {
  const { data } = await admin.from("documents_qualiopi").select("id").eq("groupe", groupe).maybeSingle();
  if (!data) return false;
  // les signataires reçoivent déjà leur copie signée
  const { data: s } = await admin.from("signatures").select("signataire_email").eq("groupe", groupe);
  await archiver(admin, data.id, octets, { dejaEnvoye: (s ?? []).map((x) => x.signataire_email) });
  return true;
}
