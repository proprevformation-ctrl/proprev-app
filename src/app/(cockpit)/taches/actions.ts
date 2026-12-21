"use server";
import { revalidatePath } from "next/cache";
import { moi } from "@/lib/auth";
import { supabaseServeur } from "@/lib/supabase/server";
import { champ } from "@/lib/format";

export async function creerTache(f: FormData) {
  const m = await moi();
  const sb = await supabaseServeur();
  const titre = champ(f, "titre");
  if (!titre) return;
  await sb.from("taches").insert({ titre, echeance: champ(f, "echeance"), priorite: Number(champ(f, "priorite") ?? 2), responsable: champ(f, "responsable") ?? m.id, created_by: m.id });
  revalidatePath("/taches");
}

export async function changerStatutTache(id: string, f: FormData) {
  const sb = await supabaseServeur();
  await sb.from("taches").update({ statut: champ(f, "statut"), responsable: champ(f, "responsable") }).eq("id", id);
  revalidatePath("/taches");
}
