"use server";
import { revalidatePath } from "next/cache";
import { moi } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServeur } from "@/lib/supabase/server";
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
  if (!email || !nom) return { erreur: "Nom et e-mail sont obligatoires." };
  const admin = supabaseAdmin();
  // invitation : la personne reçoit un e-mail et choisit elle-même son mot de passe
  const { data, error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: `${process.env.APP_URL ?? ""}/auth/confirmer` });
  if (error) return { erreur: error.message };
  const { error: e2 } = await admin.from("profils").insert({ id: data.user.id, nom, email, role });
  if (e2) return { erreur: e2.message };
  revalidatePath("/equipe");
  return { message: `Invitation envoyée à ${nom}. Le lien est valable 24 h.` };
}

export async function modifierProfil(id: string, f: FormData) {
  await verifierDirection();
  const admin = supabaseAdmin();
  await admin.from("profils").update({ role: champ(f, "role"), actif: f.get("actif") === "on" }).eq("id", id);
  if (f.get("lien") === "on") {
    const { data } = await admin.from("profils").select("email").eq("id", id).single();
    if (data?.email) await (await supabaseServeur()).auth.resetPasswordForEmail(data.email, { redirectTo: `${process.env.APP_URL ?? ""}/auth/confirmer` });
  }
  revalidatePath("/equipe");
}
