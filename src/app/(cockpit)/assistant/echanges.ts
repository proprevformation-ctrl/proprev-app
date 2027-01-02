"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import type { Etat } from "@/components/FormEtat";
import { reveiller, type Message, type Piece } from "@/lib/assistant/conversation";
import { moi } from "@/lib/auth";
import { champ } from "@/lib/format";
import { journaliser } from "@/lib/journal";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServeur } from "@/lib/supabase/server";

async function direction() {
  const m = await moi();
  if (m.role !== "direction") throw new Error("Réservé à la direction.");
  return m;
}

const Envoi = z.object({
  conversation: z.guid().nullable(), question: z.string().trim().max(8000),
  pieces: z.array(z.object({ chemin: z.string().max(200), nom: z.string().max(120), type: z.string().max(100) })).max(6),
});

/** Enregistre un message et réveille Claude. Renvoie la conversation, créée au premier message. */
export async function envoyer(entree: z.infer<typeof Envoi>): Promise<{ erreur: string } | { conversation: string }> {
  const m = await direction();
  const lu = Envoi.safeParse(entree);
  if (!lu.success) return { erreur: "Message trop long, ou plus de 6 fichiers." };
  const { question, pieces } = lu.data;
  if (!question && !pieces.length) return { erreur: "Écrivez un message ou ajoutez un fichier." };
  if (pieces.some((p) => !p.chemin.startsWith(`conversation/${m.id}/`))) return { erreur: "Fichier inconnu." };
  const sb = await supabaseServeur();
  let id = lu.data.conversation;
  if (!id) {
    const { data, error } = await sb.from("conversations").insert({ auteur: m.id, titre: (question || pieces[0].nom).replace(/\s+/g, " ").slice(0, 80) }).select("id").single();
    if (error) return { erreur: "Le message n'est pas parti. Réessayez." };
    id = data.id as string;
  }
  const { data: msg, error } = await sb.from("conversation_messages").insert({ conversation_id: id, question, pieces }).select("id").single();
  if (error) return { erreur: "Le message n'est pas parti. Réessayez." };
  await sb.from("conversations").update({ updated_at: new Date().toISOString() }).eq("id", id);
  after(() => reveiller(msg.id));
  return { conversation: id };
}

/** Messages d'une conversation, relus par la page tant qu'une réponse est attendue. */
export async function lireMessages(id: string): Promise<Message[]> {
  await direction();
  const { data, error } = await (await supabaseServeur()).from("conversation_messages")
    .select("id, conversation_id, question, pieces, statut, reponse, sources, created_at, repondu_le").eq("conversation_id", id).order("created_at").limit(500);
  if (error) throw new Error(error.message);
  return data as Message[];
}

/** Efface une conversation et ses fichiers. */
export async function supprimerConversation(id: string) {
  const m = await direction();
  const sb = await supabaseServeur();
  const { data } = await sb.from("conversation_messages").select("pieces").eq("conversation_id", id);
  const { data: fait } = await sb.from("conversations").delete().eq("id", id).select("id");
  const chemins = (data ?? []).flatMap((x) => (x.pieces as Piece[]).map((p) => p.chemin)).filter((c) => c.startsWith(`conversation/${m.id}/`));
  // personne n'a le droit d'effacer un fichier du stockage : le serveur le fait, pour les seuls fichiers de cette personne
  if (fait?.length && chemins.length) await supabaseAdmin().storage.from("documents").remove(chemins);
  revalidatePath("/assistant");
  redirect("/assistant");
}

/** Enregistre l'adresse et le jeton qui réveillent Claude. Ils ne sont plus jamais affichés. */
export async function relierClaude(_e: Etat, f: FormData): Promise<Etat> {
  const m = await direction();
  const adresse = champ(f, "adresse"), jeton = champ(f, "jeton");
  if (!adresse || !/^https:\/\/api\.anthropic\.com\/v1\/claude_code\/routines\/trig_[A-Za-z0-9]+\/fire$/.test(adresse)) return { erreur: "L'adresse doit commencer par https://api.anthropic.com/ et finir par /fire." };
  if (!jeton || !/^sk-ant-[\w-]{20,400}$/.test(jeton)) return { erreur: "Le jeton doit commencer par sk-ant-." };
  const sb = await supabaseServeur();
  const { error } = await sb.rpc("relier_reveil", { nouvelle_adresse: adresse, nouveau_jeton: jeton });
  if (error) return { erreur: "Enregistrement impossible. Réessayez." };
  await journaliser(sb, m.id, "assistant_reveil", null, "relié");
  revalidatePath("/assistant");
  return { message: "C'est relié. Envoyez un premier message." };
}
