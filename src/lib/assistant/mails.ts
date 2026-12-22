import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { journaliser } from "@/lib/journal";
import { envoyerMail } from "@/lib/mail";

const lien = () => `${(process.env.APP_URL ?? "").replace(/\/$/, "")}/assistant`;

/** Un échec d'envoi n'efface rien : la question reste affichée dans le Cockpit. */
async function envoyer(sb: SupabaseClient, id: string, a: string, sujet: string, texte: string) {
  try {
    await envoyerMail({ a, sujet, texte: `Bonjour,\n\n${texte}\n\n${lien()}\n` });
  } catch (e) {
    console.error("Assistant, mail :", (e as Error).message);
    await journaliser(sb, null, "assistant_questions", id, "mail_echec", { erreur: String((e as Error).message).slice(0, 300) });
  }
}

type Q = { id: string; auteur: string; question: string };

/** Prévient la direction, sauf si c'est elle qui pose la question. */
export async function prevenirDirection(sb: SupabaseClient, q: Q, motif: string | null) {
  const { data } = await sb.from("profils").select("id, nom, email, role, actif");
  const direction = (data ?? []).filter((p) => p.role === "direction" && p.actif && p.id !== q.auteur).map((p) => p.email);
  if (!direction.length) return;
  const nom = data?.find((p) => p.id === q.auteur)?.nom ?? "Un membre de l'équipe";
  await envoyer(sb, q.id, direction.join(","), `Cockpit : question de ${nom} à valider`,
    `${nom} a posé une question qui demande votre avis.\n\nQuestion : ${q.question}${motif ? `\nPourquoi : ${motif}` : ""}\n\nRépondre dans le Cockpit :`);
}

export async function prevenirAuteur(sb: SupabaseClient, q: Q, reponse: string, de: "direction" | "assistant") {
  const { data: p } = await sb.from("profils").select("email").eq("id", q.auteur).eq("actif", true).maybeSingle();
  if (!p?.email) return;
  await envoyer(sb, q.id, p.email, de === "direction" ? "Cockpit : la direction a répondu à votre question" : "Cockpit : l'assistant a répondu à votre question",
    `Votre question : ${q.question}\n\n${de === "direction" ? "Réponse de la direction" : "Réponse"} : ${reponse}\n\nVoir dans le Cockpit :`);
}
