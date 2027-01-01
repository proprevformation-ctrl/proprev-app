import "server-only";
import { constants, createCipheriv, createDecipheriv, createPrivateKey, generateKeyPairSync, privateDecrypt, randomBytes, scryptSync } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { LES_POSTES, MAILS, POSTES, type Poste, type TypeMail } from "@/data/delegues";
import { LIBRE } from "@/data/qualiopi";
import { garantirAcces, lienEspace } from "./acces";
import { bilan, heuresFaites, h, lireBulletin, obligation, phraseResultat, quand as enClair, type Bulletin, type Choix, type Creneau, type Resultat, type ResultatTour } from "./delegues";
import { nomComplet } from "./emargement";
import { dateHeureFr } from "./format";
import { envoyerMail } from "./mail";
import { nouveauPapier } from "./pdc/papier";
import { emailValide } from "./qualiopi/contenu";
import { signataireDe } from "./qualiopi/parcours";
import { avancer, COLONNES_SESSION, infosSession, organismeDe, reglages, type SessionQ } from "./qualiopi/suivi";
import { supabaseAdmin } from "./supabase/admin";

export type Eleve = { id: string; nom: string; prenom: string | null; email: string | null };
export type Tour = { id: string; numero: 1 | 2; choix: Choix; president: string; scrutateur_id: string; heures: number; ouvert_le: string; ferme_le: string | null; depouille_le: string | null; resultats: ResultatTour | null; annule_le: string | null; annule_motif: string | null };
export type Election = {
  id: string; session_id: string; statut: "candidatures" | "vote" | "entre_tours" | "terminee" | "carence" | "annulee"; candidatures_fin: string; vote_prevu_le: string;
  motif_retard: string | null; motif: string | null; resultat: Resultat | null; document_id: string | null; created_at: string; terminee_le: string | null;
  candidats_delegues: { apprenant_id: string; poste: Poste; message: string | null; depose_le: string; retire_le: string | null; apprenants: Eleve }[];
  tours_delegues: Tour[]; mails_delegues: { apprenant_id: string; type: TypeMail; envoye_le: string }[];
};
// ni la clé ni l'urne : elles ne sortent de la base que pour le dépouillement
const TOUR = "id, numero, choix, president, scrutateur_id, heures, ouvert_le, ferme_le, depouille_le, resultats, annule_le, annule_motif";
const ELECTION = `id, session_id, statut, candidatures_fin, vote_prevu_le, motif_retard, motif, resultat, document_id, created_at, terminee_le, candidats_delegues(apprenant_id, poste, message, depose_le, retire_le, apprenants(id, nom, prenom, email)), tours_delegues(${TOUR}), mails_delegues(apprenant_id, type, envoye_le)`;

const ranger = (e: Election) => {
  e.candidats_delegues.sort((a, b) => a.apprenants.nom.localeCompare(b.apprenants.nom, "fr"));
  e.tours_delegues.sort((a, b) => a.ouvert_le.localeCompare(b.ouvert_le));
  return e;
};
export async function lireElections(sb: SupabaseClient, sessions: string[]) {
  if (!sessions.length) return [];
  const { data, error } = await sb.from("elections_delegues").select(ELECTION).in("session_id", sessions).order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data as unknown as Election[]).map(ranger);
}
export async function lireElection(sb: SupabaseClient, id: string) {
  const { data, error } = await sb.from("elections_delegues").select(ELECTION).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Élection introuvable.");
  return ranger(data as unknown as Election);
}
export const tourDuMoment = (e: Election) => e.tours_delegues.filter((t) => !t.annule_le).at(-1) ?? null;
export const candidatsDe = (e: Election) => e.candidats_delegues.filter((c) => !c.retire_le);
/** Tours comptés, dans la forme attendue par `bilan`. */
export const toursComptes = (e: Election) => e.tours_delegues.filter((t) => !t.annule_le && t.resultats).map((t) => ({ numero: t.numero, choix: t.choix, resultats: t.resultats! }));
export const choixInitial = (e: Election): Choix => Object.fromEntries(LES_POSTES.map((p) => [p, candidatsDe(e).filter((c) => c.poste === p).map((c) => ({ id: c.apprenant_id, nom: nomComplet(c.apprenants) }))])) as Choix;

export async function elevesDe(sb: SupabaseClient, session: string): Promise<Eleve[]> {
  const { data, error } = await sb.from("session_apprenants").select("apprenants(id, nom, prenom, email)").eq("session_id", session);
  if (error) throw new Error(error.message);
  return data.map((x) => x.apprenants as unknown as Eleve).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}
