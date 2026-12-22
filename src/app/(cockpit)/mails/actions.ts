"use server";
import { revalidatePath } from "next/cache";
import { moi } from "@/lib/auth";
import { supabaseServeur } from "@/lib/supabase/server";
import { heureParis } from "@/lib/dates";
import { champ } from "@/lib/format";

export async function programmerMail(_e: { message?: string; erreur?: string } | undefined, f: FormData) {
  const m = await moi();
  const sb = await supabaseServeur();
  const quand = champ(f, "envoyer_le");
  const a = champ(f, "destinataire");
  const sujet = champ(f, "sujet");
  const corps = champ(f, "corps");
  if (!a || !sujet || !corps) return { erreur: "Destinataire, objet et message sont obligatoires." };
  const instant = quand ? heureParis(quand) : new Date().toISOString();
  const { error } = await sb.from("mails_programmes").insert({
    destinataire: a, copie: champ(f, "copie"), sujet, corps, envoyer_le: instant,
    dossier_id: champ(f, "dossier_id"), entreprise_id: champ(f, "entreprise_id"), created_by: m.id,
  });
  if (error) return { erreur: error.message };
  revalidatePath("/mails");
  return { message: quand ? "Mail programmé." : "Mail mis en file : il part dans les 5 minutes." };
}

export async function annulerMail(id: string) {
  const sb = await supabaseServeur();
  await sb.from("mails_programmes").update({ statut: "annule" }).eq("id", id).eq("statut", "programme");
  revalidatePath("/mails");
}

export async function relancerMail(id: string) {
  const sb = await supabaseServeur();
  await sb.from("mails_programmes").update({ statut: "programme", erreur: null }).eq("id", id).eq("statut", "erreur");
  revalidatePath("/mails");
}
