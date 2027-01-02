"use server";
import { revalidatePath } from "next/cache";
import { corriger } from "@/lib/cours";
import { leconAutorisee } from "@/lib/espace";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function terminerLecon(jeton: string, id: string) {
  const { acces, lecon } = await leconAutorisee(jeton, id);
  if (acces.type !== "apprenant" || lecon.type === "quiz") return;
  const admin = supabaseAdmin();
  await admin.from("progression").upsert({ apprenant_id: acces.id, lecon_id: id }, { onConflict: "apprenant_id,lecon_id", ignoreDuplicates: true });
  const { error } = await admin.from("progression").update({ termine_le: new Date().toISOString() }).eq("apprenant_id", acces.id).eq("lecon_id", id).is("termine_le", null);
  if (error) throw new Error(error.message);
  revalidatePath(`/espace/${jeton}`, "layout");
}

export async function repondreQuiz(jeton: string, id: string, reponses: number[][]) {
  const { acces, lecon } = await leconAutorisee(jeton, id);
  if (lecon.type !== "quiz" || !lecon.questions?.length || !Array.isArray(reponses)) return { erreur: "Quiz indisponible." };
  const propres = lecon.questions.map((q, i) => (Array.isArray(reponses[i]) ? reponses[i] : []).filter((n) => Number.isInteger(n) && n >= 0 && n < q.choix.length));
  const { justes, score } = corriger(lecon.questions, propres);
  const reussi = score >= lecon.seuil;
  if (acces.type === "apprenant") { // un formateur peut essayer le quiz, sans trace
    const admin = supabaseAdmin();
    const { data: p } = await admin.from("progression").select("score, essais, termine_le").eq("apprenant_id", acces.id).eq("lecon_id", id).maybeSingle();
    const { error } = await admin.from("progression").upsert({
      apprenant_id: acces.id, lecon_id: id, score: Math.max(score, p?.score ?? 0), essais: (p?.essais ?? 0) + 1, reponses: propres,
      termine_le: p?.termine_le ?? (reussi ? new Date().toISOString() : null),
    }, { onConflict: "apprenant_id,lecon_id" });
    if (error) return { erreur: "Vos réponses ne sont pas enregistrées. Réessayez." };
    revalidatePath(`/espace/${jeton}`, "layout");
  }
  return { justes, score, reussi, explications: lecon.questions.map((q) => q.explication ?? null) };
}
