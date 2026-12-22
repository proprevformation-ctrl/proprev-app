"use server";
import { z } from "zod";
import { PROFILS, sujetsDuProfil, type Profil } from "@/data/communication";
import { supabaseAdmin } from "@/lib/supabase/admin";

const Demande = z.object({
  nom: z.string().trim().min(2).max(120),
  email: z.email().max(200),
  telephone: z.string().trim().max(30),
  ville: z.string().trim().max(120),
  societe: z.string().trim().max(160),
  experience: z.string().trim().max(1500),
  message: z.string().trim().max(1500),
});
type Etat = { message?: string; erreur?: string } | undefined;
const MERCI = { message: "Merci, votre demande est bien reçue. Nous vous recontactons rapidement." };

export async function envoyerDemande(profil: Profil, source: string | null, _e: Etat, f: FormData): Promise<Etat> {
  if (!Object.hasOwn(PROFILS, profil)) return { erreur: "Formulaire inconnu." };
  if (f.get("site_web")) return MERCI; // champ invisible : seul un robot le remplit
  const t = (k: string) => String(f.get(k) ?? "");
  const lu = Demande.safeParse({ nom: t("nom"), email: t("email").trim().toLowerCase(), telephone: t("telephone"), ville: t("ville"), societe: t("societe"), experience: t("experience"), message: t("message") });
  if (!lu.success) return { erreur: "Vérifiez votre nom et votre adresse e-mail." };
  if (profil === "entreprise" && !lu.data.societe) return { erreur: "Indiquez le nom de votre entreprise." };
  if (f.get("accord") !== "on") return { erreur: "Cochez la case d'accord pour que nous puissions vous recontacter." };

  const sb = supabaseAdmin();
  const type = PROFILS[profil].type;
  const depuis = (ms: number) => new Date(Date.now() - ms).toISOString();
  const [{ count: memes }, { count: rafale }] = await Promise.all([
    sb.from("candidatures").select("id", { count: "exact", head: true }).eq("type", type).eq("email", lu.data.email).gte("created_at", depuis(864e5)),
    sb.from("candidatures").select("id", { count: "exact", head: true }).gte("created_at", depuis(36e5)),
  ]);
  if (memes) return MERCI; // même demande déjà reçue aujourd'hui
  if ((rafale ?? 0) >= 100) return { erreur: "Trop de demandes en ce moment. Réessayez dans une heure." };

  const codes = sujetsDuProfil(profil).map((s) => s.code);
  const { error } = await sb.from("candidatures").insert({
    type, nom: lu.data.nom, email: lu.data.email,
    telephone: lu.data.telephone || null, ville: lu.data.ville || null, societe: lu.data.societe || null,
    experience: lu.data.experience || null, message: lu.data.message || null,
    sujets: f.getAll("sujets").map(String).filter((c) => codes.includes(c)),
    source: source === "linkedin" || source === "facebook" ? source : null,
  });
  if (error) { console.error("Demande non enregistrée :", error.message); return { erreur: "Un problème est survenu. Réessayez dans quelques minutes." }; }
  return MERCI;
}
