import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Donnees } from "@/data/alternance";
import { client } from "@/data/pdc";
import { MODELES, remplissentOuRecoivent, type Role } from "@/data/qualiopi";
import { ajouterJours, aujourdhuiParis } from "../dates";
import { lireBlocs, lireObjectifs } from "./contenu";
import { dateAvisFin, DEJA_RECU, dejaRecu, remplaceJour1 } from "./calendrier";
import { infosSession, nomApprenant, organismeDe, reglages, type SessionQ } from "./suivi";

export type Personne = { nom: string | null; email: string | null };

/** Interlocuteur connu de l'entreprise : maître d'apprentissage saisi pour la fiche navette, sinon maître d'apprentissage du contrat, sinon un contact de la fiche. */
export async function contactEntreprise(sb: SupabaseClient, apprenantId: string | null, entrepriseId: string | null, session: SessionQ | null = null): Promise<Personne> {
  const choisi = apprenantId ? session?.mails.navette?.tuteurs[apprenantId] : undefined;
  if (choisi?.email) return choisi;
  if (apprenantId) {
    const { data } = await sb.from("contrats_alternance").select("employeur").eq("apprenant_id", apprenantId).order("created_at", { ascending: false }).limit(1).maybeSingle();
    const e = data?.employeur as Donnees | undefined;
    if (e?.ma1_courriel) return { nom: [e.ma1_prenom, e.ma1_nom].filter(Boolean).join(" "), email: e.ma1_courriel };
  }
  if (!entrepriseId) return { nom: null, email: null };
  // dirigeant qui a signé la convention du salarié
  const { data: pdc } = apprenantId ? await sb.from("salaries_pdc").select("demandes_pdc!inner(donnees)").eq("apprenant_id", apprenantId).order("created_at", { ascending: false }).limit(1).maybeSingle() : { data: null };
  const d = (pdc?.demandes_pdc as unknown as { donnees: Donnees } | undefined)?.donnees;
  if (d && client(d) !== "particulier" && (d.signataire_email || d.courriel)) return { nom: d.signataire_nom ?? null, email: d.signataire_email || d.courriel };
  const { data } = await sb.from("contacts").select("nom, email").eq("entreprise_id", entrepriseId).not("email", "is", null).order("created_at").limit(1).maybeSingle();
  return data ?? { nom: null, email: null };
}

export type Cible = { apprenant?: { id: string; nom: string; prenom: string | null; email: string | null; entreprise_id: string | null }; formateur?: { id: string; nom: string; email: string | null }; entreprise?: { id: string; nom: string }; saisi?: Personne };
/** Fiche unique pour tout le groupe : la liste des stagiaires est gardée avec le document, dans l'ordre des réponses. */
const parGroupe = (cle: string) => MODELES[cle].sections.some((s) => s.blocs.some((b) => "grille" in b && b.lignes === "stagiaires"));
async function groupe(sb: SupabaseClient, sessionId: string) {
  const l = await inscrits(sb, sessionId);
  return l.map((a) => ({ id: a.id, nom: nomApprenant(a) })).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}
export async function inscrits(sb: SupabaseClient, sessionId: string) {
  const { data, error } = await sb.from("session_apprenants").select("apprenants(id, nom, prenom, email, entreprise_id)").eq("session_id", sessionId);
  if (error) throw new Error(error.message);
  return (data ?? []).map((x) => x.apprenants as unknown as NonNullable<Cible["apprenant"]>).sort((a, b) => a.id.localeCompare(b.id));
}

