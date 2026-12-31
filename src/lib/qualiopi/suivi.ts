import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Donnees } from "@/data/alternance";
import { LIBRE, MODELES, REGLAGES_ORGANISME, REGLAGES_SESSION, nomRole, type Role } from "@/data/qualiopi";
import { sectionResultat, TESTS_FORMATION } from "@/data/tests";
import { lireCfa, type Organisme } from "../alternance/dossier";
import { ouvrirCircuit, rappelerSignatures } from "../circuit";
import { ajouterJours, aujourdhuiParis } from "../dates";
import { maintenantParis } from "../emargement";
import { dateFr, dateHeureFr } from "../format";
import type { PieceJointe } from "../mail";
import { archiver, archiverSigne, envoyerEtTracer, lirePieces } from "./archive";
import type { ReglagesMails } from "./calendrier";
import { aSignaler, moisFr, texteLiaison, texteNavette } from "./navette";
import { developper, emailValide, lireBlocs, nomFichier, remplissent, type Reponses, type Variables } from "./contenu";
import { ajouterPageSignatures, pdfDocument } from "./pdf";

export type Participant = { id: string; role: string; ordre: number; nom: string | null; email: string | null; jeton: string; reponses: Reponses; envoye_le: string | null; relances: number; recu_le: string | null; expire_le: string | null; erreur: string | null; updated_at: string };
type Entreprise = { id: string; nom: string; dirigeant: string | null };
type Formateur = { id: string; nom: string; email: string | null; siret: string | null; nda: string | null };
type OrganismeQ = Organisme & { qualiopi_infos: Donnees };
export type SessionQ = { id: string; intitule: string; date_debut: string | null; date_fin: string | null; lieu: string | null; distanciel: boolean; qualiopi_infos: Donnees; mails: ReglagesMails; examen_alerte: string | null; formations: { intitule: string; duree_heures: number | null; code_certification: string | null; objectifs: string | null; programme: string | null } | null; organismes: OrganismeQ | null; formateurs: Formateur | null };
export type DocumentQ = {
  id: string; modele: string | null; titre: string; indicateurs: number[]; bloc: number | null; joints: string[]; donnees: { stagiaires?: { id: string; nom: string }[]; suite?: string; inscription?: boolean; navette?: string; periode?: string }; statut: string; envoyer_le: string | null; erreur: string | null; groupe: string | null; fichier: string | null; empreinte: string | null;
  archive_le: string | null; expire_le: string | null; motif: string | null; created_by: string | null; created_at: string; updated_at: string; session_id: string | null;
  sessions: SessionQ | null; apprenants: { id: string; nom: string; prenom: string | null; email: string | null; entreprises: Entreprise | null } | null; formateurs: Formateur | null; entreprises: Entreprise | null;
  participants_qualiopi: Participant[]; pieces_qualiopi: { id: string; role: string; cle: string; nom: string; fichier: string; type: string }[];
};
const ORGA = "id, nom, siret, nda, uai, adresse, cfa, qualiopi_infos", FORM = "id, nom, email, siret, nda";
export const COLONNES_SESSION = `id, intitule, date_debut, date_fin, lieu, distanciel, qualiopi_infos, mails, examen_alerte, formations(intitule, duree_heures, code_certification, objectifs, programme), organismes(${ORGA}), formateurs(${FORM})`;
const COLONNES = `*, sessions(${COLONNES_SESSION}), apprenants(id, nom, prenom, email, entreprises(id, nom, dirigeant)), formateurs(${FORM}), entreprises(id, nom, dirigeant), participants_qualiopi(*), pieces_qualiopi(id, role, cle, nom, fichier, type)`;

