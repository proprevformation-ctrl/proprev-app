import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { aConfirmer, estPresent } from "../emargement";
import { supabaseAdmin } from "../supabase/admin";
import type { SeanceFeuille } from "./fin";
import { dureeMinutes } from "./regles";

type Emargement = { apprenant_id: string | null; formateur_id: string | null; fichier: string | null; annule_le: string | null; confirme_le: string | null };
export type SeancePdc = { id: string; date: string; debut: string; fin: string; cloturee_le: string | null; formateurs: { nom: string } | null; emargements: Emargement[] };
export type SessionPdc = { id: string; formateurs: { nom: string } | null; session_apprenants: { apprenant_id: string }[]; seances: SeancePdc[] };

/** Session d'émargement du dossier, avec ses demi-journées et les signatures valables. */
export async function lireSession(sb: SupabaseClient, id: string | null): Promise<SessionPdc | null> {
  if (!id) return null;
  const { data, error } = await sb.from("sessions").select("id, formateurs(nom), session_apprenants(apprenant_id), seances(id, date, debut, fin, cloturee_le, formateurs(nom), emargements(apprenant_id, formateur_id, fichier, annule_le, confirme_le))").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  const s = data as unknown as SessionPdc | null;
  s?.seances.sort((a, b) => (a.date + a.debut).localeCompare(b.date + b.debut)).forEach((x) => { x.emargements = x.emargements.filter((e) => !e.annule_le); });
  return s;
}

/** Heures signées par un salarié et confirmées par le formateur. Null si personne n'a signé dans le Cockpit : la preuve est alors sur papier. */
export function heuresEmargees(s: SessionPdc | null, apprenantId: string) {
  if (!s?.seances.some((x) => x.emargements.some((e) => e.apprenant_id))) return null;
  return s.seances.filter((x) => x.emargements.some((e) => e.apprenant_id === apprenantId && estPresent(e))).reduce((t, x) => t + dureeMinutes(x), 0) / 60;
}

/** Demi-journées de la feuille, avec les images des signatures déjà faites. */
export async function seancesFeuille(s: SessionPdc): Promise<SeanceFeuille[]> {
  return Promise.all(s.seances.map(async (x) => ({
    date: x.date, debut: x.debut.slice(0, 5), fin: x.fin.slice(0, 5), close: !!x.cloturee_le, formateur: (x.formateurs ?? s.formateurs)?.nom,
    nonConfirmes: new Set(x.emargements.filter(aConfirmer).map((e) => `a:${e.apprenant_id}`)),
    signatures: new Map(await Promise.all(x.emargements.map(async (e): Promise<[string, Uint8Array | "papier"]> => {
      const cle = e.apprenant_id ? `a:${e.apprenant_id}` : "formateur";
      if (!e.fichier) return [cle, "papier"];
      const { data } = await supabaseAdmin().storage.from("documents").download(e.fichier);
      if (!data) throw new Error("Une signature n'a pas pu être lue. Réessayez.");
      return [cle, new Uint8Array(await data.arrayBuffer())];
    }))),
  })));
}
