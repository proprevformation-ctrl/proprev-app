import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "./supabase/admin";
import { supabaseServeur } from "./supabase/server";
import type { Seance } from "./emargement";
import type { Moi } from "./auth";

export type Acces = { type: "apprenant" | "formateur"; id: string; nom: string; prenom: string | null };

export function lienEspace(jeton: string) {
  return `${(process.env.APP_URL ?? "").replace(/\/$/, "")}/espace/${jeton}`;
}

/** Lien personnel en cours de validité, créé s'il n'existe pas. */
export async function garantirAcces(sb: SupabaseClient, type: Acces["type"], id: string): Promise<{ id: string; jeton: string }> {
  const col = `${type}_id`;
  const lire = () => sb.from("acces").select("id, jeton, expire_le").eq(col, id).is("revoque_le", null).maybeSingle();
  const { data: a } = await lire();
  if (a && new Date(a.expire_le) > new Date()) return a;
  if (a) await sb.from("acces").update({ revoque_le: new Date().toISOString() }).eq("id", a.id);
  const { data, error } = await sb.from("acces").insert(type === "apprenant" ? { apprenant_id: id } : { formateur_id: id }).select("id, jeton").single();
  if (data) return data;
  const { data: autre } = await lire(); // créé au même instant par un autre appel
  if (autre) return autre;
  throw new Error(error?.message ?? "Lien personnel impossible à créer.");
}

/** Personne à qui appartient un lien personnel, ou null si le lien est faux, expiré ou remplacé. */
export async function lireAcces(jeton: string): Promise<Acces | null> {
  if (!/^[0-9a-f]{48}$/.test(jeton)) return null;
  const { data } = await supabaseAdmin().from("acces").select("apprenants(id, nom, prenom), formateurs(id, nom)")
    .eq("jeton", jeton).is("revoque_le", null).gt("expire_le", new Date().toISOString()).maybeSingle();
  const a = data?.apprenants as unknown as { id: string; nom: string; prenom: string | null } | null;
  const f = data?.formateurs as unknown as { id: string; nom: string } | null;
  if (a) return { type: "apprenant", id: a.id, nom: a.nom, prenom: a.prenom };
  if (f) return { type: "formateur", id: f.id, nom: f.nom, prenom: null };
  return null;
}

/** Membre de l'équipe connecté, sans redirection (pour les routes appelées par la page). */
async function equipe(): Promise<Moi | null> {
  const sb = await supabaseServeur();
  const { data } = await sb.auth.getClaims();
  if (!data?.claims?.sub) return null;
  const { data: p } = await sb.from("profils").select("id, nom, email, role, actif").eq("id", data.claims.sub).maybeSingle();
  return p?.actif ? (p as Moi) : null;
}

export type SeanceDetail = Seance & { sessions: { id: string; intitule: string; lieu: string | null; distanciel: boolean; formateur_id: string | null } };

export async function lireSeance(id: string): Promise<SeanceDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await supabaseAdmin().from("seances").select("*, sessions(id, intitule, lieu, distanciel, formateur_id)").eq("id", id).maybeSingle();
  return data as SeanceDetail | null;
}

/** Qui peut tenir une séance : son formateur (par son lien), ou la direction, la gestion et les formateurs connectés. */
export async function gererSeance(id: string, jeton: string | null) {
  const seance = await lireSeance(id);
  if (!seance) return null;
  if (jeton) {
    const a = await lireAcces(jeton);
    if (a?.type !== "formateur" || a.id !== (seance.formateur_id ?? seance.sessions.formateur_id)) return null;
    return { seance, acteur: a.nom, profilId: null, role: "lien_formateur" as const };
  }
  const m = await equipe();
  if (!m || m.role === "commercial") return null;
  return { seance, acteur: m.nom, profilId: m.id, role: m.role };
}