export async function lireDocument(sb: SupabaseClient, id: string): Promise<DocumentQ | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await sb.from("documents_qualiopi").select(COLONNES).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const d = data as unknown as DocumentQ;
  d.participants_qualiopi.sort((a, b) => a.ordre - b.ordre);
  return d;
}
/** Organisme de la session ; sinon, le premier dont l'identité est remplie. */
export async function organismeDe(sb: SupabaseClient, s: SessionQ | null): Promise<OrganismeQ | null> {
  if (s?.organismes) return s.organismes;
  const { data } = await sb.from("organismes").select(ORGA).order("created_at").order("nom", { ascending: false });
  const l = (data ?? []) as unknown as OrganismeQ[];
  return l.find((o) => o.cfa?.siret || o.siret) ?? l.find((o) => /proprev/i.test(o.nom)) ?? l[0] ?? null;
}
export function reglages(o: OrganismeQ | null): { cfa: Donnees; infos: Donnees } {
  const { cfa } = lireCfa(o), i = o?.qualiopi_infos ?? {};
  return { cfa, infos: { signataire_nom: cfa.representant_nom ?? "", signataire_email: cfa.representant_email ?? "", contact_email: cfa.contact_email ?? "", ...i } };
}
export const nomApprenant = (a: { nom: string; prenom: string | null }) => [a.prenom, a.nom].filter(Boolean).join(" ");
export const infosSession = (s: SessionQ): Donnees => {
  const f = s.formations, rncp = f?.code_certification && !/^RS/i.test(f.code_certification) ? f.code_certification.replace(/\D/g, "") : "";
  return { formation: f?.intitule ?? s.intitule, rncp, heures: f?.duree_heures ? String(f.duree_heures) : "", objectifs: f?.objectifs ?? "", ...s.qualiopi_infos };
};

const LIBELLES: Record<string, string> = Object.fromEntries([
  ...[...REGLAGES_ORGANISME, ...REGLAGES_SESSION].map((r) => [r.k, r.l]),
  ["debut", "Début de la session"], ["fin", "Fin de la session"], ["lieu", "Lieu de la session"], ["siret", "SIRET de l'organisme"], ["nda", "Déclaration d'activité de l'organisme"], ["organisme_adresse", "Adresse de l'organisme"],
  ["signataire", "Personne qui signe pour l'organisme"], ["tribunal", "Tribunal compétent (Alternance > Identité du CFA)"], ["formateur", "Formateur"], ["formateur_siret", "SIRET du formateur"], ["formateur_nda", "Déclaration d'activité du formateur"], ["examen_date", "Date de l'examen"], ["examen_heure", "Heure de l'examen"], ["examen_lieu", "Lieu de l'examen"], ["bloc", "Bloc concerné"], ["apprenant", "Apprenant"], ["stagiaires", "Stagiaires inscrits dans la session"],
]);

