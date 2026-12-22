import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { RESEAUX, agentPar, sujetPar, type Reseau } from "@/data/communication";
import { faitsUtilisables, lienFormulaire } from "./agents";
import { bloque, controlerPost } from "./controles";
import { lireReglage } from "./passage";

/** Une semaine de posts tient en un passage : quatre agents, deux réseaux, et quelques demandes à l'unité. */
const MAX_POSTS = 12;

/** Brouillons écrits par un modèle et que personne n'a encore touchés (une correction change updated_at). */
export async function postsAFaire(sb: SupabaseClient) {
  if (!(await lireReglage(sb, "agents_actifs", true))) return [];
  const [ouverts, passes] = await Promise.all([
    sb.from("publications").select("id, cible, sujet, angle, reseau, texte, created_at, updated_at").eq("statut", "brouillon").eq("redige_par", "modele")
      .gt("prevue_le", new Date().toISOString()).order("prevue_le").limit(100),
    sb.from("publications").select("cible, reseau, texte").eq("redige_par", "ia").neq("statut", "refuse").order("prevue_le", { ascending: false }).limit(60),
  ]);
  for (const r of [ouverts, passes]) if (r.error) throw new Error(r.error.message);

  return ouverts.data!.filter((p) => p.created_at === p.updated_at).flatMap((p) => {
    const a = agentPar(p.cible), s = sujetPar(p.sujet);
    if (!a || !s) return [];
    return [{
      id: p.id as string, reseau: RESEAUX[p.reseau as Reseau], objectif: a.mission, sujet: s.nom, angle: p.angle as string | null,
      faits: faitsUtilisables(a, s), lien: lienFormulaire(a, p.reseau as Reseau), modele: p.texte as string,
      deja_publies: passes.data!.filter((x) => x.cible === p.cible && x.reseau === p.reseau).slice(0, 4).map((x) => x.texte as string),
    }];
  }).slice(0, MAX_POSTS);
}

export const PostRendu = z.object({ id: z.guid(), texte: z.string().trim().min(80).max(3000) });

/** Remplace le modèle par le texte de Claude. Le post reste un brouillon : seule une personne le valide. */
export async function deposerPosts(sb: SupabaseClient, posts: z.infer<typeof PostRendu>[]) {
  const refus: string[] = [];
  let acceptes = 0;
  for (const r of posts) {
    const { data: p } = await sb.from("publications").select("cible, reseau, statut, redige_par, created_at, updated_at").eq("id", r.id).maybeSingle();
    const a = p && agentPar(p.cible);
    if (!p || !a) { refus.push(`${r.id} : post inconnu`); continue; }
    if (p.statut !== "brouillon" || p.redige_par !== "modele" || p.created_at !== p.updated_at) { refus.push(`${r.id} : déjà traité`); continue; }

    const reseau = p.reseau as Reseau, lien = lienFormulaire(a, reseau), texte = r.texte.replace(/\r\n/g, "\n");
    const alertes = controlerPost(texte, reseau);
    if (bloque(alertes)) { refus.push(`${r.id} : ${alertes.filter((x) => x.niveau === "bloquant").map((x) => x.detail).join(" ")}`); continue; }
    // un seul lien possible, celui du formulaire
    const liens = texte.match(/(https?:\/\/|www\.)\S+/gi) ?? [];
    if (!liens.length || liens.some((l) => l !== lien)) { refus.push(`${r.id} : le texte doit contenir le lien fourni, recopié tel quel et suivi d'un espace ou d'un retour à la ligne, et aucun autre`); continue; }

    // la date de modification protège un post qu'une personne vient de corriger
    const { data, error } = await sb.from("publications").update({ texte, redige_par: "ia" })
      .eq("id", r.id).eq("statut", "brouillon").eq("updated_at", p.updated_at).select("id");
    if (error || !data.length) refus.push(`${r.id} : ${error?.message ?? "déjà traité"}`);
    else acceptes++;
  }
  return { acceptes, refus };
}
