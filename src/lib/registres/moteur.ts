import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { REGISTRES, type Registre } from "@/data/registres";
import { ajouterJours, aujourdhuiParis } from "../dates";
import { estPresent, horaire, maintenantParis, nomComplet } from "../emargement";
import { dateFr, dateHeureFr } from "../format";
import { envoyerMail } from "../mail";
import { emailValide } from "../qualiopi/contenu";
import { contactEntreprise, type Personne } from "../qualiopi/parcours";
import { defEtape, echeance, episodes, etapesDepart, jourParis, REPETITION, type EtapeR } from "./regles";

export type Fiche = {
  id: string; registre: Registre; reference: string; source: string; session_id: string | null; apprenant_id: string | null; ecarte: "titulaire" | "suppleant" | null; ecarte_id: string | null; recu_le: string; nom: string | null; email: string | null;
  donnees: Record<string, string>; seances: string[]; niveau: number; a_verifier: boolean; jeton: string; accord: "accord" | "desaccord" | null; accord_le: string | null; clos_le: string | null; created_at: string;
  etapes_registre: EtapeR[]; sessions?: { intitule: string } | null;
};
export type Envoi = { id: string; cle: string; statut: string; nom: string | null; destinataire: string; sujet: string; texte: string; erreur: string | null; quand: string };
export const COLONNES_FICHE = "*, etapes_registre(*), sessions(intitule)";
const site = () => (process.env.APP_URL ?? "").replace(/\/$/, "");
export const lienSuivi = (jeton: string) => `${site()}/suivi/${jeton}`;
export const lienParler = () => `${site()}/parler`;
const FIN = "\n\nBien cordialement,\nL'équipe Proprev Formation";

export async function lireFiche(sb: SupabaseClient, id: string): Promise<Fiche | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await sb.from("fiches_registre").select(COLONNES_FICHE).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data as unknown as Fiche | null;
}

type Nouvelle = { registre: Registre; source: Fiche["source"]; recu?: Date; cle?: string; session?: string | null; apprenant?: string | null; ecarte?: Fiche["ecarte"]; nom?: string | null; email?: string | null; donnees: Record<string, string>; seances?: string[]; niveau?: number; aVerifier?: boolean; employeur?: boolean };
/** Ouvre une fiche avec ses étapes et leurs dates limites. */
export async function ouvrirFiche(sb: SupabaseClient, o: Nouvelle): Promise<Fiche> {
  const recu = o.recu ?? new Date();
  const { data, error } = await sb.from("fiches_registre").insert({
    registre: o.registre, source: o.source, reference: "", recu_le: recu.toISOString(), cle: o.cle ?? null, session_id: o.session ?? null, apprenant_id: o.apprenant ?? null, ecarte: o.ecarte ?? null,
    nom: o.nom ?? null, email: o.email ?? null, donnees: o.donnees, seances: o.seances ?? [], niveau: o.niveau ?? 1, a_verifier: o.aVerifier ?? false,
  }).select("id").single();
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  await poserEtapes(sb, data.id, etapesDepart(o.registre, recu, { niveau: o.niveau, employeur: o.employeur }));
  return (await lireFiche(sb, data.id))!;
}
/** Une étape déjà posée n'est pas posée deux fois. */
export async function poserEtapes(sb: SupabaseClient, fiche: string, l: { etape: string; rang: number; echeance: string | null }[]) {
  if (!l.length) return;
  const { error } = await sb.from("etapes_registre").upsert(l.map((e) => ({ fiche_id: fiche, ...e })), { onConflict: "fiche_id,etape,rang", ignoreDuplicates: true });
  if (error) throw new Error(error.message);
}
/** Étape faite par le Cockpit : son nom est écrit tel quel, jamais celui d'une personne. */
async function faireSeul(admin: SupabaseClient, fiche: string, etape: string, reponses: Record<string, string>) {
  await admin.from("etapes_registre").update({ fait_le: new Date().toISOString(), fait_par: "Cockpit, envoi automatique", reponses }).eq("fiche_id", fiche).eq("etape", etape).is("fait_le", null);
}

