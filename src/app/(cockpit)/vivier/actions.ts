"use server";
import { revalidatePath } from "next/cache";
import { moi, peutEcrire } from "@/lib/auth";
import { ajouterJours, aujourdhuiParis } from "@/lib/dates";
import { champ } from "@/lib/format";
import { journaliser } from "@/lib/journal";
import { nomSujet } from "@/lib/communication/agents";
import { supabaseServeur } from "@/lib/supabase/server";

async function acces() {
  const m = await moi();
  if (!peutEcrire(m.role, "crm")) throw new Error("Votre rôle ne permet pas cette action.");
  return { m, sb: await supabaseServeur() };
}

export async function suivreDemande(id: string, f: FormData) {
  const { m, sb } = await acces();
  const statut = champ(f, "statut");
  const { error } = await sb.from("candidatures").update({ statut, notes: champ(f, "notes") }).eq("id", id);
  if (error) throw new Error(error.message);
  await journaliser(sb, m.id, "candidature", id, `statut ${statut}`);
  revalidatePath("/vivier");
}

/** Crée la fiche définitive : formateur, apprenant, ou entreprise avec son contact et une affaire à suivre. */
export async function creerFiche(id: string) {
  const { m, sb } = await acces();
  if (m.role === "commercial") {
    const { data } = await sb.from("candidatures").select("type").eq("id", id).single();
    if (data?.type !== "entreprise") throw new Error("La direction ou la gestion crée les fiches formateur et apprenant.");
  }
  // réservation : un double clic ne crée pas deux fiches
  const { data: c } = await sb.from("candidatures").update({ fiche_creee: true, statut: "retenu" }).eq("id", id).eq("fiche_creee", false).select("*").maybeSingle();
  if (!c) return;
  const themes = (c.sujets as string[]).map(nomSujet).join(", ");
  try {
    const verifier = (e: { message: string } | null) => { if (e) throw new Error(e.message); };
    if (c.type === "formateur") {
      verifier((await sb.from("formateurs").insert({ nom: c.nom, email: c.email, telephone: c.telephone, specialites: [themes, c.experience].filter(Boolean).join("\n") || null, statut: "prestataire" })).error);
    } else if (c.type === "candidat") {
      verifier((await sb.from("apprenants").insert({ nom: c.nom, email: c.email, telephone: c.telephone })).error);
    } else {
      const { data: e, error } = await sb.from("entreprises").insert({ nom: c.societe ?? c.nom, notes: c.message, apporteur: c.source ? `Post ${c.source}` : "Formulaire en ligne", created_by: m.id }).select("id").single();
      verifier(error);
      verifier((await sb.from("contacts").insert({ entreprise_id: e!.id, nom: c.nom, email: c.email, telephone: c.telephone, consentement_prospection: true })).error);
      verifier((await sb.from("affaires").insert({ entreprise_id: e!.id, titre: themes || "Demande reçue en ligne", etape: "contact", prochaine_action: "Rappeler", prochaine_date: ajouterJours(aujourdhuiParis(), 1), responsable: m.id })).error);
    }
  } catch (e) {
    await sb.from("candidatures").update({ fiche_creee: false, statut: c.statut }).eq("id", id);
    throw e;
  }
  await journaliser(sb, m.id, "candidature", id, "fiche créée");
  revalidatePath("/vivier");
}

/** Droit à l'effacement (RGPD). */
export async function effacerDemande(id: string) {
  const { m, sb } = await acces();
  await sb.from("candidatures").delete().eq("id", id);
  await journaliser(sb, m.id, "candidature", id, "effacement");
  revalidatePath("/vivier");
}
