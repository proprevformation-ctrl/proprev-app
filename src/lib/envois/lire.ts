import "server-only";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { mailPieces, piecesADemander, type Apprenant, type Mail } from "../agents/regles";
import { supabaseServeur } from "../supabase/server";
import type { Lot } from "./preparer";

export type Envoi = { id: string; agent: string; cle: string; titre: string; pourquoi: string; priorite: number; redige_par: string; created_by: string | null; created_at: string; dossier_id: string | null; entreprise_id: string | null } & ({ type: "mail"; contenu: Mail } | { type: "envoi"; contenu: Lot });
const MAX = 300, JOURS_ENTRE_RELANCES = 6;
const sujet = (e: { cle: string }, sorte: "pieces" | "signature") => (e.cle.startsWith(`administratif:${sorte}:`) ? e.cle.split(":")[2] : null);

/**
 * Mails qui attendent un clic. Les propositions sont préparées le matin : ce qui a été réglé depuis disparaît,
 * et une relance de pièces reprend toujours la liste du moment.
 */
export async function lireEnvois(sb: SupabaseClient): Promise<Envoi[]> {
  const { data, error } = await sb.from("propositions_ia").select("id, agent, cle, type, titre, pourquoi, contenu, priorite, redige_par, created_by, created_at, dossier_id, entreprise_id").in("type", ["mail", "envoi"]).eq("statut", "a_valider").order("priorite").order("created_at").order("id").limit(MAX);
  if (error) throw new Error(error.message);
  const l = data as unknown as Envoi[], ids = (s: "pieces" | "signature") => l.flatMap((e) => sujet(e, s) ?? []), P = ids("pieces"), S = ids("signature");
  const [a, s, r] = await Promise.all([
    P.length ? sb.from("apprenants").select("id, nom, prenom, email, etat_dossier, pieces_manquantes").in("id", P) : null,
    S.length ? sb.from("signatures").select("id").in("id", S).eq("statut", "en_attente") : null,
    P.length ? sb.from("propositions_ia").select("cle").like("cle", "administratif:pieces:%").eq("statut", "validee").gte("traite_le", new Date(Date.now() - JOURS_ENTRE_RELANCES * 864e5).toISOString()).limit(1000) : null,
  ]);
  for (const x of [a, s, r]) if (x?.error) throw new Error(x.error.message);
  const fiches = new Map(((a?.data ?? []) as Apprenant[]).map((x) => [x.id, x])), ouvertes = new Set((s?.data ?? []).map((x) => x.id)), relances = new Set((r?.data ?? []).map((x) => sujet(x, "pieces")));
  return l.flatMap((e): Envoi[] => {
    const p = sujet(e, "pieces"), signature = sujet(e, "signature");
    if (signature) return ouvertes.has(signature) ? [e] : [];
    if (!p || e.type !== "mail") return [e];
    const f = fiches.get(p);
    if (!f?.email || !["Rien reçu", "À compléter"].includes(f.etat_dossier) || relances.has(p)) return [];
    const { pieces, note } = piecesADemander(f.pieces_manquantes);
    if (!pieces.length) return []; // rien de précis à demander : pas de mail vague
    return [{ ...e, contenu: mailPieces(f), pourquoi: note ? `${e.pourquoi} Sur sa fiche, à lire avant d'envoyer : « ${f.pieces_manquantes!.trim()} »` : e.pourquoi }];
  });
}

/** Ceux de la personne connectée (les règles de la base filtrent). Lu une seule fois par page : menu, accueil et écran disent le même nombre. */
export const mesEnvois = cache(async (): Promise<Envoi[]> => {
  try { return await lireEnvois(await supabaseServeur()); } catch (e) { console.error("Mails à envoyer :", (e as Error).message); return []; }
});