/** Envoie un message une seule fois et en garde la copie. Renvoie null s'il est parti ou déjà parti, sinon la raison. */
export async function envoyer(admin: SupabaseClient, fiche: string, cle: string, a: Personne, sujet: string, texte: string): Promise<string | null> {
  if (!emailValide(a.email)) return "Adresse e-mail à compléter.";
  // le lien personnel n'est pas gardé dans la preuve
  const ligne = { fiche_id: fiche, cle, nom: a.nom, destinataire: a.email!, sujet, texte: texte.replace(/https?:\/\/\S+\/suivi\/[0-9a-f]{48}/g, "[lien personnel]"), statut: "envoi", erreur: null, quand: new Date().toISOString() };
  const { data: neuf, error } = await admin.from("envois_registre").insert(ligne).select("id").maybeSingle();
  let id = neuf?.id as string | undefined;
  if (error) {
    if (error.code !== "23505") return error.message;
    // un envoi raté peut être repris, un envoi parti jamais
    const { data: repris } = await admin.from("envois_registre").update(ligne).eq("fiche_id", fiche).eq("cle", cle).eq("statut", "erreur").select("id");
    if (!repris?.length) return null;
    id = repris[0].id;
  }
  try {
    await envoyerMail({ a: a.email!, sujet, texte });
    await admin.from("envois_registre").update({ statut: "envoye" }).eq("id", id!);
    return null;
  } catch (e) {
    const erreur = (e as Error).message.slice(0, 300);
    await admin.from("envois_registre").update({ statut: "erreur", erreur }).eq("id", id!);
    return `Le mail n'est pas parti : ${erreur}`;
  }
}

// ---------- Responsables ----------
type Responsables = Partial<Record<string, { id: string; nom: string; email: string }>>;
export async function lireResponsables(sb: SupabaseClient): Promise<Responsables> {
  const { data, error } = await sb.from("responsables_registre").select("role, profils(id, nom, email, actif)");
  if (error) throw new Error(error.message);
  return Object.fromEntries((data ?? []).flatMap((x) => { const p = x.profils as unknown as { id: string; nom: string; email: string; actif: boolean } | null; return p?.actif ? [[x.role, p]] : []; }));
}
/** Qui prévenir : le titulaire, sinon le suppléant. Une personne mise en cause n'est jamais prévenue. */
export function destinataire(r: Responsables, f: Pick<Fiche, "registre" | "ecarte_id">) {
  if (!REGISTRES[f.registre].confidentiel) return r.suivi;
  return [r[f.registre], r[`${f.registre}_suppleant`]].find((p) => p && p.id !== f.ecarte_id);
}
/** Aucun détail dans le mail : ni nom, ni faits. */
export async function prevenirResponsable(admin: SupabaseClient, f: Fiche) {
  const p = destinataire(await lireResponsables(admin), f), d = REGISTRES[f.registre];
  if (!p) return;
  try { await envoyerMail({ a: p.email, sujet: `${d.confidentiel ? "Confidentiel : " : ""}${d.un.toLowerCase()} à traiter (${f.reference})`, texte: `Bonjour ${p.nom},\n\nUne nouvelle fiche vous attend dans le Cockpit : ${d.un.toLowerCase()}, référence ${f.reference}, reçue le ${dateHeureFr(f.recu_le)}.\n\nOuvrez-la pour voir les étapes et leurs délais :\n${site()}/registres/${f.id}\n\nLe Cockpit` });
    // les étapes du jour viennent d'être annoncées : prochaine alerte seulement en cas de retard
    await admin.from("etapes_registre").update({ alerte_le: new Date().toISOString() }).eq("fiche_id", f.id).is("fait_le", null).lte("echeance", new Date(Date.now() + 36 * 36e5).toISOString());
  } catch (e) { console.error("Registre, alerte non partie :", (e as Error).message); }
}

/** La personne a répondu à la solution proposée : le responsable du registre le sait tout de suite. */
export async function prevenirReponse(admin: SupabaseClient, f: Fiche, accord: boolean) {
  const p = destinataire(await lireResponsables(admin), f);
  if (!p) return;
  try { await envoyerMail({ a: p.email, sujet: `${f.reference} : la solution ${accord ? "convient" : "ne convient pas"}`, texte: `Bonjour ${p.nom},\n\nLa personne a répondu à propos de la réclamation ${f.reference} : la solution ${accord ? "lui convient. Vous pouvez clôturer la fiche" : "ne lui convient pas. Lisez sa réponse et reprenez contact avec elle"}.\n\n${site()}/registres/${f.id}\n\nLe Cockpit` }); } catch (e) { console.error("Registre, alerte non partie :", (e as Error).message); }
}

