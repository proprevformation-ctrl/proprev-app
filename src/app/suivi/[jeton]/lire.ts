import "server-only";
import { COLONNES_FICHE, type Fiche } from "@/lib/registres/moteur";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** Fiche d'un lien personnel. Seules les absences et les réclamations en ont un ; ouvert deux mois. */
export async function lireSuivi(jeton: string) {
  if (!/^[0-9a-f]{48}$/.test(jeton)) return null;
  const { data } = await supabaseAdmin().from("fiches_registre").select(COLONNES_FICHE).eq("jeton", jeton).in("registre", ["absence", "reclamation"]).maybeSingle();
  const f = data as unknown as Fiche | null;
  return f && { f, ouvert: !f.clos_le && Date.now() - new Date(f.created_at).getTime() < 60 * 864e5 };
}
