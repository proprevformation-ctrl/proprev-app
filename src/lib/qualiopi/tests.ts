import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { resultatTest, testDeFormation } from "@/data/tests";
import { aujourdhuiParis } from "../dates";
import { dejaRecu, TESTS } from "./calendrier";
import type { Cible } from "./parcours";
import { COLONNES_SESSION, infosSession, type SessionQ } from "./suivi";

type A = NonNullable<Cible["apprenant"]>;
type Doc = { id: string; modele: string; session_id: string; apprenant_id: string; statut: string; motif: string | null; erreur: string | null; envoyer_le: string | null; participants_qualiopi: { role: string; envoye_le: string | null; recu_le: string | null; reponses: Record<string, string> }[] };
export type LigneTest = { a: A; /** test en ligne, ou autre test déjà parti */ doc: Doc | null; /** rendu sur papier, par mail ou dans le Drive */ recu: boolean; resultat: ReturnType<typeof resultatTest> };
export type GroupeTest = { s: SessionQ; test: string | null; lignes: LigneTest[] };

/** Les sessions à venir ou en cours, et où en est le test de chacun. */
export async function lireTests(sb: SupabaseClient): Promise<GroupeTest[]> {
  const { data, error } = await sb.from("sessions").select(COLONNES_SESSION).or(`date_fin.is.null,date_fin.gte.${aujourdhuiParis()}`).order("date_debut", { nullsFirst: false }).limit(100);
  if (error) throw new Error(error.message);
  const sessions = data as unknown as SessionQ[], ids = sessions.map((s) => s.id);
  if (!ids.length) return [];
  const [i, d] = await Promise.all([
    sb.from("session_apprenants").select("session_id, apprenants(id, nom, prenom, email, entreprise_id)").in("session_id", ids).limit(1000),
    sb.from("documents_qualiopi").select("id, modele, session_id, apprenant_id, statut, motif, erreur, envoyer_le, participants_qualiopi(role, envoye_le, recu_le, reponses)").in("session_id", ids).in("modele", TESTS).not("apprenant_id", "is", null).order("created_at", { ascending: false }).limit(1000),
  ]);
  for (const r of [i, d]) if (r.error) throw new Error(r.error.message);
  const docs = d.data as unknown as Doc[], inscrits = i.data as unknown as { session_id: string; apprenants: A }[];
  return sessions.map((s) => ({
    s, test: testDeFormation(infosSession(s).formation) ?? testDeFormation(s.intitule),
    lignes: inscrits.filter((x) => x.session_id === s.id).map(({ apprenants: a }) => {
      const miens = docs.filter((x) => x.session_id === s.id && x.apprenant_id === a.id), doc = miens.find((x) => x.statut !== "annule") ?? null, p = doc?.participants_qualiopi.find((x) => x.role === "apprenant");
      return { a, doc, recu: miens.some(dejaRecu), resultat: doc && p?.recu_le ? resultatTest(doc.modele, p.reponses) : null };
    }).sort((x, y) => x.a.nom.localeCompare(y.a.nom, "fr")),
  })).filter((g) => g.lignes.length);
}