/** Accusé de réception d'une demande faite en ligne. L'étape est faite seulement si le mail est vraiment parti. */
export async function accuser(admin: SupabaseClient, f: Fiche) {
  if (!emailValide(f.email)) return "Adresse e-mail à compléter.";
  const reclamation = f.registre === "reclamation";
  const r = await envoyer(admin, f.id, "accuse", { nom: f.nom, email: f.email }, `Votre ${reclamation ? "réclamation" : "demande de médiation"} est bien reçue (${f.reference})`,
    `Bonjour ${f.nom ?? ""},\n\nNous avons bien reçu votre ${reclamation ? "réclamation" : "demande de médiation"} le ${dateHeureFr(f.recu_le)}. Sa référence est ${f.reference}.\n\n${reclamation ? `Nous l'étudions et nous vous répondons par écrit sous 10 jours ouvrés, au plus tard le ${dateFr(jourParis(new Date(echeance(new Date(f.recu_le), { ouvres: 10 })!)))}.\n\nVous pouvez suivre votre demande ici :\n${lienSuivi(f.jeton)}\n\nCe lien vous est propre : ne le transférez pas.` : "Le médiateur vous contacte sous 5 jours ouvrés pour vous écouter, seul à seul."}${FIN}`);
  // en médiation, le médiateur doit encore dire si la demande convient
  if (!r && reclamation) await faireSeul(admin, f.id, "accuse", { moyen: "Mail" });
  return r;
}
export const texteReponse = (f: Fiche, reponse: string) => ({
  sujet: `Réponse à votre réclamation (${f.reference})`,
  texte: `Bonjour ${f.nom ?? ""},\n\nVoici notre réponse à votre réclamation ${f.reference} :\n\n${reponse}\n\nCette solution vous convient-elle ? Dites-le nous en un clic :\n${lienSuivi(f.jeton)}\n\nSi vous n'êtes pas d'accord, vous pouvez saisir la direction de Proprev Formation en répondant à ce mail. Pour un litige sur un contrat d'apprentissage, vous pouvez aussi saisir le médiateur de l'apprentissage de la chambre consulaire.${FIN}`,
});

// ---------- Absences ----------
type S = { id: string; session_id: string; date: string; debut: string; fin: string };
async function creneaux(admin: SupabaseClient, ids: string[]) {
  const { data } = ids.length ? await admin.from("seances").select("id, session_id, date, debut, fin").in("id", ids).order("debut") : { data: [] };
  return (data ?? []) as S[];
}
/** Prévient l'apprenant et son employeur. L'employeur n'apprend que la date : jamais le motif. */
export async function messagesAbsence(admin: SupabaseClient, f: Fiche, quoi: ("relance" | "employeur")[] = ["relance", "employeur"]) {
  const attendues = (k: string) => f.etapes_registre.some((e) => e.etape === k && !e.fait_le), l = await creneaux(admin, f.seances), jour = l[0]?.date ?? f.donnees.date ?? jourParis(new Date(f.recu_le)), echecs: string[] = [];
  const quand = `${dateFr(jour)}${l.length ? ` (${l.map(horaire).join(" et ")})` : ""}`, formation = f.sessions?.intitule ?? "votre formation";
  const { data: a } = f.apprenant_id ? await admin.from("apprenants").select("id, nom, prenom, email, entreprise_id, entreprises(nom)").eq("id", f.apprenant_id).maybeSingle() : { data: null };
  if (quoi.includes("relance") && attendues("relance")) {
    const r = await envoyer(admin, f.id, "relance", { nom: f.nom, email: a?.email ?? f.email }, `Votre absence du ${dateFr(jour)}`,
      `Bonjour ${f.nom ?? ""},\n\nVous n'avez pas été compté présent en formation le ${quand}, « ${formation} ».\n\nNous espérons que tout va bien. Pouvez-vous nous dire ce qui s'est passé et joindre votre justificatif, s'il vous plaît ? Cela prend une minute :\n${lienSuivi(f.jeton)}\n\nSi c'est une erreur, dites-le sur la même page. Si vous rencontrez une difficulté, répondez à ce mail : nous sommes là pour vous aider.\n\nCe lien vous est propre : ne le transférez pas.${FIN}`);
    if (r) echecs.push(`Apprenant : ${r}`); else await faireSeul(admin, f.id, "relance", { moyen: "Mail" });
  }
  if (quoi.includes("employeur") && attendues("employeur")) {
    const c = a?.entreprise_id ? await contactEntreprise(admin, a.id, a.entreprise_id) : { nom: null, email: null };
    const r = await envoyer(admin, f.id, "employeur", c, `Absence en formation le ${dateFr(jour)}`,
      `Bonjour ${c.nom ?? ""},\n\nNous vous informons que ${f.nom ?? "votre salarié"} n'a pas été compté présent en formation le ${quand}, « ${formation} ».\n\nNous lui avons demandé un justificatif. Si vous avez une information utile, ou si une difficulté se présente en entreprise, répondez simplement à ce mail.${FIN}`);
    if (r) echecs.push(`Employeur : ${r}`); else await faireSeul(admin, f.id, "employeur", { moyen: "Mail", qui: [c.nom, c.email].filter(Boolean).join(", ") });
  }
  return echecs;
}
const POUR_RIEN = ["Absence justifiée", "Erreur : la personne était présente"];
/** Signal qui se répète : l'entretien est demandé sous une semaine. */
async function repetition(admin: SupabaseClient, f: Fiche, jour: string) {
  if (f.niveau > 1 || !f.apprenant_id) return;
  const { data } = await admin.from("fiches_registre").select("donnees, a_verifier, etapes_registre(etape, reponses, fait_le)").eq("registre", "absence").eq("apprenant_id", f.apprenant_id);
  const jours = ((data ?? []) as unknown as Fiche[]).filter((x) => !x.a_verifier && x.donnees.prevenu !== "Oui" && /Absence|Retard/.test(x.donnees.signal ?? "") && !x.etapes_registre.some((e) => e.etape === "conclusion" && POUR_RIEN.includes(e.reponses.resultat)))
    .map((x) => x.donnees.date).filter((d) => d > ajouterJours(jour, -REPETITION.jours) && d <= jour);
  if (episodes(jours) >= REPETITION.episodes) await monterNiveau(admin, f, 2);
}
/** Ajoute les étapes d'un niveau de réponse. On ne redescend pas : la fiche garde ce qui a été décidé. */
export async function monterNiveau(sb: SupabaseClient, f: Fiche, niveau: number) {
  const depart = new Date(), employeur = f.etapes_registre.some((e) => e.etape === "employeur");
  // un point de la semaine déjà en cours suffit
  const l = etapesDepart("absence", depart, { niveau, employeur }).filter((e) => e.etape !== "conclusion" && !(e.etape === "point" && f.etapes_registre.some((x) => x.etape === "point")));
  await poserEtapes(sb, f.id, l);
  const { error } = await sb.from("fiches_registre").update({ niveau }).eq("id", f.id).lt("niveau", niveau);
  if (error) throw new Error(error.message);
}

/** Lit les demi-journées clôturées : une personne sans présence confirmée par le formateur a une fiche. Une signature non confirmée attend l'avis de l'équipe. */
async function absencesDuJour(admin: SupabaseClient) {
  const jour = aujourdhuiParis(), n = { fiches: 0 };
  const { data, error } = await admin.from("seances").select("id, session_id, date, debut, fin, sessions!inner(absences_depuis)").not("cloturee_le", "is", null).is("absences_vues_le", null).not("sessions.absences_depuis", "is", null).gte("date", ajouterJours(jour, -31)).order("date").order("debut").limit(40);
  if (error) throw new Error(error.message);
  for (const s of data as unknown as (S & { sessions: { absences_depuis: string } })[]) {
    // d'avant le lancement : marquée lue, sans rien créer
    if (s.date < s.sessions.absences_depuis) { await admin.from("seances").update({ absences_vues_le: new Date().toISOString() }).eq("id", s.id); continue; }
    const [{ data: ins, error: e1 }, { data: em, error: e2 }] = await Promise.all([
      admin.from("session_apprenants").select("created_at, apprenants(id, nom, prenom, email, entreprise_id, etat_dossier)").eq("session_id", s.session_id),
      admin.from("emargements").select("apprenant_id, confirme_le").eq("seance_id", s.id).is("annule_le", null).not("apprenant_id", "is", null),
    ]);
    if (e1 || e2) throw new Error((e1 ?? e2)!.message);
    for (const x of ins) {
      const a = x.apprenants as unknown as { id: string; nom: string; prenom: string | null; email: string | null; entreprise_id: string | null; etat_dossier: string }, signe = em.find((e) => e.apprenant_id === a.id);
      if ((signe && estPresent(signe)) || a.etat_dossier === "Abandon" || jourParis(new Date(x.created_at)) > s.date) continue;
      const cle = `${s.session_id}:${a.id}:${s.date}`, { data: deja } = await admin.from("fiches_registre").select(COLONNES_FICHE).eq("cle", cle).maybeSingle();
      let f = deja as unknown as Fiche | null;
      if (f) { if (!f.seances.includes(s.id) && !f.clos_le) await admin.from("fiches_registre").update({ seances: [...f.seances, s.id], ...(signe ? {} : { a_verifier: false }) }).eq("id", f.id); continue; }
      try {
        f = await ouvrirFiche(admin, { registre: "absence", source: "emargement", cle, session: s.session_id, apprenant: a.id, nom: nomComplet(a), email: a.email, seances: [s.id], aVerifier: !!signe, employeur: !!a.entreprise_id, donnees: { signal: "Absence", date: s.date, prevenu: "Non", ...(signe ? { faits: "A signé, mais le formateur n'a pas confirmé sa présence." } : {}) } });
        n.fiches++;
        await repetition(admin, f, s.date);
      } catch (e) { if ((e as { code?: string }).code !== "23505") throw e; } // créée au même instant
    }
    await admin.from("seances").update({ absences_vues_le: new Date().toISOString() }).eq("id", s.id);
  }
  return n;
}

/** Ferme la fiche quand sa dernière étape est faite. */
export async function fermer(sb: SupabaseClient, fiche: string) {
  const { error } = await sb.from("fiches_registre").update({ clos_le: new Date().toISOString() }).eq("id", fiche).is("clos_le", null);
  if (error) throw new Error(error.message);
}
/** Panne entre la dernière étape et la fermeture : on termine. */
async function reprendreClotures(admin: SupabaseClient) {
  for (const [r, d] of Object.entries(REGISTRES)) {
    const { data } = await admin.from("etapes_registre").select("fiche_id, fiches_registre!inner(registre, clos_le)").eq("fiches_registre.registre", r).is("fiches_registre.clos_le", null).eq("etape", d.etapes.find((e) => e.cloture)!.k).not("fait_le", "is", null).limit(20);
    for (const x of data ?? []) await fermer(admin, x.fiche_id).catch((e: Error) => console.error("Registre, clôture :", e.message));
  }
}

/** Appelé toutes les 5 minutes : absences du jour, messages, puis alertes de délai aux responsables. */
export async function passageRegistres(admin: SupabaseClient, maintenant = new Date()) {
  await reprendreClotures(admin);
  const { fiches } = await absencesDuJour(admin), { minutes, jour } = maintenantParis(maintenant), r = { fiches, messages: 0, alertes: 0, echecs: 0 };
  if (minutes < 8 * 60 || minutes >= 20 * 60) return r;
  // un message n'a de sens que tout de suite : après trois jours, c'est à l'équipe d'appeler
  const { data: l, error } = await admin.from("fiches_registre").select(COLONNES_FICHE).eq("registre", "absence").eq("source", "emargement").eq("a_verifier", false).is("clos_le", null).gte("recu_le", new Date(maintenant.getTime() - 3 * 864e5).toISOString()).limit(200);
  if (error) throw new Error(error.message);
  const actives = new Set(((await admin.from("sessions").select("id").not("absences_depuis", "is", null)).data ?? []).map((s) => s.id));
  for (const f of l as unknown as Fiche[]) {
    // une demi-journée clôturée tard, plus de trois jours après : pas de message
    if (!f.session_id || !actives.has(f.session_id) || f.donnees.date < ajouterJours(jour, -3)) continue;
    const { data: partis } = await admin.from("envois_registre").select("cle").eq("fiche_id", f.id), reste = (["relance", "employeur"] as const).filter((k) => !partis?.some((x) => x.cle === k) && f.etapes_registre.some((e) => e.etape === k && !e.fait_le));
    if (!reste.length) continue;
    const echecs = await messagesAbsence(admin, f, reste);
    r.messages += reste.length - echecs.length; r.echecs += echecs.length;
  }
  r.alertes = await alerter(admin, maintenant, jour);
  return r;
}

/** Un seul mail par responsable et par passage : ce qui finit dans la journée, puis ce qui est en retard, rappelé tous les trois jours (chaque jour pour un signalement). */
async function alerter(admin: SupabaseClient, maintenant: Date, jour: string) {
  const finJour = new Date(echeance(maintenant, { jour: true })!).getTime(), { data, error } = await admin.from("etapes_registre").select("id, etape, echeance, alerte_le, fiches_registre!inner(id, registre, reference, ecarte_id, clos_le)")
    .is("fait_le", null).is("fiches_registre.clos_le", null).lte("echeance", new Date(finJour + 864e5).toISOString()).order("echeance").limit(500);
  if (error) throw new Error(error.message);
  type L = { id: string; etape: string; echeance: string; alerte_le: string | null; fiches_registre: Pick<Fiche, "id" | "registre" | "reference" | "ecarte_id"> };
  const resp = await lireResponsables(admin), weekend = [0, 6].includes(new Date(`${jour}T00:00:00Z`).getUTCDay()), lots = new Map<string, L[]>();
  for (const e of data as unknown as L[]) {
    const f = e.fiches_registre, reste = new Date(e.echeance).getTime() - maintenant.getTime(), depuis = e.alerte_le ? maintenant.getTime() - new Date(e.alerte_le).getTime() : Infinity;
    if (weekend && f.registre !== "signalement") continue;
    const du = !e.alerte_le || (reste < 0 && (new Date(e.alerte_le) < new Date(e.echeance) || depuis > (f.registre === "signalement" ? 1 : 3) * 864e5));
    const p = du && destinataire(resp, f);
    if (p) lots.set(p.id, [...(lots.get(p.id) ?? []), e]);
  }
  let n = 0;
  for (const [id, l] of lots) {
    const p = Object.values(resp).find((x) => x?.id === id)!;
    // réservé avant l'envoi : deux passages n'alertent pas deux fois
    const reserver = (ids: string[]) => admin.from("etapes_registre").update({ alerte_le: maintenant.toISOString() }).in("id", ids), limite = new Date(maintenant.getTime() - 6e4).toISOString();
    // deux demandes : un filtre « ou » sur une modification est appliqué après coup par l'API, et ne renvoie rien
    const prises = await Promise.all([reserver(l.filter((e) => !e.alerte_le).map((e) => e.id)).is("alerte_le", null).select("id"), reserver(l.filter((e) => e.alerte_le).map((e) => e.id)).lt("alerte_le", limite).select("id")]);
    const e1 = prises.find((x) => x.error)?.error, pris = prises.flatMap((x) => x.data ?? []);
    if (e1) throw new Error(e1.message);
    if (!pris.length) continue;
    const lignes = l.map((e) => `- ${new Date(e.echeance) < maintenant ? "EN RETARD, " : ""}${e.fiches_registre.reference} : ${defEtape(e.fiches_registre.registre, e.etape)?.l ?? e.etape}, avant le ${dateHeureFr(e.echeance)}\n  ${site()}/registres/${e.fiches_registre.id}`);
    try { await envoyerMail({ a: p.email, sujet: `Registres : ${l.length} étape(s) à faire`, texte: `Bonjour ${p.nom},\n\nCes étapes arrivent à leur date limite :\n\n${lignes.join("\n")}\n\nLe Cockpit` }); n++; } catch (e) {
      console.error("Registres, alerte non partie :", (e as Error).message);
      await admin.from("etapes_registre").update({ alerte_le: null }).in("id", pris.map((x) => x.id));
    }
  }
  return n;
}
