"use server";
import { revalidatePath } from "next/cache";
import type { Etat } from "@/components/FormEtat";
import { aujourdhuiParis } from "@/lib/dates";
import { champ } from "@/lib/format";
import { lire, REPONSE_ABSENCE } from "@/lib/registres/lecture";
import { prevenirReponse, type Fiche } from "@/lib/registres/moteur";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { lireSuivi } from "./lire";

const MAX = 10;
async function mention(f: Fiche, reponses: Record<string, string>, par: string) {
  const l = f.etapes_registre.filter((e) => e.etape === "mention");
  if (l.length >= MAX) return "Vous avez déjà envoyé plusieurs réponses. Appelez-nous.";
  const { error } = await supabaseAdmin().from("etapes_registre").insert({ fiche_id: f.id, etape: "mention", rang: Math.max(0, ...l.map((e) => e.rang)) + 1, reponses, fait_le: new Date().toISOString(), fait_par: `${par} (lien personnel)` });
  if (error) { console.error("Réponse non enregistrée :", error.message); return "Un problème est survenu. Réessayez dans quelques minutes."; }
  return null;
}
export async function repondreAbsence(jeton: string, _: Etat, fd: FormData): Promise<Etat> {
  const x = await lireSuivi(jeton);
  if (!x?.ouvert || x.f.registre !== "absence") return { erreur: "Ce lien n'est plus ouvert. Contactez Proprev Formation." };
  const { r, e } = lire(REPONSE_ABSENCE, fd, aujourdhuiParis());
  if (e.length) return { erreur: e.join("\n") };
  const echec = await mention(x.f, r, x.f.nom ?? "Apprenant");
  if (echec) return { erreur: echec };
  revalidatePath(`/suivi/${jeton}`);
  return { message: "Merci, votre réponse est bien reçue." };
}
export async function repondreReclamation(jeton: string, accord: boolean, _: Etat, fd: FormData): Promise<Etat> {
  const x = await lireSuivi(jeton);
  if (!x?.ouvert || x.f.registre !== "reclamation" || !x.f.etapes_registre.some((e) => e.etape === "repondre" && e.fait_le)) return { erreur: "Ce lien n'est plus ouvert. Contactez Proprev Formation." };
  const texte = champ(fd, "texte")?.slice(0, 5000);
  if (!accord && !texte) return { erreur: "Dites-nous ce qui ne va pas." };
  const echec = await mention(x.f, { motif: accord ? "La solution me convient" : "La solution ne me convient pas", ...(texte ? { texte } : {}) }, x.f.nom ?? "Demandeur");
  if (echec) return { erreur: echec };
  const { error } = await supabaseAdmin().from("fiches_registre").update({ accord: accord ? "accord" : "desaccord", accord_le: new Date().toISOString() }).eq("id", x.f.id);
  if (error) return { erreur: "Un problème est survenu. Réessayez dans quelques minutes." };
  await prevenirReponse(supabaseAdmin(), x.f, accord);
  revalidatePath(`/suivi/${jeton}`);
  return { message: accord ? "Merci, c'est noté." : "C'est noté. Nous reprenons votre demande et nous revenons vers vous." };
}
