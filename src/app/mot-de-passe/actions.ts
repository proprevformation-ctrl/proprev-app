"use server";
import { redirect } from "next/navigation";
import { supabaseServeur } from "@/lib/supabase/server";

export async function definirMotDePasse(_e: { erreur?: string } | undefined, f: FormData) {
  const mdp = String(f.get("motdepasse") || "");
  const confirmation = String(f.get("confirmation") || "");
  if (mdp.length < 10) return { erreur: "10 caractères minimum." };
  if (mdp !== confirmation) return { erreur: "Les deux mots de passe ne sont pas identiques." };
  const supabase = await supabaseServeur();
  const { error } = await supabase.auth.updateUser({ password: mdp });
  if (error) return { erreur: "Le lien a expiré : redemandez-en un depuis la page de connexion." };
  redirect("/");
}
