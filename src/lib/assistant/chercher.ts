import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { normaliser } from "./texte";
import type { Passage } from "./verdict";

/** Passages les plus proches d'une question ou de quelques mots. Recherche dans la base, sans IA. */
export async function chercher(sb: SupabaseClient, mots: string, n: number): Promise<Passage[]> {
  const { data, error } = await sb.rpc("chercher_passages", { q: normaliser(mots), n });
  if (error) throw new Error(error.message);
  return data as Passage[];
}

/** Vrai si la dernière lecture des documents est complète et récente. */
export async function documentsAJour(sb: SupabaseClient, ageMaxMs: number) {
  const { data } = await sb.from("assistant_etat").select("fin, complet").eq("id", 1).maybeSingle();
  return Boolean(data?.complet && data.fin && Date.parse(data.fin) > Date.now() - ageMaxMs);
}
