"use server";
import type { Etat } from "@/components/FormEtat";
import { REGISTRES } from "@/data/registres";
import { lireAcces } from "@/lib/acces";
import { aujourdhuiParis } from "@/lib/dates";
import { sessionsDe } from "@/lib/espace";
import { champ } from "@/lib/format";
import { lire } from "@/lib/registres/lecture";
import { ouvrirFiche, prevenirResponsable } from "@/lib/registres/moteur";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** Difficulté ou aléa vu par le formateur, depuis son lien personnel. */
export async function signalerDifficulte(jeton: string, _: Etat, f: FormData): Promise<Etat> {
  const a = await lireAcces(jeton), sid = champ(f, "session_id");
  if (a?.type !== "formateur") return { erreur: "Ce lien n'est plus valable." };
  if (!sid || !(await sessionsDe(a)).includes(sid)) return { erreur: "Choisissez la session." };
  const { r, e } = lire(REGISTRES.difficulte.champs.filter((c) => c.k !== "constate"), f, aujourdhuiParis());
  if (e.length) return { erreur: e.join("\n") };
  try {
    const sb = supabaseAdmin(), fiche = await ouvrirFiche(sb, { registre: "difficulte", source: "formateur", session: sid, nom: a.nom, donnees: { ...r, constate: `${a.nom}, formateur` } });
    await prevenirResponsable(sb, fiche);
    return { message: `Merci, c'est reçu sous la référence ${fiche.reference}. L'équipe est prévenue.` };
  } catch (x) { console.error("Difficulté non enregistrée :", (x as Error).message); return { erreur: "Un problème est survenu. Réessayez, ou appelez l'équipe." }; }
}
