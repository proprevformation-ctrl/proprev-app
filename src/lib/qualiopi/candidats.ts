import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { piecesADemander } from "../agents/regles";
import { circuits, signe } from "../alternance/dossier";
import { ajouterJours, aujourdhuiParis } from "../dates";
import { dateFr } from "../format";
import { ACCUSES, accuse, ALERTE_EXAMEN, CONVOCATION_EXAMEN, DEJA_RECU, dejaRecu, estLongue, jointsPour, rempli, testCandidature, TESTS, typeContrat, type TypeContrat } from "./calendrier";
import { emailValide, lireBlocs } from "./contenu";
import { creerUn, inscrits, programmer, RETIRE, signataireDe, type Cible } from "./parcours";
import { COLONNES_SESSION, infosSession, nomApprenant, organismeDe, reglages, type SessionQ } from "./suivi";

/** Un questionnaire de fin de bloc en retard part encore pendant deux semaines. */
const RATTRAPAGE_BLOC = 14, PIECES_MAX = 4, PIECES_JOURS = 7;

type DocC = { id: string; modele: string | null; bloc: number | null; apprenant_id: string | null; statut: string; envoyer_le: string | null; joints: string[]; archive_le: string | null; erreur: string | null; motif: string | null; donnees: { suite?: string; navette?: string; periode?: string }; participants_qualiopi: { role: string; reponses: Record<string, string>; envoye_le: string | null; recu_le: string | null }[] };
type Contrat = { apprenant_id: string; rupture_le: string | null; dossiers: { statut: string; session_id: string | null; date_debut: string | null; signatures: { titre: string; statut: string; groupe: string | null }[] } };
type Dossier = { apprenant_id: string; dossiers: { type: string; statut: string; session_id: string | null; date_debut: string | null; created_at: string } };
type A = NonNullable<Cible["apprenant"]>;
export type FaitsCandidat = {
  a: A; docs: DocC[]; type: TypeContrat;
  /** convention ou contrat suivi dans « Dossiers automatiques » : il envoie lui-même le programme, la convocation et les questionnaires */
  dossier: boolean; suite: boolean;
  /** contrat d'alternance : pas encore à signer, en signature, signé ou déposé */
  contrat: "aucun" | "a_preparer" | "en_signature" | "signe"; rompu: boolean;
  /** documents d'inscription partis ou programmés */
  inscription: DocC | null; inscrit: boolean;
};

export async function lireSessionQ(sb: SupabaseClient, id: string) {
  const { data, error } = await sb.from("sessions").select(COLONNES_SESSION).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data as unknown as SessionQ | null;
}

