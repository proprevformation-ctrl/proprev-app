import "server-only";
import { redirect } from "next/navigation";
import { supabaseServeur } from "./supabase/server";

export type Role = "direction" | "gestion" | "commercial" | "formateur";
export type Moi = { id: string; nom: string; email: string; role: Role };

/** Utilisateur connecté et son profil ; renvoie vers /connexion sinon. */
export async function moi(): Promise<Moi> {
  const supabase = await supabaseServeur();
  const { data } = await supabase.auth.getClaims();
  const id = data?.claims?.sub;
  if (!id) redirect("/connexion");
  const { data: profil } = await supabase.from("profils").select("id, nom, email, role, actif").eq("id", id).maybeSingle();
  if (!profil || !profil.actif) redirect("/connexion?erreur=profil");
  return profil as Moi;
}

export function peutEcrire(role: Role, domaine: "crm" | "tout") {
  if (role === "direction" || role === "gestion") return true;
  return domaine === "crm" && role === "commercial";
}
