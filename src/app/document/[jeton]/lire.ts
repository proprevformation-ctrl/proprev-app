import "server-only";
import type { Role } from "@/data/qualiopi";
import { contenu, lireDocument } from "@/lib/qualiopi/suivi";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** Document d'un lien personnel : ouvert tant que la personne n'a pas répondu et que le document n'est ni signé, ni archivé, ni annulé. */
export async function lireParJeton(jeton: string) {
  if (!/^[0-9a-f]{48}$/.test(jeton)) return null;
  const sb = supabaseAdmin();
  const { data } = await sb.from("participants_qualiopi").select("id, document_id").eq("jeton", jeton).maybeSingle();
  const d = data && await lireDocument(sb, data.document_id), p = d?.participants_qualiopi.find((x) => x.id === data!.id);
  if (!d || !p || p.role === "proprev" || !d.modele) return null;
  const c = await contenu(sb, d), pieces = d.pieces_qualiopi.filter((x) => x.role === p.role);
  const etat = p.recu_le ? "recu" as const : d.statut !== "envoye" || !p.expire_le || new Date(p.expire_le) < new Date() || !c.sections.some((s) => s.role === p.role) ? "ferme" as const : "ouvert" as const;
  return { d, p, role: p.role as Role, pieces, etat, ...c };
}
