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
