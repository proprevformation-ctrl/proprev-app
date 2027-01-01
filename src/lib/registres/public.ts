import "server-only";
import type { PUBLIC } from "@/data/registres";
import { supabaseAdmin } from "../supabase/admin";
import { lireResponsables } from "./moteur";

export type Public = keyof typeof PUBLIC;
/** Un formulaire confidentiel n'ouvre que si quelqu'un le reçoit. `ecartables` : personnes que le demandeur peut exclure, s'il reste quelqu'un d'autre. */
export async function ouvertAuPublic() {
  const r = await lireResponsables(supabaseAdmin());
  const pour = (k: "signalement" | "mediation") => {
    const t = r[k], s = r[`${k}_suppleant`];
    if (!t && !s) return null;
    return { noms: [t, s].flatMap((p) => (p ? [p.nom] : [])), ecartables: t && s && t.id !== s.id ? [{ role: "titulaire" as const, nom: t.nom }, { role: "suppleant" as const, nom: s.nom }] : [] };
  };
  return { reclamation: { noms: [] as string[], ecartables: [] as { role: "titulaire" | "suppleant"; nom: string }[] }, mediation: pour("mediation"), signalement: pour("signalement") };
}
