import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Donnees } from "@/data/alternance";
import { ajouterJours, aujourdhuiParis } from "../dates";
import { dateFr } from "../format";
import { lireCandidats, seul, type FaitsCandidat } from "./candidats";
import { emailValide, lireBlocs } from "./contenu";
import { aEnvoyer, DELAI_BILAN, echeances, RYTHME_DEFAUT, type Echeance } from "./navette";
import { creerUn, signataireDe, type Personne } from "./parcours";
import { infosSession, nomApprenant, tacheUnique, type SessionQ } from "./suivi";

/** Sans réponse, on demande un appel, une seule fois : après les quatre rappels, ou à temps pour tenir le bilan à trois d'un bloc. */
const SILENCE: Record<string, [number, number]> = { navette: [16, 23], bilan_bloc: [7, 14] };

/** Règle de la direction (31/12/2026) : la fiche navette ne concerne que les personnes rattachées à une société. */
export const concerne = (f: FaitsCandidat) => f.type !== "autre" && !f.rompu && !!f.a.entreprise_id;
/**
 * Alternants en société d'une session, avec leur maître d'apprentissage ou tuteur : saisi sur l'écran, sinon celui du contrat.
 * Règle de la direction (31/12/2026) : le mail du maître d'apprentissage est celui de la société. Sans adresse à lui, on prend donc
 * celle de la société : le contrat, sinon le premier contact de la fiche qui en a une. `societe` dit que c'est ce cas.
 */
export async function lireAlternants(sb: SupabaseClient, s: SessionQ): Promise<(FaitsCandidat & { tuteur: Personne; societe: boolean })[]> {
  const l = (await lireCandidats(sb, s)).filter(concerne);
  if (!l.length) return [];
  const [c, k] = await Promise.all([
    sb.from("contrats_alternance").select("apprenant_id, employeur").in("apprenant_id", l.map((f) => f.a.id)).order("created_at", { ascending: false }),
    sb.from("contacts").select("entreprise_id, nom, email").in("entreprise_id", [...new Set(l.map((f) => f.a.entreprise_id!))]).order("created_at"),
  ]);
  for (const r of [c, k]) if (r.error) throw new Error(r.error.message);
  return l.map((f) => {
    const t = s.mails.navette?.tuteurs[f.a.id], e = c.data!.find((x) => x.apprenant_id === f.a.id)?.employeur as Donnees | undefined;
    const contact = k.data!.find((x) => x.entreprise_id === f.a.entreprise_id && emailValide(x.email));
    const nom = t?.nom || [e?.ma1_prenom, e?.ma1_nom].filter(Boolean).join(" "), email = t?.email || e?.ma1_courriel, repli = [e?.courriel, contact?.email].find((x) => emailValide(x) && x!.toLowerCase() !== f.a.email?.toLowerCase()) ?? null;
    return { ...f, tuteur: { nom: nom || contact?.nom || null, email: email || repli }, societe: !email && !!repli };
  });
}
export const complet = (f: { a: { email: string | null }; tuteur: Personne }) => emailValide(f.a.email) && emailValide(f.tuteur.email) && !!f.tuteur.nom;
/** Fiches prévues pour une session. Un bloc sans compétences connues n'a pas de fiche de liaison. */
export function prevues(s: SessionQ): Echeance[] {
  const i = infosSession(s), blocs = lireBlocs(i.blocs, i.rncp);
  return s.date_debut ? echeances(s.date_debut, s.date_fin, s.mails.navette?.rythme ?? RYTHME_DEFAUT, (s.mails.fins ?? []).slice(0, blocs.length)) : [];
}
export const fiche = (f: FaitsCandidat, e: Echeance) => f.docs.find((d) => (e.bloc ? d.modele === "bilan_bloc" && d.bloc === e.bloc : d.modele === "navette" && d.donnees.navette === e.cle));

async function passer(admin: SupabaseClient, s: SessionQ) {
  const n = s.mails.navette, jour = aujourdhuiParis();
  if (!n?.actif) return 0;
  const alternants = (await lireAlternants(admin, s)).filter((f) => f.inscrit), dues = aEnvoyer(prevues(s), n.depuis ?? jour, jour);
  let faits = 0;
  if (dues.length) {
    const signataire = await signataireDe(admin, s);
    for (const e of dues) {
      const reste = alternants.filter((f) => !fiche(f, e));
      if (e.bloc && reste.some(complet)) await tacheUnique(admin, `Bilans à trois du bloc ${e.bloc}, au plus tard le ${dateFr(ajouterJours(e.le, DELAI_BILAN))} (${s.intitule})`, DELAI_BILAN - 3);
      for (const f of reste.filter(complet)) {
        await creerUn(admin, null, e.bloc ? "bilan_bloc" : "navette", { session: s, cible: { apprenant: f.a }, bloc: e.bloc, envoyerLe: jour, signataire, navette: e, entreprise: f.tuteur });
        faits++;
      }
      if (reste.some((f) => !complet(f))) await tacheUnique(admin, `Fiche navette, ${e.periode} : compléter les e-mails qui manquent (${s.intitule})`, 3);
    }
  }
  for (const f of alternants) for (const d of f.docs) if (d.modele && SILENCE[d.modele] && d.donnees.navette && d.statut === "envoye") for (const p of d.participants_qualiopi) {
    const age = p.envoye_le && !p.recu_le ? (Date.now() - new Date(p.envoye_le).getTime()) / 864e5 : 0;
    if (age >= SILENCE[d.modele][0] && age < SILENCE[d.modele][1]) await tacheUnique(admin, `Fiche ${d.modele === "navette" ? "navette" : "de liaison"}, ${d.donnees.periode} : appeler ${p.role === "entreprise" ? `${f.tuteur.nom ?? "le maître d'apprentissage"} (alternance de ${nomApprenant(f.a)})` : nomApprenant(f.a)}, pas de réponse`, 3);
  }
  return faits;
}

/** Toutes les sessions dont la fiche navette est lancée. Appelé avant l'envoi des documents Qualiopi. */
export async function passageNavettes(admin: SupabaseClient, maintenant = new Date()) {
  const { data, error } = await admin.from("sessions").select("id").eq("mails->navette->>actif", "true");
  if (error) throw new Error(error.message);
  let prepares = 0;
  const erreurs: string[] = [];
  for (const { id } of data) try { prepares += await seul(admin, id, maintenant, (s) => passer(admin, s)); } catch (e) { console.error("Fiche navette :", e); erreurs.push(`${id} : ${(e as Error).message}`); }
  return { sessions: data.length, prepares, ...(erreurs.length ? { erreurs } : {}) };
}
