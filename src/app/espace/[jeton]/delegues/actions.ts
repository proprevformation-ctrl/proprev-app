"use server";
import { revalidatePath } from "next/cache";
import type { Etat } from "@/components/FormEtat";
import { LES_POSTES, type Poste } from "@/data/delegues";
import { lireAcces } from "@/lib/acces";
import { lireElection } from "@/lib/deleguesServeur";
import { nomComplet } from "@/lib/emargement";
import { sessionsDe } from "@/lib/espace";
import { champ } from "@/lib/format";
import { envoyerMail } from "@/lib/mail";
import { supabaseAdmin } from "@/lib/supabase/admin";

const UUID = /^[0-9a-f-]{36}$/i;
/** L'élève à qui appartient le lien, et une élection de sa session. */
async function qui(jeton: string, election: string) {
  const a = await lireAcces(jeton);
  if (a?.type !== "apprenant" || !UUID.test(election)) return null;
  const admin = supabaseAdmin(), e = await lireElection(admin, election).catch(() => null);
  return e && (await sessionsDe(a)).includes(e.session_id) ? { a, e, admin } : null;
}

export async function sePresenter(jeton: string, election: string, _: Etat, f: FormData): Promise<Etat> {
  const x = await qui(jeton, election), poste = champ(f, "poste") as Poste | null;
  if (!x) return { erreur: "Ce lien n'est plus valable." };
  if (x.e.statut !== "candidatures" || new Date(x.e.candidatures_fin).getTime() <= Date.now()) return { erreur: "Les candidatures sont closes." };
  if (!poste || !LES_POSTES.includes(poste)) return { erreur: "Choisissez un poste." };
  const { error } = await x.admin.from("candidats_delegues").upsert({ election_id: election, apprenant_id: x.a.id, poste, message: champ(f, "message")?.slice(0, 400) ?? null, depose_le: new Date().toISOString(), retire_le: null });
  revalidatePath(`/espace/${jeton}/delegues`);
  return error ? { erreur: "Enregistrement impossible. Réessayez." } : { message: "Votre candidature est enregistrée. Merci !" };
}
export async function seRetirer(jeton: string, election: string): Promise<Etat> {
  const x = await qui(jeton, election);
  if (!x || x.e.statut !== "candidatures" || new Date(x.e.candidatures_fin).getTime() <= Date.now()) return { erreur: "Les candidatures sont closes. Parlez-en à votre formateur." };
  await x.admin.from("candidats_delegues").update({ retire_le: new Date().toISOString() }).eq("election_id", election).eq("apprenant_id", x.a.id);
  revalidatePath(`/espace/${jeton}/delegues`);
  return { message: "Votre candidature est retirée." };
}

const REFUS: Record<string, string> = { illisible: "Votre bulletin n'a pas pu être lu. Rechargez la page.", ferme: "Le vote est fermé.", deja: "Vous avez déjà voté.", pas_electeur: "Vous n'êtes pas sur la liste des électeurs. Prévenez votre formateur." };
/** Le bulletin arrive déjà chiffré : le serveur ne sait pas ce qu'il contient. */
export async function voter(jeton: string, election: string, tour: string, bulletin: string): Promise<{ ok: boolean; erreur?: string }> {
  const x = await qui(jeton, election);
  if (!x || !UUID.test(tour) || !x.e.tours_delegues.some((t) => t.id === tour)) return { ok: false, erreur: "Ce lien n'est plus valable." };
  if (typeof bulletin !== "string" || !/^[A-Za-z0-9+/]{342}==$/.test(bulletin)) return { ok: false, erreur: REFUS.illisible };
  const { data, error } = await x.admin.rpc("voter_delegue", { p_tour: tour, p_apprenant: x.a.id, p_bulletin: bulletin });
  if (error) return { ok: false, erreur: "Votre vote n'est pas enregistré. Réessayez." };
  if (data !== "ok") return { ok: false, erreur: REFUS[data as string] ?? "Votre vote n'est pas enregistré." };
  // si quelqu'un d'autre s'est servi du lien, la personne le voit tout de suite
  const { data: p } = await x.admin.from("apprenants").select("email").eq("id", x.a.id).single();
  if (p?.email) await envoyerMail({ a: p.email, sujet: "Votre vote est enregistré", texte: `Bonjour ${nomComplet(x.a)},\n\nVotre vote pour l'élection des délégués de votre classe est bien enregistré. Votre choix reste secret : il n'est pas dans ce mail et nous ne pouvons pas le voir.\n\nSi ce n'est pas vous qui avez voté, prévenez tout de suite votre formateur.\n\nBien cordialement,\nL'équipe Proprev Formation` }).catch((err: Error) => console.error("Accusé de vote :", err.message));
  revalidatePath(`/espace/${jeton}/delegues`);
  return { ok: true };
}
