import "server-only";
import { notFound } from "next/navigation";
import { lireAcces, type Acces } from "./acces";
import { supabaseAdmin } from "./supabase/admin";
import type { Question } from "./cours";

export type Lecon = { id: string; cours_id: string; ordre: number; titre: string; type: string; contenu: string | null; url: string | null; fichier: string | null; duree_minutes: number; questions: Question[] | null; seuil: number };

export async function sessionsDe(a: Acces): Promise<string[]> {
  const admin = supabaseAdmin();
  if (a.type === "apprenant") {
    const { data } = await admin.from("session_apprenants").select("session_id").eq("apprenant_id", a.id);
    return (data ?? []).map((x) => x.session_id);
  }
  const [{ data: s }, { data: se }] = await Promise.all([
    admin.from("sessions").select("id").eq("formateur_id", a.id),
    admin.from("seances").select("session_id").eq("formateur_id", a.id),
  ]);
  return [...new Set([...(s ?? []).map((x) => x.id), ...(se ?? []).map((x) => x.session_id)])];
}

/** Leçon ouverte à cette personne : le cours est publié et rattaché à une de ses sessions. Sinon, page introuvable. */
export async function leconAutorisee(jeton: string, id: string) {
  const a = await lireAcces(jeton);
  if (!a || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const admin = supabaseAdmin();
  const { data: l } = await admin.from("lecons").select("*, cours(titre, publie)").eq("id", id).maybeSingle();
  if (!l || !(l.cours as { publie: boolean }).publie) notFound();
  const { data: lien } = await admin.from("session_cours").select("session_id").eq("cours_id", l.cours_id).in("session_id", await sessionsDe(a)).limit(1);
  if (!lien?.length) notFound();
  return { acces: a, lecon: l as Lecon & { cours: { titre: string } } };
}
