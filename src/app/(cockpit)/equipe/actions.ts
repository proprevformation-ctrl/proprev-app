"use server";
import { revalidatePath } from "next/cache";
import { moi } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { champ } from "@/lib/format";

async function verifierDirection() {
  const m = await moi();
  if (m.role !== "direction") throw new Error("Réservé à la direction.");
  return m;
}

export async function creerCompte(_e: { message?: string; erreur?: string } | undefined, f: FormData) {
  await verifierDirection();
  const email = champ(f, "email")?.toLowerCase();
  const nom = champ(f, "nom");
  const role = champ(f, "role") ?? "gestion";
  const motdepasse = champ(f, "motdepasse");
  if (!email || !nom || !motdepasse || motdepasse.length < 10) return { erreur: "Nom, e-mail et mot de passe de 10 caractères minimum sont obligatoires." };
  const admin = supabaseAdmin();
  const { data, error } = await admin.auth.admin.createUser({ email, password: motdepasse, email_confirm: true });
  if (error) return { erreur: error.message };
  const { error: e2 } = await admin.from("profils").insert({ id: data.user.id, nom, email, role });
  if (e2) return { erreur: e2.message };
  revalidatePath("/equipe");
  return { message: `Compte créé pour ${nom}. Transmettez-lui son mot de passe de vive voix.` };
}

export async function modifierProfil(id: string, f: FormData) {
  await verifierDirection();
  const admin = supabaseAdmin();
  await admin.from("profils").update({ role: champ(f, "role"), actif: f.get("actif") === "on" }).eq("id", id);
  const mdp = champ(f, "motdepasse");
  if (mdp && mdp.length >= 10) await admin.auth.admin.updateUserById(id, { password: mdp });
  revalidatePath("/equipe");
}