/** Où en est chaque inscrit. L'écran et le moteur lisent les mêmes faits. */
export async function lireCandidats(sb: SupabaseClient, s: SessionQ): Promise<FaitsCandidat[]> {
  const personnes = await inscrits(sb, s.id);
  if (!personnes.length) return [];
  const ids = personnes.map((a) => a.id), [d, p, c, t, e] = await Promise.all([
    sb.from("documents_qualiopi").select("id, modele, bloc, apprenant_id, statut, envoyer_le, joints, archive_le, erreur, motif, donnees, participants_qualiopi(role, reponses, envoye_le, recu_le)").eq("session_id", s.id).not("apprenant_id", "is", null),
    sb.from("demandes_pdc").select("dossiers!inner(session_id, statut, suites(actif)), salaries_pdc(apprenant_id)").eq("dossiers.session_id", s.id),
    sb.from("contrats_alternance").select("apprenant_id, rupture_le, dossiers!inner(statut, session_id, date_debut, signatures(titre, statut, groupe))").in("apprenant_id", ids).order("created_at", { ascending: false }),
    sb.from("dossier_apprenants").select("apprenant_id, dossiers!inner(type, statut, session_id, date_debut, created_at)").in("apprenant_id", ids),
    sb.from("emargements").select("apprenant_id, seances!inner(session_id)").eq("seances.session_id", s.id).in("apprenant_id", ids).is("annule_le", null).limit(1000),
  ]);
  for (const r of [d, p, c, t, e]) if (r.error) throw new Error(r.error.message);
  const docs = d.data as unknown as DocC[], pdc = p.data as unknown as { dossiers: { statut: string; suites: { actif: boolean } | { actif: boolean }[] | null }; salaries_pdc: { apprenant_id: string }[] }[], contrats = c.data as unknown as Contrat[];
  const presents = new Set(e.data!.map((x) => x.apprenant_id)), commence = !!s.date_debut && s.date_debut <= aujourdhuiParis();
  return personnes.map((a) => {
    const miens = docs.filter((x) => x.apprenant_id === a.id), dossiers = pdc.filter((x) => !["refuse", "annule"].includes(x.dossiers.statut) && x.salaries_pdc.some((y) => y.apprenant_id === a.id));
    // le dossier de cette session ; à défaut, celui qui n'est rattaché à aucune et qui commence à la même période
    const choisir = <T extends Pick<Contrat, "apprenant_id"> & { dossiers: Pick<Contrat["dossiers"], "statut" | "session_id" | "date_debut"> }>(l: T[]) => {
      const possibles = l.filter((x) => x.apprenant_id === a.id && !["refuse", "annule"].includes(x.dossiers.statut)), debut = s.date_debut;
      return possibles.find((x) => x.dossiers.session_id === s.id) ?? possibles.find(({ dossiers: y }) => !y.session_id && !!y.date_debut && !!debut && y.date_debut >= ajouterJours(debut, -92) && y.date_debut <= ajouterJours(debut, 92));
    };
    const k = choisir(contrats), dossierLie = choisir((t.data as unknown as Dossier[]).toSorted((x, y) => y.dossiers.created_at.localeCompare(x.dossiers.created_at))), type = k ? "apprentissage" : typeContrat(dossierLie?.dossiers.type);
    const cerfa = k && circuits(k.dossiers.signatures, "cerfa");
    const contrat = !k ? type === "pro" ? dossierLie!.dossiers.statut === "a_preparer" ? "a_preparer" : "signe" : "aucun" : k.dossiers.statut !== "a_preparer" || signe(cerfa || null) ? "signe" : cerfa ? "en_signature" : "a_preparer";
    const inscription = miens.find((x) => ACCUSES.includes(x.modele ?? "") && x.statut !== "annule") ?? null, dossier = dossiers.length > 0;
    // un candidat jamais accepté ne reçoit rien d'autre ; s'il signe une demi-journée ou son contrat, il suit bien la formation
    const candidat = miens.some((x) => x.modele === "candidature");
    return { a, docs: miens, type, dossier, suite: dossiers.some((x) => [x.dossiers.suites].flat().some((y) => y?.actif)), contrat, rompu: !!k?.rupture_le, inscription, inscrit: dossier || contrat === "signe" || presents.has(a.id) || (commence && !candidat) || (!!inscription && contrat !== "en_signature") };
  });
}

/** Prépare les documents d'inscription : programme et pièces choisies, à lire avant de s'engager (article L.6353-8 du code du travail). */
export async function inscrireCandidat(sb: SupabaseClient, par: string | null, s: SessionQ, f: FaitsCandidat) {
  if (f.inscription) return false;
  const recus = f.docs.filter((d) => d.modele === "candidature" && d.participants_qualiopi.some((p) => p.role === "apprenant" && p.envoye_le)).flatMap((d) => d.joints), joints = jointsPour(s.mails, f.type, "inscription", recus);
  await creerUn(sb, par, accuse(f.type), { session: s, cible: { apprenant: f.a }, envoyerLe: aujourdhuiParis(), joints, signataire: await signataireDe(sb, s), inscription: true });
  return true;
}

