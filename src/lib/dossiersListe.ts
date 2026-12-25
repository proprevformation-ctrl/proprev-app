import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Dossier, Filtres } from "./classement";
import { aujourdhuiParis } from "./dates";
import { STATUTS_DOSSIER, TYPES_DOSSIER } from "./format";

/** Tous les dossiers que la personne connectée peut lire, avec de quoi les classer. */
export async function lireDossiers(sb: SupabaseClient): Promise<Dossier[]> {
  const lignes: Dossier[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await sb.from("dossiers")
      .select("id, reference, type, financeur, numero_financeur, statut, date_debut, date_fin, montant_demande, montant_accorde, session_id, formation_id, entreprises(nom, opco), formations(intitule), sessions(intitule, date_debut, date_fin), dossier_apprenants(apprenants(nom, prenom))")
      .order("id").range(de, de + 999);
    if (error) throw new Error(`Lecture des dossiers : ${error.message}`);
    lignes.push(...(data as unknown as Dossier[]));
    if (data.length < 1000) return lignes;
  }
}

type Params = Record<string, string | string[] | undefined>;
export type Vue = "liste" | "mois" | "annee";

/** Filtres, vue et mois lus dans l'adresse ; une valeur inconnue est ignorée. */
export function lireParametres(p: Params): { f: Filtres; vue: Vue; mois: string } {
  const t = (k: string) => { const v = p[k]; return typeof v === "string" && v.trim() ? v.trim() : undefined; };
  const statut = t("statut"), type = t("type"), vue = t("vue"), mois = t("mois");
  return {
    f: { statut: statut && Object.hasOwn(STATUTS_DOSSIER, statut) ? statut : undefined, type: type && Object.hasOwn(TYPES_DOSSIER, type) ? type : undefined, q: t("q"), groupe: t("groupe") },
    vue: vue === "mois" || vue === "annee" ? vue : "liste",
    mois: mois && /^20\d\d-(0[1-9]|1[0-2])$/.test(mois) ? mois : aujourdhuiParis().slice(0, 7),
  };
}

/** Adresse avec les paramètres non vides. */
export function adresse(base: string, p: Record<string, string | undefined>) {
  const u = new URLSearchParams(Object.entries(p).filter((x): x is [string, string] => !!x[1])).toString();
  return u ? `${base}?${u}` : base;
}
