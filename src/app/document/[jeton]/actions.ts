"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { Etat } from "@/components/FormEtat";
import { controlerReponses, lireReponses } from "@/lib/qualiopi/contenu";
import { avancer } from "@/lib/qualiopi/suivi";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { lireParJeton } from "./lire";

export async function repondre(jeton: string, _: Etat, f: FormData): Promise<Etat> {
  const x = await lireParJeton(jeton);
  if (!x || x.etat !== "ouvert") return { erreur: "Ce lien n'est plus valable. Contactez Proprev Formation." };
  const sb = supabaseAdmin(), r = lireReponses(x.sections, x.role, f), maintenant = new Date().toISOString();
  const { error } = await sb.from("participants_qualiopi").update({ reponses: r, updated_at: maintenant }).eq("id", x.p.id).is("recu_le", null);
  if (error) { console.error("Document non enregistré :", error.message); return { erreur: "Un problème est survenu. Réessayez dans quelques minutes." }; }
  revalidatePath(`/document/${jeton}`);
  if (f.get("intention") === "brouillon") return { message: "C'est enregistré. Revenez avec le même lien pour terminer." };
  const e = controlerReponses(x.sections, x.role, r, x.pieces.map((p) => p.cle));
  if (e.length) return { erreur: `Vos réponses sont enregistrées, mais il reste à compléter :\n${e.join("\n")}` };
  const { data: fini } = await sb.from("participants_qualiopi").update({ recu_le: maintenant }).eq("id", x.p.id).is("recu_le", null).select("id");
  if (!fini?.length) return { message: "Merci, vos réponses sont bien reçues." };
  await sb.from("journal").insert({ qui: null, objet: "document qualiopi", objet_id: x.d.id, action: `réponse reçue : ${x.role}` });
  let suite: Awaited<ReturnType<typeof avancer>> | null = null;
  try { suite = await avancer(sb, x.d.id, { present: x.role }); } catch (err) {
    // la réponse est gardée ; l'équipe voit le problème sur le document
    console.error("Suite du document :", err);
    await sb.from("documents_qualiopi").update({ statut: "a_traiter", erreur: (err as Error).message.slice(0, 500) }).eq("id", x.d.id).in("statut", ["envoye", "a_traiter"]);
  }
  if (suite?.jeton) redirect(`/signer/${suite.jeton}`);
  return { message: "Merci, vos réponses sont bien reçues." };
}