/** Note qui a déjà rendu sa candidature ou son test autrement. Un envoi en attente s'arrête ; décocher remet les choses comme avant. */
export async function noterRecus(sb: SupabaseClient, par: string | null, s: SessionQ, recus: { candidature: string[]; test: string[] }) {
  const test = testCandidature(infosSession(s)) ?? "positionnement", signataire = await signataireDe(sb, s), n = { notes: 0, retires: 0 };
  const changer = async (id: string, de: string, v: object) => {
    const { data, error } = await sb.from("documents_qualiopi").update({ ...v, updated_at: new Date().toISOString() }).eq("id", id).eq("statut", de).select("id");
    if (error) throw new Error(error.message);
    return data.length;
  };
  for (const f of await lireCandidats(sb, s)) for (const [cle, modeles, ids] of [["candidature", ["candidature"], recus.candidature], [test, TESTS, recus.test]] as [string, readonly string[], string[]][]) {
    const miens = f.docs.filter((d) => modeles.includes(d.modele ?? "")), notes = miens.filter(dejaRecu), vivants = miens.filter((d) => d.statut !== "annule");
    if (ids.includes(f.a.id)) {
      if (notes.length || vivants.some(rempli)) continue; // déjà noté, ou rempli dans le Cockpit
      let arretes = 0;
      for (const d of vivants) arretes += await changer(d.id, d.statut, { statut: "annule", motif: DEJA_RECU });
      if (!vivants.length) await creerUn(sb, par, cle, { session: s, cible: { apprenant: f.a }, signataire, recu: true });
      if (arretes || !vivants.length) n.notes++;
    } else for (const d of notes) {
      // parti avant d'être noté : le lien du candidat marche de nouveau ; sinon la ligne n'a plus de raison d'être
      if (d.participants_qualiopi.some((p) => p.envoye_le)) await changer(d.id, "annule", { statut: "envoye", motif: null });
      else { const { error } = await sb.from("documents_qualiopi").delete().eq("id", d.id).eq("statut", "annule"); if (error) throw new Error(error.message); }
      n.retires++;
    }
  }
  return n;
}

async function passer(admin: SupabaseClient, s: SessionQ, relancePieces: boolean) {
  const m = s.mails, jour = aujourdhuiParis();
  if (!s.date_debut || !s.date_fin) throw new Error("Les dates de la session manquent.");
  const tous = await lireCandidats(admin, s), infos = infosSession(s), blocs = lireBlocs(infos.blocs, infos.rncp), signataire = await signataireDe(admin, s), avant = jour < s.date_debut;
  let n = 0;
  /** Crée un envoi une seule fois, et le déplace si sa date change tant qu'il n'est pas parti. */
  const poser = async (f: FaitsCandidat, cle: string, prevu: string, o: { bloc?: number; joints?: string[]; limite?: string } = {}) => {
    const existe = f.docs.find((d) => d.modele === cle && (d.bloc ?? undefined) === o.bloc && !(d.statut === "annule" && d.motif === RETIRE)), le = prevu < jour && o.limite && jour <= o.limite ? jour : prevu;
    if (existe) {
      if (existe.statut === "programme" && existe.envoyer_le !== le && !(existe.envoyer_le! <= jour && le <= jour)) await admin.from("documents_qualiopi").update({ envoyer_le: le }).eq("id", existe.id).eq("statut", "programme");
      return;
    }
    if (le < jour || !emailValide(f.a.email)) return;
    await creerUn(admin, null, cle, { session: s, cible: { apprenant: f.a }, bloc: o.bloc, envoyerLe: le, joints: o.joints, signataire }); n++;
  };

  // quelqu'un est parti : ses envois à venir ne partent plus
  const suivis = tous.filter((f) => !f.rompu), ids = suivis.map((f) => f.a.id);
  const retraits = admin.from("documents_qualiopi").update({ statut: "annule", motif: RETIRE, updated_at: new Date().toISOString() }).eq("session_id", s.id).eq("statut", "programme").not("apprenant_id", "is", null);
  const { error: eR } = await (ids.length ? retraits.not("apprenant_id", "in", `(${ids.join(",")})`) : retraits);
  if (eR) throw new Error(eR.message);

  if (avant) for (const f of suivis) {
    // 1. Candidature
    if (m.candidature && !f.dossier && !f.inscription && (f.contrat === "aucun" || f.contrat === "a_preparer")) {
      await poser(f, "candidature", jour, { joints: jointsPour(m, f.type, "candidature") });
      const test = testCandidature(infos);
      if (test && !f.docs.some((d) => TESTS.includes(d.modele ?? "") && (dejaRecu(d) || (d.modele !== test && d.statut !== "annule")))) await poser(f, test, jour);
    }
    // dossier complet : l'analyse du besoin et la décision d'admission attendent l'équipe
    if (f.docs.some((d) => d.modele === "candidature" && (d.statut === "archive" || dejaRecu(d))) && !f.docs.some((d) => d.modele === "admission")) { await creerUn(admin, null, "admission", { session: s, cible: { apprenant: f.a }, signataire }); n++; }
    // 2. Inscription : le jour où le contrat part à signer. Contrat pro, signé hors du Cockpit : dès que son dépôt est noté
    if ((f.contrat === "en_signature" || f.contrat === "signe") && !f.docs.some((d) => ACCUSES.includes(d.modele ?? "") && d.motif !== RETIRE) && emailValide(f.a.email) && await inscrireCandidat(admin, null, s, f)) n++;
  }

  // 3. Convocation, questionnaires et attestation. Un dossier automatique programme déjà les siens.
  const admis = suivis.filter((f) => f.inscrit);
  for (const alternance of [true, false]) {
    const stagiaires = admis.filter((f) => !f.suite && (f.type === "apprentissage") === alternance).map((f) => f.a.id);
    if (stagiaires.length) n += (await programmer(admin, null, s, { alternance, suite: { stagiaires, joints: [] } })).n;
  }
  for (const f of admis) {
    if (f.type !== "apprentissage" && !f.suite && estLongue(s.date_debut, s.date_fin)) await poser(f, "avis_entree", ajouterJours(s.date_debut, 30));
    for (const [i, le] of (m.fins ?? []).entries()) if (le && blocs[i]) {
      await poser(f, "avis_bloc", le, { bloc: i + 1, limite: ajouterJours(le, RATTRAPAGE_BLOC) });
      if (f.type === "apprentissage") await poser(f, "enseignements", le, { bloc: i + 1, limite: ajouterJours(le, RATTRAPAGE_BLOC) });
    }
    // 4. Examen
    if (m.examen_date) {
      await poser(f, "examen", ajouterJours(m.examen_date, ALERTE_EXAMEN), { limite: ajouterJours(m.examen_date, CONVOCATION_EXAMEN) });
      await poser(f, "convocation_examen", ajouterJours(m.examen_date, CONVOCATION_EXAMEN), { limite: ajouterJours(m.examen_date, -1) });
    }
  }
  if (m.examen_date && s.examen_alerte !== m.examen_date && jour >= ajouterJours(m.examen_date, ALERTE_EXAMEN) && jour < m.examen_date) await alerterExamen(admin, s, admis.map((f) => nomApprenant(f.a)));
  if (relancePieces && m.pieces) n += await rappelerPieces(admin, s, ids);
  return n;
}

