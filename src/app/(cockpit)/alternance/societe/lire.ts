import "server-only";
import { COLONNES, circuits, lireCfa, nomApprenti, signe, type Ligne } from "@/lib/alternance/dossier";
import { rubriques } from "@/lib/alternance/demande";
import type { supabaseServeur } from "@/lib/supabase/server";

/** Contrats d'une société, du plus ancien au plus récent, sans ceux qui sont annulés, refusés ou rompus. */
export async function lireSociete(sb: Awaited<ReturnType<typeof supabaseServeur>>, id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const [{ data: societe }, { data, error }] = await Promise.all([
    sb.from("entreprises").select("id, nom").eq("id", id).maybeSingle(),
    sb.from("contrats_alternance").select(COLONNES).eq("dossiers.entreprise_id", id).order("created_at"),
  ]);
  if (error) throw new Error(error.message);
  if (!societe) return null;
  const contrats = (data as unknown as Ligne[]).filter((c) => !c.rupture_le && !["annule", "refuse"].includes(c.dossiers.statut));
  return { societe: societe as { id: string; nom: string }, contrats };
}
export function ficheDemande(c: Ligne) {
  const { cfa } = lireCfa(c.dossiers.organismes);
  return { nom: nomApprenti(c.apprenti), venuPar: c.contrat.venu_par ?? "", formation: c.formation.intitule ?? "", rubriques: rubriques(c, cfa, c.dossiers.financeur, signe(circuits(c.dossiers.signatures, "convention"))) };
}
