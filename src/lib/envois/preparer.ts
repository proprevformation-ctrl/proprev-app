import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MODELES } from "@/data/qualiopi";
import { ajouterJours, aujourdhuiParis } from "../dates";
import { dateFr } from "../format";
import { lireCandidats, lireSessionQ } from "../qualiopi/candidats";
import { lireBlocs, lireObjectifs } from "../qualiopi/contenu";
import { infosSession, nomApprenant, type SessionQ } from "../qualiopi/suivi";
import { envoisDus, repartir, type Du } from "./dus";

export type Lot = { session: string; modele: string; bloc: number | null; apprenants: string[] };
const AGENT = "envois";

export function dusDe(s: SessionQ): Du[] {
  if (!s.date_debut || !s.date_fin || s.mails.actif) return [];
  const i = infosSession(s);
  return envoisDus({ date_debut: s.date_debut, date_fin: s.date_fin, mails: s.mails }, { blocs: lireBlocs(i.blocs, i.rncp).length, objectifs: lireObjectifs(i.objectifs).length }, aujourdhuiParis());
}

/** Prépare les envois du jour des sessions dont les mails ne sont pas lancés, et retire ceux qui n'ont plus lieu d'être. */
export async function preparerEnvois(sb: SupabaseClient) {
  const jour = aujourdhuiParis(), { data: sessions, error } = await sb.from("sessions").select("id, mails").not("date_debut", "is", null).gte("date_fin", ajouterJours(jour, -200)).lte("date_debut", ajouterJours(jour, 8));
  if (error) throw new Error(error.message);
  const lignes = [];
  for (const { id, mails } of sessions) {
    if (mails?.actif) continue;
    const s = await lireSessionQ(sb, id), dus = s ? dusDe(s) : [];
    if (!s || !dus.length) continue;
    const candidats = await lireCandidats(sb, s);
    for (const d of dus) {
      const { pour, sansMail, faits } = repartir(d, candidats);
      if (!pour.length) continue;
      lignes.push({
        // un refus tient tant que personne n'a reçu le document ; une personne ajoutée après l'envoi est proposée à part
        cle: `envois:${id}:${d.modele}:${d.bloc ?? 0}:${faits}`, agent: AGENT, type: "envoi", priorite: 1, redige_par: "regles",
        titre: `${MODELES[d.modele].nom}${d.bloc ? `, bloc ${d.bloc}` : ""}`,
        pourquoi: `${s.intitule}. Prévu le ${dateFr(d.prevu)}.${sansMail.length ? ` Sans adresse e-mail, donc pas dans la liste : ${sansMail.map((f) => nomApprenant(f.a)).join(", ")}.` : ""}`,
        contenu: { session: id, modele: d.modele, bloc: d.bloc, apprenants: pour.map((f) => f.a.id) } satisfies Lot,
      });
    }
  }
  const { data: attente, error: e1 } = await sb.from("propositions_ia").select("id, cle").eq("agent", AGENT).eq("statut", "a_valider");
  if (e1) throw new Error(e1.message);
  const cles = new Set(lignes.map((l) => l.cle)), perimes = attente.filter((p) => !cles.has(p.cle)).map((p) => p.id);
  if (perimes.length) await sb.from("propositions_ia").update({ statut: "perimee", traite_le: new Date().toISOString() }).in("id", perimes).eq("statut", "a_valider");
  for (const l of lignes) {
    const connue = attente.find((p) => p.cle === l.cle);
    const { error: e2 } = connue ? await sb.from("propositions_ia").update({ contenu: l.contenu, pourquoi: l.pourquoi }).eq("id", connue.id).eq("statut", "a_valider")
      : await sb.from("propositions_ia").upsert(l, { onConflict: "cle", ignoreDuplicates: true });
    if (e2) throw new Error(e2.message);
  }
  return lignes.length;
}
