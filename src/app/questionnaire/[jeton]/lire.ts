import "server-only";
import type { Contrat } from "@/data/alternance";
import { supabaseAdmin } from "@/lib/supabase/admin";

type Lu = { id: string; contrat_id: string; partie: "employeur" | "apprenti"; recu_le: string | null; expire_le: string; contrats_alternance: Pick<Contrat, "employeur" | "apprenti"> & { updated_at: string; dossier_id: string; dossiers: { statut: string; responsable: string | null; signatures: { statut: string; groupe: string | null }[] } } };

/** Questionnaire d'un lien personnel. Il se ferme une fois reçu, expiré, ou dès que les documents partent en signature. */
export async function lireQuestionnaire(jeton: string) {
  if (!/^[0-9a-f]{48}$/.test(jeton)) return null;
  const { data } = await supabaseAdmin().from("questionnaires_alternance")
    .select("id, contrat_id, partie, recu_le, expire_le, contrats_alternance!inner(employeur, apprenti, updated_at, dossier_id, dossiers!inner(statut, responsable, signatures(statut, groupe)))").eq("jeton", jeton).maybeSingle();
  if (!data) return null;
  const { contrats_alternance: contrat, ...q } = data as unknown as Lu;
  const groupes = Object.groupBy(contrat.dossiers.signatures.filter((s) => s.groupe), (s) => s.groupe!);
  const enSignature = Object.values(groupes).some((l) => l!.every((s) => s.statut !== "annule"));
  const etat = q.recu_le ? "recu" as const : contrat.dossiers.statut !== "a_preparer" || enSignature || new Date(q.expire_le) < new Date() ? "ferme" as const : "ouvert" as const;
  return { ...q, contrat, etat };
}