/** Le document tel qu'il est maintenant : sections remplies, informations qui manquent. Null pour une pièce déposée. */
export async function contenu(sb: SupabaseClient, d: DocumentQ) {
  const m = d.modele ? MODELES[d.modele] : null, s = d.sessions, o = await organismeDe(sb, s), { cfa, infos } = reglages(o), is = s ? infosSession(s) : {};
  const blocs = lireBlocs(is.blocs, is.rncp), f = d.formateurs ?? s?.formateurs, qui = (r: string) => d.participants_qualiopi.find((p) => p.role === r)?.nom ?? "";
  const adresse = [[cfa.numero, cfa.voie].filter(Boolean).join(" "), cfa.complement, [cfa.cp, cfa.commune].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const v: Variables = {
    ...is, ...infos, ...(is.acces ? { acces: is.acces } : {}), rncp: is.rncp ?? "", formation: is.formation ? is.formation + (is.rncp ? ` (RNCP${is.rncp.replace(/\D/g, "")})` : "") : "",
    debut: s?.date_debut ? dateFr(s.date_debut) : "", fin: s?.date_fin ? dateFr(s.date_fin) : "", lieu: s ? s.lieu ?? (s.distanciel ? "à distance" : "") : "",
    examen_date: s?.mails.examen_date ? dateFr(s.mails.examen_date) : "", examen_heure: s?.mails.examen_heure ?? "", examen_lieu: s?.mails.examen_lieu ?? "",
    examen: is.examen || [s?.mails.examen_date && dateFr(s.mails.examen_date), s?.mails.examen_lieu].filter(Boolean).join(", "),
    apprenant: d.apprenants ? nomApprenant(d.apprenants) : qui("apprenant"), entreprise: d.apprenants?.entreprises?.nom ?? d.entreprises?.nom ?? "Non renseignée", tuteur: qui("entreprise") || "Non renseigné",
    formateur: f?.nom ?? qui("formateur"), formateur_siret: f?.siret ?? "", formateur_nda: f?.nda ?? "", periode: d.donnees.periode ?? moisFr(d.created_at), bloc: d.bloc ? blocs[d.bloc - 1]?.titre ?? "" : "",
    organisme: cfa.denomination ?? "", organisme_adresse: adresse, siret: cfa.siret ?? "", nda: cfa.nda ?? "", signataire: infos.signataire_nom, tribunal: cfa.tribunal ?? "",
  };
  const pied = [cfa.denomination, cfa.siret && `SIRET ${cfa.siret}`, cfa.nda && `Déclaration d'activité n° ${cfa.nda}`, d.titre, d.indicateurs.length ? `Qualiopi, indicateur${d.indicateurs.length > 1 ? "s" : ""} ${d.indicateurs.join(", ")}` : "", `Réf. ${d.id.slice(0, 8)}`].filter(Boolean).join(" · ");
  const x = m ? developper(m, v, blocs, d.bloc, d.donnees.stagiaires?.map((x) => x.nom)) : { sections: [], manques: [] };
  if (m?.siSignal) {
    if (sansSuite(d)) x.sections = x.sections.filter((y) => y.role !== "proprev");
    const recus = d.participants_qualiopi.filter((p) => p.role !== "proprev" && p.recu_le);
    // seulement quand tout le monde a répondu : le formulaire de l'un ne montre rien de l'autre
    if (recus.length && !attendus(d).length) x.sections.push({ titre: "Réponses reçues", blocs: [{ info: recus.map((p) => [p.nom ?? nomRole(p.role), `en ligne le ${dateHeureFr(p.recu_le)}, par le lien personnel envoyé à ${p.email ?? "une adresse non connue"}`]) }] });
  }
  // test de positionnement rendu : date réelle de la réponse et résultat, avant la lecture par l'équipe
  const rendu = d.participants_qualiopi.find((p) => p.role === "apprenant" && p.recu_le), fin = rendu && sectionResultat(d.modele, { reponses: rendu.reponses, email: rendu.email, recu: dateHeureFr(rendu.recu_le) });
  if (fin) x.sections.splice(x.sections.findIndex((y) => y.role === "proprev"), 0, fin as typeof x.sections[number]);
  return { modele: m, sections: x.sections, manques: x.manques.map((k) => LIBELLES[k] ?? k), pied };
}

/** Personnes qui signent, dans l'ordre. Le représentant légal ne signe que pour un mineur. */
export function signataires(d: DocumentQ): Participant[] {
  if (d.modele === LIBRE) return d.participants_qualiopi.filter((p) => p.role.startsWith("membre"));
  const m = MODELES[d.modele ?? ""], par = (r: string) => d.participants_qualiopi.find((p) => p.role === r);
  const mineur = par("apprenant")?.reponses.mineur === "Oui";
  const roles = (m?.signent ?? []).filter((r) => r !== "representant" || mineur);
  return [...(m?.membres ? d.participants_qualiopi.filter((p) => p.role.startsWith("membre")) : []), ...roles.map((r) => {
    if (r !== "representant") return par(r);
    const a = par("apprenant")!;
    return { ...a, id: "", role: r, nom: a.reponses.rl_nom ?? null, email: a.reponses.rl_email ?? null };
  }).filter((p): p is Participant => !!p)];
}
/** Personnes extérieures qui n'ont pas encore rempli leur partie. */
export function attendus(d: DocumentQ) {
  const m = MODELES[d.modele ?? ""];
  return m ? d.participants_qualiopi.filter((p) => p.role !== "proprev" && remplissent(m).includes(p.role as Role) && !p.recu_le) : [];
}
/** Fiche navette sans difficulté : tout le monde a répondu, personne ne demande de suite, elle s'archive seule. */
const sansSuite = (d: DocumentQ) => !!MODELES[d.modele ?? ""]?.siSignal && !attendus(d).length && !d.participants_qualiopi.some((p) => aSignaler(p.role, p.reponses).length);
export function interneAFaire(d: DocumentQ) {
  const m = MODELES[d.modele ?? ""];
  return !!m && !sansSuite(d) && remplissent(m).includes("proprev") && !d.participants_qualiopi.find((p) => p.role === "proprev")?.recu_le;
}

/** PDF du moment. Un document archivé se lit dans le stockage, pas ici. */
export async function rendre(sb: SupabaseClient, d: DocumentQ, vierge = false) {
  const { sections, pied } = await contenu(sb, d);
  return pdfDocument({
    titre: d.titre, pied, sections, vierge, pieces: d.pieces_qualiopi, reponses: Object.fromEntries(d.participants_qualiopi.map((p) => [p.role, p.reponses])),
    signataires: signataires(d).map((p) => ({ role: p.role, nom: p.nom ?? "" })),
  });
}

export const lienDocument = (jeton: string) => `${(process.env.APP_URL ?? "").replace(/\/$/, "")}/document/${jeton}`;

type Envoi = { d: DocumentQ; p: Participant };
/** Programme de la formation, joint aux documents d'inscription : il part le même jour que le contrat. */
async function programmeDe(admin: SupabaseClient, d: DocumentQ): Promise<PieceJointe[]> {
  if (!d.donnees.inscription) return [];
  const f = d.sessions?.formations, { data } = f?.programme ? await admin.storage.from("documents").download(f.programme) : { data: null };
  if (!f || !data) throw new Error("Le programme manque : déposez-le dans Formations et programmes, puis relancez l'envoi.");
  return [{ nom: `${nomFichier(`Programme ${f.intitule}`)}.pdf`, contenu: Buffer.from(await data.arrayBuffer()), type: "application/pdf" }];
}
const RAISONS: [(d: DocumentQ) => boolean, string, (f: string, l: Envoi[]) => string][] = [
  [(d) => d.modele === "navette", "Votre fiche navette", (_, l) => texteNavette(l[0].p.role, l[0].d.donnees.periode ?? moisFr(l[0].d.created_at), l.flatMap(({ d }) => (d.apprenants ? [nomApprenant(d.apprenants)] : [])))],
  [(d) => d.modele === "bilan_bloc", "Votre fiche de liaison", (_, l) => texteLiaison(l[0].p.role, l[0].d.bloc, l.flatMap(({ d }) => (d.apprenants ? [nomApprenant(d.apprenants)] : [])))],
  [(d) => !!d.donnees.inscription, "Votre inscription : programme et documents", (f) => `Votre inscription${f.replace(" pour ", " à ")} se prépare. Vous trouverez en pièces jointes le programme et les documents à lire avant de vous engager. Le contrat ou la convention à signer arrive dans un autre mail.`],
  [(d) => d.modele === "candidature", "Votre candidature : documents à remplir", (f) => `Merci pour votre candidature${f.replace(" pour ", " à ")}. Lisez les documents joints, puis remplissez ce qui suit : nous vous recontactons ensuite pour un entretien.`],
  [(d) => Object.hasOwn(TESTS_FORMATION, d.modele ?? ""), "Votre test de positionnement", (f) => `Pour adapter la formation${f.replace(" pour la formation", "")} à votre niveau, pouvez-vous répondre, s'il vous plaît, à un petit test en ligne ? Ce n'est pas un examen. Vous pouvez le faire sur votre téléphone : rien à imprimer, rien à signer, rien à scanner. Merci d'avance.`],
];
export const mailRemplir = (admin: SupabaseClient, d: DocumentQ, p: Participant, relance: boolean) => mailGroupe(admin, [{ d, p }], relance);
/** Un seul mail pour tous les documents qu'une même personne doit remplir le même jour. */
async function mailGroupe(admin: SupabaseClient, lot: Envoi[], relance: boolean) {
  const { d, p } = lot[0], m = MODELES[d.modele!], seul = lot.length === 1, formation = d.sessions ? infosSession(d.sessions).formation : "", pour = formation ? ` pour la formation « ${formation} »` : "";
  const cas = relance ? undefined : RAISONS.find(([si]) => lot.some((x) => si(x.d))), raison = cas?.[2](pour, lot.filter((x) => cas[0](x.d))), signe = lot.some((x) => MODELES[x.d.modele!].signent?.includes(x.p.role as Role));
  const demande = seul ? `${relance ? "Nous n'avons pas encore reçu votre réponse pour" : "Merci de remplir"} le document « ${m.nom} »${pour && !raison ? `,${pour}` : ""}.\n\nOuvrez ce lien personnel${m.minutes ? ` (environ ${m.minutes} minutes)` : ""} :\n${lienDocument(p.jeton)}`
    : `${relance ? "Nous n'avons pas encore reçu vos réponses pour ces documents" : "Merci de remplir ces documents"}${raison ? "" : pour}. Chacun a son lien personnel :\n\n${lot.map((x) => `- ${x.d.titre}${MODELES[x.d.modele!].minutes ? ` (environ ${MODELES[x.d.modele!].minutes} minutes)` : ""}\n${lienDocument(x.p.jeton)}`).join("\n\n")}`;
  const un = seul ? "Vous pouvez enregistrer et revenir plus tard avec le même lien." : "Vous pouvez enregistrer et revenir plus tard avec les mêmes liens.";
  await envoyerEtTracer(admin, lot.map((x) => x.d.id), { nom: p.nom, email: p.email! }, {
    sujet: cas ? `${cas[1]}${formation ? `, ${formation}` : ""}` : seul ? `${relance ? "Rappel : à" : "À"} remplir : ${d.titre}` : `${relance ? "Rappel : " : ""}${lot.length} documents à remplir${formation ? ` : ${formation}` : ""}`,
    texte: `Bonjour ${p.nom ?? ""},\n\n${raison ? `${raison}\n\n` : ""}${demande}\n\n${un}${signe ? " Vous pourrez ensuite signer en ligne." : ""} ${seul ? "Ce lien vous est propre : ne le transférez pas." : "Ces liens vous sont propres : ne les transférez pas."}\n\nBien cordialement,\nL'équipe Proprev Formation`,
    pieces: relance ? [] : [...(await Promise.all(lot.map((x) => programmeDe(admin, x.d)))).flat(), ...await lirePieces(admin, [...new Set(lot.flatMap((x) => x.d.joints))])],
  });
}
const parPersonne = (l: Envoi[]) => [...Map.groupBy(l, (x) => `${x.d.session_id}|${x.p.email!.toLowerCase()}`).values()];

export type Suite = { etat: "envoye" | "a_traiter" | "en_signature" | "archive"; jeton?: string; echec?: string | null };
/**
 * Fait avancer un document d'une étape : envoyer à remplir, puis faire signer, puis archiver.
 * `present` : la personne qui vient de répondre est devant son écran et peut signer tout de suite.
 * `differer` : le mail est gardé pour partir avec les autres de la même personne.
 * `demande` : l'équipe a cliqué. Sinon, un document qui a une partie interne l'attend toujours.
 */
export async function avancer(admin: SupabaseClient, id: string, o: { demande?: boolean; present?: Role; differer?: (x: Envoi) => void } = {}): Promise<Suite> {
  const d = await lireDocument(admin, id);
  if (!d) throw new Error("Document introuvable.");
  if (["archive", "annule", "en_signature"].includes(d.statut)) return { etat: d.statut === "en_signature" ? "en_signature" : "archive" };
  const { manques } = await contenu(admin, d);
  if (manques.length) throw new Error(`Informations à compléter dans les réglages : ${manques.join(", ")}.`);
  const recoivent: string[] = MODELES[d.modele ?? ""]?.remise ?? [], destinataires = d.participants_qualiopi.filter((p) => recoivent.includes(p.role)), destinataire = destinataires[0];
  if (recoivent.length && !destinataires.some((p) => emailValide(p.email))) throw new Error(`Adresse e-mail à compléter : ${destinataire?.nom || "destinataire du document"}.`);
  const maj = (v: object) => admin.from("documents_qualiopi").update({ updated_at: new Date().toISOString(), ...v }).eq("id", id);

  // une difficulté signalée n'attend pas la réponse de l'autre personne
  const parle = o.present && MODELES[d.modele ?? ""]?.siSignal ? d.participants_qualiopi.find((p) => p.role === o.present) : null;
  if (parle && aSignaler(parle.role, parle.reponses).length) await tacheUnique(admin, `Fiche navette, ${d.donnees.periode ?? moisFr(d.created_at)} : appeler ${parle.nom ?? nomRole(parle.role)}${parle.role === "entreprise" && d.apprenants ? ` au sujet de ${nomApprenant(d.apprenants)}` : ""}`, 7);

  const attente = attendus(d);
  if (attente.length) {
    const sans = attente.filter((p) => !emailValide(p.email));
    if (sans.length) throw new Error(`Adresse e-mail à compléter : ${sans.map((p) => p.nom || nomRole(p.role)).join(", ")}.`);
    await maj({ statut: "envoye", erreur: null });
    const echecs: string[] = [];
    for (const p of attente.filter((x) => !x.envoye_le)) {
      const maintenant = new Date();
      // on réserve l'envoi : deux passages ne l'envoient pas deux fois
      const { data: pris } = await admin.from("participants_qualiopi").update({ envoye_le: maintenant.toISOString(), expire_le: new Date(maintenant.getTime() + 60 * 864e5).toISOString(), erreur: null }).eq("id", p.id).is("envoye_le", null).select("id");
      if (!pris?.length) continue;
      if (o.differer) { o.differer({ d, p }); continue; }
      try { await mailRemplir(admin, d, p, false); } catch (e) {
        const erreur = (e as Error).message.slice(0, 300);
        await admin.from("participants_qualiopi").update({ erreur }).eq("id", p.id);
        echecs.push(`${p.nom ?? p.email} : mail non parti (${erreur})`);
      }
    }
    return { etat: "envoye", echec: echecs.join("\n") || null };
  }
  if (interneAFaire(d)) { await maj({ statut: "a_traiter" }); return { etat: "a_traiter" }; }

  const signent = signataires(d), premier = signent[0];
  if (!signent.length) {
    const octets = d.modele === LIBRE ? await lireFichier(admin, d.fichier!) : (await rendre(admin, d)).octets;
    await archiver(admin, id, octets);
    return { etat: "archive" };
  }
  // sans partie interne, celui qui a rempli signe dans la foulée ; sinon l'équipe relit avant de faire signer
  const direct = !!o.present && premier.role === o.present;
  if (!o.demande && !direct) { await maj({ statut: "a_traiter" }); return { etat: "a_traiter" }; }
  const sans = signent.filter((p) => !emailValide(p.email) || !p.nom);
  if (sans.length) throw new Error(`Nom et adresse e-mail à compléter pour signer : ${sans.map((p) => p.nom || p.email || nomRole(p.role)).join(", ")}.`);

  const groupe = crypto.randomUUID();
  const { data: pris } = await admin.from("documents_qualiopi").update({ statut: "en_signature", groupe, erreur: null, updated_at: new Date().toISOString() }).eq("id", id).in("statut", ["brouillon", "programme", "envoye", "a_traiter"]).select("id");
  if (!pris?.length) return { etat: "en_signature" };
  try {
    // relu après la réservation : les réponses sont maintenant figées
    const fige = (await lireDocument(admin, id))!;
    const { octets, zones } = d.modele === LIBRE ? await ajouterPageSignatures(await lireFichier(admin, d.fichier!), d.titre, signent.map((p) => ({ role: p.role, nom: p.nom! }))) : await rendre(admin, fige);
    const r = await ouvrirCircuit({ titre: d.titre, octets, dossier: "qualiopi", groupe, dossierId: null, par: d.created_by, sansMail: direct, signataires: signent.map((p, i) => ({ nom: p.nom!, email: p.email!, zone: zones[i] })) });
    return { etat: "en_signature", jeton: r.jeton, echec: r.echec && `Le mail n'est pas parti (${r.echec}). Copiez le lien ci-dessous.` };
  } catch (e) {
    await maj({ statut: "a_traiter", groupe: null });
    throw e;
  }
}
/** Tâche pour l'équipe, créée une seule fois. Le titre ne dit jamais pourquoi : toute l'équipe voit les tâches. */
export async function tacheUnique(admin: SupabaseClient, titre: string, jours: number) {
  const { data, error } = await admin.from("taches").select("id").eq("titre", titre).limit(1);
  if (error) throw new Error(error.message);
  if (data.length) return false;
  const { error: e } = await admin.from("taches").insert({ titre, echeance: ajouterJours(aujourdhuiParis(), jours), priorite: 1 });
  if (e) throw new Error(e.message);
  return true;
}
async function lireFichier(admin: SupabaseClient, chemin: string) {
  const { data } = await admin.storage.from("documents").download(chemin);
  if (!data) throw new Error("Le fichier est introuvable.");
  return new Uint8Array(await data.arrayBuffer());
}

type Creneau = { date: string; debut: string; fin: string };
/** Un avis de fin part quand la dernière demi-journée est finie, l'évaluation du formateur quand elle commence. Le reste part le matin. */
export function cEstLHeure(modele: string | null, seances: Creneau[], { jour, minutes }: { jour: string; minutes: number }, examen?: string) {
  const p = MODELES[modele ?? ""]?.parcours, derniere = [...seances].sort((a, b) => (a.date + a.debut).localeCompare(b.date + b.debut)).at(-1);
  if (p?.base !== "fin" || p.jours > 0 || !derniere) return true;
  if (modele === "avis_fin" && examen && examen <= derniere.date) return true; // demandé avant l'examen, pas après
  const [h, m] = (modele === "acquis" ? derniere.debut : derniere.fin).split(":").map(Number);
  return jour > derniere.date || (jour === derniere.date && minutes >= h * 60 + m);
}

/** Envois programmés, puis rappels tous les 3 jours, quatre au plus, en journée et hors week-end. Appelé avec les mails programmés. */
export async function passageQualiopi(admin: SupabaseClient, maintenant = new Date()) {
  const heure = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", hourCycle: "h23" }).format(maintenant));
  const jour = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Paris", weekday: "short" }).format(maintenant);
  if (heure < 8 || heure >= 19) return { envoyes: 0, rappels: 0 };
  let envoyes = 0, rappels = 0;
  const { data: prets, error } = await admin.from("documents_qualiopi").select("id, modele, apprenant_id, sessions(mails, seances(date, debut, fin))").eq("statut", "programme").lte("envoyer_le", aujourdhuiParis()).order("envoyer_le").order("apprenant_id").limit(60);
  if (error) throw new Error(error.message);
  const present = maintenantParis(maintenant);
  const mursTous = (prets ?? []).filter((d) => { const s = d.sessions as unknown as { mails: ReglagesMails; seances: Creneau[] } | null; return cEstLHeure(d.modele, s?.seances ?? [], present, s?.mails.examen_date); });
  // quinze par passage, sans couper en deux les documents d'une même personne
  const murs = mursTous.filter((d, i) => i < 15 || (d.apprenant_id && mursTous.slice(0, 15).some((x) => x.apprenant_id === d.apprenant_id))), lots: Envoi[] = [];
  for (const { id } of murs) {
    try {
      const r = await avancer(admin, id, { demande: true, differer: (x) => lots.push(x) });
      if (r.echec) await admin.from("documents_qualiopi").update({ erreur: r.echec.slice(0, 500) }).eq("id", id);
      envoyes++;
    } catch (e) { // sort de la file pour ne pas bloquer les suivants ; l'écran montre pourquoi
      await admin.from("documents_qualiopi").update({ statut: "a_traiter", erreur: (e as Error).message.slice(0, 500) }).eq("id", id).eq("statut", "programme");
    }
  }
  for (const lot of parPersonne(lots)) {
    try { await mailGroupe(admin, lot, false); } catch (e) {
      const erreur = (e as Error).message.slice(0, 300);
      await admin.from("participants_qualiopi").update({ erreur }).in("id", lot.map((x) => x.p.id));
      await admin.from("documents_qualiopi").update({ erreur: `${lot[0].p.nom ?? lot[0].p.email} : mail non parti (${erreur})` }).in("id", lot.map((x) => x.d.id));
    }
  }
  const { data: circuits } = await admin.from("documents_qualiopi").select("id, groupe").eq("statut", "en_signature").not("groupe", "is", null).limit(300);
  // signé par tous mais pas encore archivé (panne au moment de ranger le fichier) : on reprend
  if (circuits?.length) {
    const { data: s } = await admin.from("signatures").select("groupe, statut, ordre, fichier_signe").in("groupe", circuits.map((c) => c.groupe)).order("ordre");
    for (const { id, groupe } of circuits) {
      const l = (s ?? []).filter((x) => x.groupe === groupe);
      if (!l.length || l.some((x) => x.statut !== "signe")) continue;
      try { await archiverSigne(admin, groupe, await lireFichier(admin, l.at(-1)!.fichier_signe)); } catch (e) { await admin.from("documents_qualiopi").update({ erreur: `Archivage à reprendre : ${(e as Error).message}`.slice(0, 500) }).eq("id", id); }
    }
  }
  if (jour === "Sat" || jour === "Sun") return { envoyes, rappels };

  const seuil = new Date(maintenant.getTime() - 72 * 36e5).toISOString(), libre = `derniere_relance.is.null,derniere_relance.lt.${seuil}`;
  const { data: p } = await admin.from("participants_qualiopi").select("id, document_id, relances, documents_qualiopi!inner(statut, modele, sessions(date_debut))").eq("documents_qualiopi.statut", "envoye")
    .is("recu_le", null).lt("envoye_le", seuil).lt("relances", 4).gt("expire_le", maintenant.toISOString()).or(libre).order("envoye_le", { ascending: false }).limit(200);
  // candidature et positionnement ne servent qu'avant la formation : plus de rappel une fois qu'elle a commencé
  const utiles = (p ?? []).filter((x) => {
    const { modele, sessions } = x.documents_qualiopi as unknown as { modele: string | null; sessions: { date_debut: string | null } | null };
    return !((modele?.startsWith("positionnement") || modele === "candidature" || modele === "prerequis_fpa") && sessions?.date_debut && sessions.date_debut <= present.jour);
  }).slice(0, 15);
  const rappelsLots: Envoi[] = [];
  for (const x of utiles) {
    const { data: pris } = await admin.from("participants_qualiopi").update({ relances: x.relances + 1, derniere_relance: maintenant.toISOString() }).eq("id", x.id).eq("relances", x.relances).is("recu_le", null).select("id");
    const d = pris?.length ? await lireDocument(admin, x.document_id) : null, qui = d && attendus(d).find((y) => y.id === x.id);
    if (!d || !qui) continue;
    if (emailValide(qui.email)) rappelsLots.push({ d, p: qui });
  }
  for (const lot of parPersonne(rappelsLots)) {
    let erreur: string | null = null;
    try { await mailGroupe(admin, lot, true); rappels++; } catch (e) { erreur = (e as Error).message.slice(0, 300); }
    await admin.from("participants_qualiopi").update({ erreur }).in("id", lot.map((x) => x.p.id));
  }
  if (circuits?.length) rappels += await rappelerSignatures(admin, circuits.map((c) => c.groupe), maintenant);
  return { envoyes, rappels };
}
