import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { lireFichierCours } from "@/lib/cours";

/**
 * Enregistre un cours préparé, toujours en brouillon.
 * Avec « maj », un brouillon du même titre et du même plan reçoit les nouveaux textes : ses leçons gardent leur
 * identifiant, donc la progression des apprenants. Un cours publié n'est jamais modifié ici.
 */
export async function deposerCours(sb: SupabaseClient, texte: string, auteur: string | null, maj = false): Promise<{ id: string; lecons: number } | { erreur: string }> {
  const lu = lireFichierCours(texte);
  if ("erreur" in lu) return lu;
  const { data: memes, error: e0 } = await sb.from("cours").select("id, publie, lecons(id, titre, type, ordre)").eq("titre", lu.titre).limit(2);
  if (e0) return { erreur: e0.message };
  if (memes.length) {
    if (!maj) return { erreur: `Le cours « ${lu.titre} » existe déjà.` };
    const c = memes[0] as { id: string; publie: boolean; lecons: { id: string; titre: string; type: string; ordre: number }[] };
    const avant = [...c.lecons].sort((a, b) => a.ordre - b.ordre);
    if (memes.length > 1 || c.publie) return { erreur: `Le cours « ${lu.titre} » est publié ou en double : il ne peut pas être remplacé.` };
    if (avant.length !== lu.lecons.length || avant.some((l, i) => l.titre !== lu.lecons[i].titre || l.type !== lu.lecons[i].type)) return { erreur: `Le plan du cours « ${lu.titre} » a changé : il ne peut pas être remplacé.` };
    for (const [i, l] of lu.lecons.entries()) {
      const { error } = await sb.from("lecons").update({ contenu: l.contenu, questions: l.questions, seuil: l.seuil, duree_minutes: l.duree_minutes }).eq("id", avant[i].id);
      if (error) return { erreur: `« ${l.titre} » : ${error.message}` };
    }
    return { id: c.id, lecons: avant.length };
  }
  const { data, error } = await sb.from("cours").insert({ titre: lu.titre, description: lu.description, created_by: auteur }).select("id").single();
  if (error) return { erreur: error.message };
  const { error: e2 } = await sb.from("lecons").insert(lu.lecons.map((l, i) => ({ ...l, cours_id: data.id, ordre: i + 1 })));
  if (e2) { await sb.from("cours").delete().eq("id", data.id); return { erreur: e2.message }; }
  return { id: data.id, lecons: lu.lecons.length };
}
