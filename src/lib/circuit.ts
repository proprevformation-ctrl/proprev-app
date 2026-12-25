import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { envoyerMail } from "./mail";
import { empreinte, lienSignature } from "./signature";
import { supabaseAdmin } from "./supabase/admin";
import type { Zone } from "./pdfTexte";
import { archiverSigne } from "./qualiopi/archive";

export type Signataire = { nom: string; email: string; zone: Zone | Zone[] | null };
type Ligne = { id: string; jeton: string; titre: string; signataire_nom: string; signataire_email: string };

export const inviter = (s: Ligne, relance = false) => envoyerMail({
  a: s.signataire_email,
  sujet: `${relance ? "Rappel : d" : "D"}ocument à signer : ${s.titre}`,
  texte: `Bonjour ${s.signataire_nom},\n\nProprev Formation vous invite à signer le document « ${s.titre} ».\n\nOuvrez ce lien personnel pour le lire et le signer (valable 30 jours) :\n${lienSignature(s.jeton)}\n\nCe lien vous est propre : ne le transférez pas.\n\nBien cordialement,\nL'équipe Proprev Formation`,
});

/** Fait signer un PDF par plusieurs personnes, l'une après l'autre. Renvoie le problème d'envoi du premier mail, s'il y en a un. */
export async function lancerCircuit(o: { titre: string; octets: Uint8Array; signataires: Signataire[]; dossierId: string | null; par: string | null }) {
  return (await ouvrirCircuit({ ...o, dossier: "alternance", groupe: crypto.randomUUID() })).echec;
}
/** `sansMail` : la première personne est déjà devant son écran, on lui ouvre directement la page de signature. */
export async function ouvrirCircuit(o: { titre: string; octets: Uint8Array; signataires: Signataire[]; dossierId: string | null; par: string | null; dossier: string; groupe: string; sansMail?: boolean }) {
  const admin = supabaseAdmin(), groupe = o.groupe, chemin = `${o.dossier}/signatures/${groupe}/original.pdf`;
  const { error: e1 } = await admin.storage.from("documents").upload(chemin, o.octets, { contentType: "application/pdf" });
  if (e1) throw new Error(e1.message);
  const { data, error } = await admin.from("signatures").insert(o.signataires.map((s, i) => ({
    titre: o.titre, fichier_original: chemin, empreinte_originale: empreinte(o.octets), signataire_nom: s.nom, signataire_email: s.email, zone: s.zone,
    groupe, ordre: i + 1, statut: i ? "a_venir" : "en_attente", confidentiel: true, dossier_id: o.dossierId, created_by: o.par,
  }))).select("id, jeton, titre, signataire_nom, signataire_email, ordre");
  if (error) throw new Error(error.message);
  const premier = data.find((s) => s.ordre === 1)!;
  if (o.sansMail) return { jeton: premier.jeton as string, echec: null };
  try { await inviter(premier); return { jeton: premier.jeton as string, echec: null }; } catch (e) { return { jeton: premier.jeton as string, echec: (e as Error).message }; }
}

/** Après une signature : ouvre le document signé au suivant. Renvoie false s'il n'y a plus personne. */
export async function inviterSuivant(admin: SupabaseClient, groupe: string, ordre: number, chemin: string, hash: string) {
  const { data: s } = await admin.from("signatures").update({
    statut: "en_attente", fichier_original: chemin, empreinte_originale: hash, expire_le: new Date(Date.now() + 30 * 864e5).toISOString(),
  }).eq("groupe", groupe).eq("ordre", ordre + 1).eq("statut", "a_venir").select("id, jeton, titre, signataire_nom, signataire_email, dossier_id, created_by").maybeSingle();
  if (!s) return false;
  try { await inviter(s); } catch (e) {
    // le mail n'est pas parti : quelqu'un de l'équipe doit envoyer le lien
    console.error("Invitation à signer :", (e as Error).message);
    await admin.from("taches").insert({ titre: `Envoyer le lien de signature à ${s.signataire_nom} : ${s.titre}`, dossier_id: s.dossier_id, responsable: s.created_by });
  }
  return true;
}

/** Tout le monde a signé : copie finale à chaque signataire et tâche pour l'équipe. */
export async function finirCircuit(admin: SupabaseClient, groupe: string, signe: Uint8Array) {
  const { data } = await admin.from("signatures").select("titre, statut, signataire_nom, signataire_email, dossier_id, created_by").eq("groupe", groupe).order("ordre");
  if (!data?.length || data.some((s) => s.statut !== "signe")) return; // circuit annulé entre-temps
  const { titre, dossier_id, created_by } = data[0];
  // un document Qualiopi se range tout seul dans ses archives : pas de tâche
  const qualiopi = await archiverSigne(admin, groupe, signe).catch((e: Error) => { console.error("Archivage :", e.message); return true; }); // repris par la tâche d'envoi des mails
  if (!qualiopi) await admin.from("taches").insert({ titre: `Signé par toutes les parties : ${titre}`, dossier_id, responsable: created_by });
  const piece = { nom: `${titre.replace(/[^\p{L}\p{N} _-]/gu, "").slice(0, 80) || "document"} - signé.pdf`, contenu: Buffer.from(signe), type: "application/pdf" };
  const envois = await Promise.allSettled(data.map((s) => envoyerMail({
    a: s.signataire_email, sujet: `Document signé : ${titre}`,
    texte: `Bonjour ${s.signataire_nom},\n\n« ${titre} » est signé par toutes les parties. Vous trouverez votre copie en pièce jointe.\n\nBien cordialement,\nL'équipe Proprev Formation`,
    pieces: [piece],
  })));
  envois.forEach((e, i) => { if (e.status === "rejected") console.error(`Copie signée non envoyée (signataire ${i + 1}) :`, String(e.reason)); });
}

/** Rappel aux personnes dont on attend la signature : tous les 3 jours, quatre fois au plus. À appeler en journée. */
export async function rappelerSignatures(admin: SupabaseClient, groupes: string[], maintenant = new Date()) {
  if (!groupes.length) return 0;
  const seuil = new Date(maintenant.getTime() - 72 * 36e5).toISOString();
  let rappels = 0;
  // le lien dure 30 jours à partir de l'invitation : expire_le donne donc la date d'envoi
  const { data } = await admin.from("signatures").select("id, groupe, relances, jeton, titre, signataire_nom, signataire_email").in("groupe", groupes).eq("statut", "en_attente")
    .gt("expire_le", maintenant.toISOString()).lt("expire_le", new Date(maintenant.getTime() + 27 * 864e5).toISOString()).lt("relances", 4).or(`derniere_relance.is.null,derniere_relance.lt.${seuil}`).limit(15);
  for (const x of data ?? []) {
    const { data: pris } = await admin.from("signatures").update({ relances: x.relances + 1, derniere_relance: maintenant.toISOString() }).eq("id", x.id).eq("relances", x.relances).eq("statut", "en_attente").select("id");
    if (!pris?.length) continue;
    try { await inviter(x, true); rappels++; } catch (e) { console.error("Rappel de signature :", (e as Error).message); }
  }
  return rappels;
}