/** Crée un document et ses participants. Les adresses inconnues restent vides : l'écran du document les demande. */
export async function creerUn(sb: SupabaseClient, par: string | null, cle: string, o: { session: SessionQ | null; cible: Cible; bloc?: number | null; envoyerLe?: string | null; joints?: string[]; membres?: Personne[]; signataire: Personne; suite?: string; inscription?: boolean; /** fiche navette : son échéance et le mois en clair */ navette?: { cle: string; periode: string }; /** interlocuteur de la société déjà choisi */ entreprise?: Personne; /** reçu autrement : gardé sans être envoyé */ recu?: boolean }) {
  const m = MODELES[cle], { apprenant: a, formateur: f, entreprise: e } = o.cible, qui = a ? nomApprenant(a) : f?.nom ?? e?.nom;
  const formateur = f ?? o.session?.formateurs ?? null;
  const personnes: Record<Role, () => Promise<Personne> | Personne> = {
    apprenant: () => ({ nom: a ? nomApprenant(a) : null, email: a?.email ?? null }), representant: () => ({ nom: null, email: null }), entreprise: () => o.entreprise ?? contactEntreprise(sb, a?.id ?? null, a?.entreprise_id ?? e?.id ?? null, o.session),
    formateur: () => ({ nom: formateur?.nom ?? null, email: formateur?.email ?? null }), financeur: () => o.cible.saisi ?? { nom: null, email: null }, proprev: () => o.signataire,
  };
  const { data: d, error } = await sb.from("documents_qualiopi").insert({
    modele: cle, titre: [m.nom + (o.bloc ? `, bloc ${o.bloc}` : "") + (o.navette && !o.bloc ? `, ${o.navette.periode}` : ""), qui].filter(Boolean).join(" · "), indicateurs: m.indicateurs, session_id: o.session?.id ?? null, apprenant_id: a?.id ?? null, formateur_id: f?.id ?? null, entreprise_id: e?.id ?? null,
    donnees: { ...(o.suite ? { suite: o.suite } : {}), ...(o.inscription ? { inscription: true } : {}), ...(o.navette ? { navette: o.navette.cle, periode: o.navette.periode } : {}), ...(o.session && parGroupe(cle) ? { stagiaires: await groupe(sb, o.session.id) } : {}) }, bloc: o.bloc ?? null, joints: o.joints ?? [], ...(o.recu ? { statut: "annule", motif: DEJA_RECU } : { statut: o.envoyerLe ? "programme" : "brouillon" }), envoyer_le: o.envoyerLe ?? null, created_by: par,
  }).select("id").single();
  if (error) throw new Error(error.message);
  const roles = remplissentOuRecoivent(m), lignes = [];
  for (const [i, role] of roles.entries()) lignes.push({ document_id: d.id, role, ordre: 100 + i, ...(await personnes[role]()) });
  (o.membres ?? []).forEach((p, i) => lignes.push({ document_id: d.id, role: `membre${i + 1}`, ordre: i + 1, ...p }));
  const { error: e2 } = await sb.from("participants_qualiopi").insert(lignes);
  if (e2) { await sb.from("documents_qualiopi").delete().eq("id", d.id); throw new Error(e2.message); }
  return d.id as string;
}
export async function signataireDe(sb: SupabaseClient, s: SessionQ | null): Promise<Personne> {
  const { infos } = reglages(await organismeDe(sb, s));
  return { nom: infos.signataire_nom || null, email: infos.signataire_email || null };
}

/** Motif d'un envoi retiré tout seul parce que la personne a quitté la session. Si elle revient, il est recréé. */
export const RETIRE = "Personne retirée de la session ou contrat rompu.";
type Deja = { id: string; modele: string | null; apprenant_id: string | null; formateur_id: string | null; statut: string; envoyer_le: string | null; joints: string[] | null; motif: string | null; donnees: { stagiaires?: { id: string; nom: string }[]; suite?: string } };
/**
 * Programme les documents automatiques d'une session. On peut recommencer : rien n'est créé en double.
 * `suite` : lancé par l'enchaînement automatique d'un dossier. Il ne s'occupe que des stagiaires du dossier, rattrape les dates
 * déjà passées, suit la session si ses dates changent et n'écrit pas à une société un questionnaire par salarié.
 * `suite` sans dossier : lancé par les mails aux candidats (candidats.ts), pour les seules personnes inscrites. Un document annulé n'est pas recréé.
 * Un document déjà reçu en dehors du Cockpit n'est jamais redemandé.
 */
