"use server";
import { revalidatePath } from "next/cache";
import { moi } from "@/lib/auth";
import { supabaseServeur } from "@/lib/supabase/server";
import { champ } from "@/lib/format";

export async function creerAffaire(f: FormData) {
  const m = await moi();
  const sb = await supabaseServeur();
  const montant = champ(f, "montant");
  const proba = champ(f, "probabilite");
  const { error } = await sb.from("affaires").insert({
    entreprise_id: champ(f, "entreprise_id"),
    titre: champ(f, "titre") ?? "Nouvelle affaire",
    montant: montant ? Number(montant) : null,
    probabilite: proba ? Number(proba) : null,
    prochaine_action: champ(f, "prochaine_action"),
    prochaine_date: champ(f, "prochaine_date"),
    responsable: m.id,
  });
  if (error) throw new Error(error.message);
  revalidatePath("/affaires");
}

export async function changerEtape(id: string, f: FormData) {
  const sb = await supabaseServeur();
  await sb.from("affaires").update({
    etape: champ(f, "etape"),
    prochaine_action: champ(f, "prochaine_action"),
    prochaine_date: champ(f, "prochaine_date"),
    updated_at: new Date().toISOString(),
  }).eq("id", id);
  revalidatePath("/affaires");
}