/** Trois mois avant : une tâche et un mail à l'équipe, avec la liste des personnes à inscrire. */
async function alerterExamen(admin: SupabaseClient, s: SessionQ, noms: string[]) {
  const date = s.mails.examen_date!, { infos } = reglages(await organismeDe(admin, s)), a = infos.contact_email || infos.signataire_email;
  const titre = `Inscrire les candidats à l'examen du ${dateFr(date)} : ${s.intitule}`;
  const { error } = await admin.from("taches").insert({ titre, echeance: ajouterJours(aujourdhuiParis(), 14), priorite: 1 });
  if (error) throw new Error(error.message);
  await admin.from("sessions").update({ examen_alerte: date }).eq("id", s.id);
  if (emailValide(a)) await admin.from("mails_programmes").insert({
    destinataire: a, sujet: titre, envoyer_le: new Date().toISOString(),
    corps: `Bonjour,\n\nL'examen de la session « ${s.intitule} » est prévu le ${dateFr(date)}${s.mails.examen_lieu ? `, ${s.mails.examen_lieu}` : ""}. C'est le moment d'inscrire les candidats auprès du centre d'examen.\n\n${noms.length} personne(s) dans la session :\n${noms.map((x) => `- ${x}`).join("\n")}\n\nVérifiez aussi les demandes d'aménagement pour les candidats en situation de handicap.\n\nLe Cockpit`,
  });
}