export async function creneauxDe(sb: SupabaseClient, session: string): Promise<Creneau[]> {
  const { data, error } = await sb.from("seances").select("date, debut, fin").eq("session_id", session).order("date").order("debut");
  if (error) throw new Error(error.message);
  return data;
}

// ---------- Urne ----------
const cleDesCodes = (codes: [string, string], sel: Buffer) => scryptSync(codes.map((c) => c.trim()).join("\n"), sel, 32, { N: 2 ** 15, maxmem: 64 * 1024 * 1024 });
/** Deux clés neuves par tour. Celle qui ouvre les bulletins est enfermée sous les deux codes, qui ne sont gardés nulle part. */
export function creerUrne(codes: [string, string]) {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "der" }, privateKeyEncoding: { type: "pkcs8", format: "der" } });
  const sel = randomBytes(16), iv = randomBytes(12), c = createCipheriv("aes-256-gcm", cleDesCodes(codes, sel), iv), corps = Buffer.concat([c.update(privateKey), c.final()]);
  return { cle_publique: publicKey.toString("base64"), cle_privee: [sel, iv, c.getAuthTag(), corps].map((x) => x.toString("base64")).join(".") };
}
/** Null si l'un des deux codes est faux. Un bulletin illisible compte comme nul. */
export function ouvrirUrne(cle: string, codes: [string, string], urne: string[]): (Bulletin | null)[] | null {
  const [sel, iv, sceau, corps] = cle.split(".").map((x) => Buffer.from(x, "base64"));
  let der: Buffer;
  try { const d = createDecipheriv("aes-256-gcm", cleDesCodes(codes, sel), iv); d.setAuthTag(sceau); der = Buffer.concat([d.update(corps), d.final()]); } catch { return null; }
  const key = createPrivateKey({ key: der, format: "der", type: "pkcs8" });
  return urne.map((b) => {
    try { return lireBulletin(privateDecrypt({ key, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, Buffer.from(b, "base64")).toString("utf8")); } catch { return null; }
  });
}

// ---------- Mails ----------
export const lienVote = (jeton: string) => `${lienEspace(jeton)}/delegues`;
export function ecrireMail(type: TypeMail, e: Election, formation: string, prenom: string, lien: string) {
  const m = MAILS[type];
  return { sujet: m.sujet, texte: m.texte({ prenom, formation, lien, fin: enClair(e.candidatures_fin), vote: enClair(e.vote_prevu_le), resultat: phraseResultat(e.resultat) }) };
}
/** Mail qui a un sens maintenant, ou null. */
export function mailDuMoment(e: Election, maintenant = Date.now()): TypeMail | null {
  if (e.statut === "candidatures") return new Date(e.candidatures_fin).getTime() > maintenant ? "candidature" : null;
  if (e.statut === "vote") { const t = tourDuMoment(e); return !t || t.ferme_le ? null : t.numero === 1 ? "vote1" : "vote2"; }
  return e.statut === "terminee" || e.statut === "carence" ? "resultat" : null;
}
/** Un seul mail de chaque sorte par personne : on peut relancer l'envoi sans doublon. */
export async function envoyerAuxEleves(sb: SupabaseClient, e: Election, formation: string) {
  const type = mailDuMoment(e);
  if (!type) throw new Error("Aucun message à envoyer à cette étape.");
  const admin = supabaseAdmin(), faits = new Set(e.mails_delegues.filter((m) => m.type === type).map((m) => m.apprenant_id));
  const eleves = (await elevesDe(sb, e.session_id)).filter((a) => !faits.has(a.id)), avec = eleves.filter((a) => emailValide(a.email)), echecs: string[] = [];
  let envoyes = 0;
  const un = async (a: Eleve) => {
    const { jeton } = await garantirAcces(sb, "apprenant", a.id), lien = lienVote(jeton), m = ecrireMail(type, e, formation, nomComplet(a), lien);
    const cle = { election_id: e.id, apprenant_id: a.id, type };
    const { error } = await admin.from("mails_delegues").insert({ ...cle, destinataire: a.email, sujet: m.sujet, texte: m.texte.replaceAll(lien, "[lien personnel]") });
    if (error?.code === "23505") return; // parti dans un autre passage
    if (error) { echecs.push(nomComplet(a)); return; }
    try { await envoyerMail({ a: a.email!, ...m }); envoyes++; } catch (x) {
      console.error("Mail délégués :", (x as Error).message);
      await admin.from("mails_delegues").delete().match(cle);
      echecs.push(nomComplet(a));
    }
  };
  for (let i = 0; i < avec.length; i += 4) await Promise.all(avec.slice(i, i + 4).map(un));
  return { envoyes, echecs, sans: eleves.filter((a) => !emailValide(a.email)).map(nomComplet) };
}

// ---------- Procès-verbal ----------
export async function sessionDe(sb: SupabaseClient, id: string) {
  const { data } = await sb.from("sessions").select(COLONNES_SESSION).eq("id", id).maybeSingle();
  return data as unknown as SessionQ | null;
}
export const formationDe = (s: SessionQ) => infosSession(s).formation || s.intitule;

export async function procesVerbal(sb: SupabaseClient, e: Election) {
  const s = await sessionDe(sb, e.session_id);
  if (!s) throw new Error("Session introuvable.");
  const [creneaux, eleves, organisme] = await Promise.all([creneauxDe(sb, e.session_id), elevesDe(sb, e.session_id), organismeDe(sb, s)]);
  const { cfa } = reglages(organisme), carence = e.statut === "carence", tours = e.tours_delegues, premier = tours[0];
  const quand = new Date(premier?.ouvert_le ?? e.terminee_le ?? Date.now()).getTime(), o = obligation(creneaux, s.formations?.duree_heures ?? null, quand);
  const { data: votants, error } = tours.length ? await sb.from("votants_delegues").select("tour_id, vote_le").in("tour_id", tours.map((t) => t.id)) : { data: [], error: null };
  if (error) throw new Error(error.message);
  const scrutateurs = [...new Set(tours.filter((t) => !t.annule_le).map((t) => t.scrutateur_id))];
  const nomDe = async (id: string) => { const a = eleves.find((x) => x.id === id) ?? (await sb.from("apprenants").select("id, nom, prenom, email").eq("id", id).single()).data as Eleve; return a; };
  const lesScrutateurs = await Promise.all(scrutateurs.map(nomDe));

  const titre = carence ? "Procès-verbal de carence" : "Procès-verbal d'élection des délégués", d = await nouveauPapier(titre, cfa);
  d.grandTitre(titre, "Représentation des stagiaires et des apprentis, articles R.6352-9 à R.6352-14 du code du travail");
  d.article("1. La session");
  d.texte([["Formation : "], formationDe(s)]);
  d.texte([["Session : "], s.intitule]);
  d.texte([["Durée prévue : "], `${h(o.total)}. `, ["Élèves inscrits : "], String(eleves.length)]);
  d.article("2. L'organisation du vote");
  d.texte(["Appel à candidatures ouvert le ", [dateHeureFr(e.created_at)], ", clos le ", [dateHeureFr(e.candidatures_fin)], "."]);
  if (o.due && o.des && o.avant) d.texte(`Le vote devait se tenir entre la 20e heure de formation, atteinte le ${dateHeureFr(new Date(o.des).toISOString())}, et la 40e heure, atteinte le ${dateHeureFr(new Date(o.avant).toISOString())}, d'après le planning de la session.`);
  d.texte([carence && !premier ? "La carence est constatée le " : "Le vote s'est ouvert le ", [dateHeureFr(new Date(quand).toISOString())], `, après ${h(premier?.heures ?? heuresFaites(creneaux, quand))} de formation prévues au planning.`]);
  if (o.retard) d.texte([["Vote organisé après la 40e heure. "], `Motif : ${(e.motif_retard ?? "non renseigné").replace(/[.\s]*$/, "")}. Les dates de ce procès-verbal sont les dates réelles.`]);
  if (premier) d.texte("Vote en ligne pendant les heures de formation, avec le lien personnel de chaque élève. Bulletins chiffrés dans l'appareil de l'électeur, gardés sans nom, sans heure et sans ordre d'arrivée. Dépouillement après la fermeture, avec le code de la personne responsable du vote et celui du scrutateur.");
  d.article("3. Les candidatures");
  const cs = candidatsDe(e);
  if (cs.length) d.tableau(["Candidat", "Poste"], cs.map((c) => [{ t: nomComplet(c.apprenants) }, { t: POSTES[c.poste] }]), [3, 2], 20);
  else d.texte("Aucune candidature n'a été reçue dans le délai annoncé.");
  let n = 3;
  for (const t of tours) {
    const v = (votants ?? []).filter((x) => x.tour_id === t.id), aVote = v.filter((x) => x.vote_le).length, sc = lesScrutateurs.find((x) => x.id === t.scrutateur_id) ?? await nomDe(t.scrutateur_id);
    d.reserver(150);
    d.article(`${++n}. ${t.numero === 1 ? "Premier" : "Second"} tour${t.annule_le ? " (annulé)" : ""}`);
    d.texte(`Ouvert le ${dateHeureFr(t.ouvert_le)}${t.ferme_le ? `, fermé le ${dateHeureFr(t.ferme_le)}` : ""}. Responsable du vote : ${t.president}. Scrutateur : ${nomComplet(sc)}.`);
    if (t.annule_le) { d.texte(`Tour annulé le ${dateHeureFr(t.annule_le)}, sans dépouillement. Motif : ${t.annule_motif}`); continue; }
    d.texte([["Électeurs inscrits : "], `${v.length}. `, ["Votants : "], `${aVote}.`]);
    for (const p of LES_POSTES) {
      const r = t.resultats?.[p];
      if (!r) continue;
      d.reserver(60 + r.voix.length * 24); // le tableau d'un poste reste d'un seul tenant
      d.texte([[POSTES[p]], ` : ${r.exprimes} voix exprimée(s), ${r.blancs} blanc(s), ${r.nuls} nul(s).`]);
      d.tableau(["Candidat", "Voix"], r.voix.map((x) => [{ t: x.nom, gras: r.elu?.id === x.id }, { t: String(x.voix) }]), [3, 1], 20);
    }
  }
  d.reserver(110);
  d.article(`${++n}. Le résultat`);
  for (const p of LES_POSTES) {
    const r = e.resultat?.[p];
    d.texte(r?.id ? [[`${POSTES[p]} : ${r.nom}`], `, élu(e) au ${r.tour === 1 ? "premier" : "second"} tour${r.note ? `, ${r.note}` : ""}.`] : [[`${POSTES[p]} : `], `poste non pourvu${r?.note ? ` (${r.note})` : ""}.`]);
  }
  d.texte(carence ? "La représentation des stagiaires et des apprentis ne peut pas être assurée. Le présent procès-verbal de carence est établi." : "Les délégués sont élus pour la durée de la formation. Leur mandat prend fin s'ils quittent la formation.");
  d.texte(`Établi le ${dateHeureFr(new Date().toISOString())} (heure de Paris).`, { taille: 9 });
  return { octets: await d.doc.save(), titre: `${titre}, ${s.intitule}`, session: s, scrutateurs: lesScrutateurs };
}

/** Crée le procès-verbal dans Documents Qualiopi et le fait signer par le scrutateur puis la direction. */
export async function signerPv(sb: SupabaseClient, e: Election, par: string) {
  if (!["terminee", "carence"].includes(e.statut)) throw new Error("L'élection n'est pas terminée.");
  const admin = supabaseAdmin();
  if (e.document_id) {
    const { data } = await sb.from("documents_qualiopi").select("statut").eq("id", e.document_id).maybeSingle();
    if (data && data.statut !== "annule") throw new Error("Le procès-verbal existe déjà.");
  }
  const pv = await procesVerbal(sb, e), dir = await signataireDe(sb, pv.session);
  if (!dir.nom || !emailValide(dir.email)) throw new Error("Indiquez la personne qui signe pour l'organisme dans Documents Qualiopi, Réglages.");
  const signent = [...pv.scrutateurs.filter((a) => emailValide(a.email)).map((a) => ({ nom: nomComplet(a), email: a.email })), dir];
  const chemin = `qualiopi/depots/${crypto.randomUUID()}.pdf`;
  const { error: e1 } = await admin.storage.from("documents").upload(chemin, pv.octets, { contentType: "application/pdf" });
  if (e1) throw new Error(e1.message);
  const { data: d, error } = await sb.from("documents_qualiopi").insert({ modele: LIBRE, titre: pv.titre, indicateurs: [15], session_id: e.session_id, fichier: chemin, created_by: par }).select("id").single();
  if (error) throw new Error(error.message);
  const { data: lie } = await (e.document_id ? admin.from("elections_delegues").update({ document_id: d.id }).eq("id", e.id).eq("document_id", e.document_id) : admin.from("elections_delegues").update({ document_id: d.id }).eq("id", e.id).is("document_id", null)).select("id");
  if (!lie?.length) { await sb.from("documents_qualiopi").delete().eq("id", d.id); throw new Error("Le procès-verbal existe déjà."); }
  const { error: e2 } = await sb.from("participants_qualiopi").insert(signent.map((p, i) => ({ document_id: d.id, role: `membre${i + 1}`, ordre: i + 1, ...p })));
  if (e2) throw new Error(e2.message);
  return { id: d.id as string, ...await avancer(admin, d.id, { demande: true }) };
}
export { bilan };
