"use server";
import { revalidatePath } from "next/cache";
import { moi } from "@/lib/auth";
import { supabaseServeur } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { champ } from "@/lib/format";
import { envoyerMail } from "@/lib/mail";
import { empreinte, lienSignature } from "@/lib/signature";
import { journaliser } from "@/lib/journal";

export async function demanderSignature(_e: { message?: string; erreur?: string } | undefined, f: FormData) {
  const m = await moi();
  if (m.role === "formateur") return { erreur: "Réservé à l'équipe administrative et commerciale." };
  const fichier = f.get("fichier");
  const titre = champ(f, "titre");
  const nom = champ(f, "signataire_nom");
  const email = champ(f, "signataire_email");
  if (!(fichier instanceof File) || fichier.size === 0 || !titre || !nom || !email) return { erreur: "Titre, signataire, e-mail et fichier PDF sont obligatoires." };
  if (fichier.type !== "application/pdf") return { erreur: "Le document doit être un PDF." };
  if (fichier.size > 4 * 1024 * 1024) return { erreur: "Le PDF dépasse 4 Mo : compressez-le avant de l'envoyer." };
  const octets = new Uint8Array(await fichier.arrayBuffer());
  const chemin = `signatures/${crypto.randomUUID()}/original.pdf`;
  const admin = supabaseAdmin();
  const { error: e1 } = await admin.storage.from("documents").upload(chemin, octets, { contentType: "application/pdf" });
  if (e1) return { erreur: e1.message };
  const sb = await supabaseServeur();
  const { data, error } = await sb.from("signatures").insert({
    titre, fichier_original: chemin, empreinte_originale: empreinte(octets), signataire_nom: nom, signataire_email: email,
    dossier_id: champ(f, "dossier_id"), created_by: m.id,
  }).select("id, jeton").single();
  if (error) return { erreur: error.message };
  await journaliser(sb, m.id, "signature", data.id, "demande", { email });
  try {
    await envoyerMail({
      a: email,
      sujet: `Document à signer : ${titre}`,
      texte: `Bonjour ${nom},\n\nProprev Formation vous invite à signer le document « ${titre} ».\n\nOuvrez ce lien personnel pour le lire et le signer (valable 30 jours) :\n${lienSignature(data.jeton)}\n\nCe lien vous est propre : ne le transférez pas.\n\nBien cordialement,\nL'équipe Proprev Formation`,
    });
  } catch (e) {
    revalidatePath("/signatures");
    return { erreur: `Demande créée, mais le mail n'est pas parti (${(e as Error).message}). Copiez le lien depuis la liste.` };
  }
  revalidatePath("/signatures");
  return { message: `Demande envoyée à ${email}.` };
}

export async function annulerSignature(id: string) {
  const sb = await supabaseServeur();
  const { data } = await sb.from("signatures").update({ statut: "annule" }).eq("id", id).eq("statut", "en_attente").select("groupe").maybeSingle();
  if (data?.groupe) {
    await sb.from("signatures").update({ statut: "annule" }).eq("groupe", data.groupe).eq("statut", "a_venir");
    await sb.from("documents_qualiopi").update({ statut: "a_traiter", groupe: null }).eq("groupe", data.groupe).eq("statut", "en_signature");
  }
  revalidatePath("/signatures");
}