/** Rappel de ce qui est écrit dans « Ce qui manque » : une fois par semaine, quatre fois au plus. */
async function rappelerPieces(admin: SupabaseClient, s: SessionQ, ids: string[]) {
  const { data, error } = await admin.from("session_apprenants").select("apprenant_id, pieces_relances, pieces_relance_le, apprenants(nom, prenom, email, pieces_manquantes)").eq("session_id", s.id).lt("pieces_relances", PIECES_MAX);
  if (error) throw new Error(error.message);
  let n = 0;
  for (const x of data) {
    const a = x.apprenants as unknown as { nom: string; prenom: string | null; email: string | null; pieces_manquantes: string | null }, manque = piecesADemander(a.pieces_manquantes).pieces;
    if (!ids.includes(x.apprenant_id) || !manque.length || !emailValide(a.email) || (x.pieces_relance_le && Date.now() - new Date(x.pieces_relance_le).getTime() < PIECES_JOURS * 864e5)) continue;
    // réservé avant l'envoi : deux passages n'écrivent pas deux fois
    const { data: pris } = await admin.from("session_apprenants").update({ pieces_relances: x.pieces_relances + 1, pieces_relance_le: new Date().toISOString() }).eq("session_id", s.id).eq("apprenant_id", x.apprenant_id).eq("pieces_relances", x.pieces_relances).select("apprenant_id");
    if (!pris?.length) continue;
    await admin.from("mails_programmes").insert({
      destinataire: a.email!, sujet: `Votre dossier : il manque ${manque.length > 1 ? `${manque.length} éléments` : "un élément"}`, envoyer_le: new Date().toISOString(),
      corps: `Bonjour ${nomApprenant(a)},\n\nPour compléter votre dossier de formation « ${infosSession(s).formation} », il nous manque encore :\n${manque.map((t) => `- ${t}`).join("\n")}\n\nRépondez simplement à ce mail avec les documents en pièces jointes. Si vous les avez déjà envoyés, ne tenez pas compte de ce message.\n\nBien cordialement,\nL'équipe Proprev Formation`,
    });
    n++;
  }
  return n;
}

/** Un seul passage à la fois sur une session : deux passages ne préparent pas deux fois le même envoi. */
export async function seul(admin: SupabaseClient, sessionId: string, maintenant: Date, faire: (s: SessionQ) => Promise<number>) {
  const { data: v } = await admin.from("sessions").select("mails_verrou").eq("id", sessionId).maybeSingle();
  if (!v || (v.mails_verrou && maintenant.getTime() - new Date(v.mails_verrou).getTime() < 10 * 6e4)) return 0;
  const q = admin.from("sessions").update({ mails_verrou: maintenant.toISOString() }).eq("id", sessionId);
  const { data: pris, error } = await (v.mails_verrou ? q.eq("mails_verrou", v.mails_verrou) : q.is("mails_verrou", null)).select("id");
  if (error) throw new Error(error.message);
  if (!pris.length) return 0;
  try {
    const s = await lireSessionQ(admin, sessionId);
    return s ? await faire(s) : 0;
  } finally { await admin.from("sessions").update({ mails_verrou: null }).eq("id", sessionId); }
}

/** Fait avancer les mails d'une session. */
export const avancerCandidats = (admin: SupabaseClient, sessionId: string, maintenant = new Date()) => seul(admin, sessionId, maintenant, async (s) => {
  if (!s.mails.actif) return 0;
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", weekday: "short", hourCycle: "h23" }).formatToParts(maintenant).map((x) => [x.type, x.value]));
  return await passer(admin, s, Number(p.hour) >= 9 && Number(p.hour) < 18 && !["Sat", "Sun"].includes(p.weekday));
});

/** Toutes les sessions dont les mails sont lancés. Appelé avec les mails programmés, avant l'envoi des documents. */
export async function passageCandidats(admin: SupabaseClient) {
  const { data, error } = await admin.from("sessions").select("id").eq("mails->>actif", "true").gte("date_fin", ajouterJours(aujourdhuiParis(), -31));
  if (error) throw new Error(error.message);
  let prepares = 0;
  const erreurs: string[] = [];
  for (const { id } of data) try { prepares += await avancerCandidats(admin, id); } catch (e) { console.error("Mails aux candidats :", e); erreurs.push(`${id} : ${(e as Error).message}`); }
  return { sessions: data.length, prepares, ...(erreurs.length ? { erreurs } : {}) };
}