export async function programmer(sb: SupabaseClient, par: string | null, s: SessionQ, o: { alternance?: boolean; suite?: { dossier?: string; stagiaires: string[]; joints: string[] } } = {}) {
  if (!s.date_debut || !s.date_fin) throw new Error("Les dates de la session manquent.");
  const tous = await inscrits(sb, s.id), apprenants = o.suite ? tous.filter((a) => o.suite!.stagiaires.includes(a.id)) : tous;
  if (!apprenants.length) throw new Error("Inscrivez d'abord les apprenants dans la session.");
  const i = infosSession(s), blocs = lireBlocs(i.blocs, i.rncp), jour = aujourdhuiParis(), signataire = await signataireDe(sb, s), passes: string[] = [];
  const { data, error } = await sb.from("documents_qualiopi").select("id, modele, apprenant_id, formateur_id, statut, envoyer_le, joints, motif, donnees").eq("session_id", s.id);
  if (error) throw new Error(error.message);
  const deja = (data as Deja[]).filter((d) => d.statut !== "annule" || dejaRecu(d) || (o.suite && !o.suite.dossier && d.motif !== RETIRE)), societes = new Set<string>();
  let n = 0;
  for (const [cle, x] of Object.entries(MODELES)) {
    if (!x.parcours || (x.alternance && !o.alternance)) continue;
    if (cle === "positionnement" ? !blocs.length : cle === "positionnement_court" ? blocs.length || !lireObjectifs(i.objectifs).length : cle === "acquis" && !o.suite?.dossier && blocs.length) continue;
    if (cle === "attestation" && o.suite?.dossier) continue; // le dossier fait signer les siennes
    const base = x.parcours.base === "debut" ? s.date_debut : s.date_fin, prevu = cle === "avis_fin" ? dateAvisFin(s.date_fin, s.mails) : ajouterJours(base, x.parcours.jours);
    // une convocation en retard part tout de suite, mais jamais après le début ; un avis de fin se rattrape pendant un mois
    const rattrape = !!o.suite && (x.parcours.base === "debut" ? jour <= s.date_debut : jour <= ajouterJours(s.date_fin, 30)), envoyerLe = prevu < jour && rattrape ? jour : prevu;
    const cibles: Cible[] = x.pour === "formateur" ? (s.formateurs ? [{ formateur: s.formateurs }] : []) : apprenants.map((a) => ({ apprenant: a }));
    for (const c of cibles) {
      const a = c.apprenant, existe = deja.find((d) => d.modele === cle && (a ? d.apprenant_id === a.id : d.formateur_id === c.formateur!.id));
      // le test en ligne de la formation tient lieu de positionnement du premier jour
      if (!existe && cle.startsWith("positionnement") && a && deja.some((d) => d.apprenant_id === a.id && remplaceJour1(d.modele))) continue;
      if (cle === "attestation" && deja.some((d) => d.donnees.suite && d.apprenant_id === a?.id)) continue;
      if (o.suite && !o.suite.dossier && a && !a.entreprise_id && remplissentOuRecoivent(x).every((r) => r === "entreprise")) continue; // pas d'employeur à interroger
      if (o.suite?.dossier && a && cle === "avis_entreprise") {
        if (!a.entreprise_id || societes.has(a.entreprise_id)) continue;
        societes.add(a.entreprise_id);
      } else if (o.suite && a && cle !== "convocation" && !a.email) continue; // sans adresse, seule la société est prévenue
      if (existe) {
        const maj: Record<string, unknown> = {};
        if (o.suite && existe.statut === "programme" && existe.envoyer_le !== envoyerLe && !(existe.envoyer_le! <= jour && envoyerLe <= jour)) maj.envoyer_le = envoyerLe;
        // quelqu'un s'est inscrit après coup : il entre dans la fiche du groupe tant qu'elle n'est pas partie
        if (existe.statut === "programme" && parGroupe(cle)) { const l = await groupe(sb, s.id); if (JSON.stringify(l.map((y) => y.id)) !== JSON.stringify(existe.donnees.stagiaires?.map((y) => y.id))) maj.donnees = { ...existe.donnees, stagiaires: l }; }
        // pièce ajoutée au dossier après coup : elle part avec la convocation
        if (o.suite && cle === "convocation" && existe.statut === "programme" && JSON.stringify(existe.joints ?? []) !== JSON.stringify(o.suite.joints)) maj.joints = o.suite.joints;
        if (Object.keys(maj).length) await sb.from("documents_qualiopi").update(maj).eq("id", existe.id).eq("statut", "programme");
        continue;
      }
      if (envoyerLe < jour) { passes.push(x.nom); continue; }
      await creerUn(sb, par, cle, { session: s, cible: c, envoyerLe, signataire, suite: o.suite?.dossier, joints: cle === "convocation" ? o.suite?.joints : [] }); n++;
    }
  }
  return { n, passes: [...new Set(passes)] };
}
