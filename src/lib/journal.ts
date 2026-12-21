import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Trace qui a fait quoi : utile en audit Qualiopi et en contrôle financeur. */
export async function journaliser(sb: SupabaseClient, qui: string | null, objet: string, objetId: string | null, action: string, details?: unknown) {
  await sb.from("journal").insert({ qui, objet, objet_id: objetId, action, details: details ?? null });
}
