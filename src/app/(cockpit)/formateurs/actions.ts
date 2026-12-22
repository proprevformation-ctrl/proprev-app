"use server";
import { revalidatePath } from "next/cache";
import { moi, peutEcrire } from "@/lib/auth";
import { champ } from "@/lib/format";
import { supabaseServeur } from "@/lib/supabase/server";

export async function enregistrerFormateur(id: string | null, f: FormData) {
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) throw new Error("Réservé à la direction et à la gestion.");
  const sb = await supabaseServeur();
  const v = { nom: champ(f, "nom"), email: champ(f, "email")?.toLowerCase() ?? null, telephone: champ(f, "telephone"), statut: champ(f, "statut") ?? "prestataire", siret: champ(f, "siret"), nda: champ(f, "nda"), specialites: champ(f, "specialites") };
  const { error } = id ? await sb.from("formateurs").update(v).eq("id", id) : await sb.from("formateurs").insert(v);
  if (error) throw new Error(error.message);
  revalidatePath("/formateurs");
}
