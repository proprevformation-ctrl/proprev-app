"use server";
import { redirect } from "next/navigation";
import { supabaseServeur } from "@/lib/supabase/server";

export async function connexion(_etat: { erreur?: string } | undefined, f: FormData) {
  const supabase = await supabaseServeur();
  const { error } = await supabase.auth.signInWithPassword({
    email: String(f.get("email") || "").trim(),
    password: String(f.get("motdepasse") || ""),
  });
  if (error) return { erreur: "E-mail ou mot de passe incorrect." };
  redirect("/");
}

export async function deconnexion() {
  const supabase = await supabaseServeur();
  await supabase.auth.signOut();
  redirect("/connexion");
}

/** Envoie un lien pour choisir un mot de passe. Même réponse que le compte existe ou non. */
export async function demanderLien(_e: { message?: string } | undefined, f: FormData) {
  const email = String(f.get("email") || "").trim().toLowerCase();
  if (email) {
    const supabase = await supabaseServeur();
    await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${process.env.APP_URL ?? ""}/auth/confirmer` });
  }
  return { message: "Si ce compte existe, un lien vient de partir. Regardez aussi vos indésirables." };
}
