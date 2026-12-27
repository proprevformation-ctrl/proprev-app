import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PDFDocument } from "pdf-lib";
import { client } from "@/data/pdc";
import { REGLAGES_ORGANISME } from "@/data/qualiopi";
import { circuitAccord, circuits, signe } from "../alternance/dossier";
import { lireSeance } from "../acces";
import { rappelerSignatures } from "../circuit";
import { aujourdhuiParis } from "../dates";
import { demanderSignatures } from "../demandes";
import { aConfirmer, cleEmargement, emargementsSeance, figerSeance, maintenantParis, personnesSeance } from "../emargement";
import { envoyerMail, type PieceJointe } from "../mail";
import { COLONNES_PDC, lireOrganisme, lireProgramme, parOrdre, stagiairesFormes, type Demande, type Fin } from "../pdc/demande";
import { heuresEmargees, lireSession, seancesFeuille } from "../pdc/emargement";
import { dateFr } from "../format";
import { emettreFacture, proposerFactures, type FactureDossier, type Proposition } from "../pdc/facturer";
import { feuillePdc } from "../pdc/fin";
import { aCorriger, demanderAccord, demanderFin, heuresPrevues, memesSeances, ouvrirSession } from "../pdc/operations";
import { horaires, lieu, prix } from "../pdc/regles";
import { lirePieces } from "../qualiopi/archive";
import { emailValide, nomFichier } from "../qualiopi/contenu";
import { programmer } from "../qualiopi/parcours";
import { COLONNES_SESSION, organismeDe, reglages, type SessionQ } from "../qualiopi/suivi";
import { aFacturer, accordOk, arrete, avantDebut, depotPortail, envoi, envoisAvant, envoisFin, estReglement, etapes, factureManuelle, facturesFaites, ficheAcquis, finNotee, finSignee, incoherences, inscrits, passee, resultat, terminee, toutClos, type DocumentS, type EnvoiS, type Faits, type SignatureS, type Suite } from "./etapes";

const ESSAIS_MAX = 5;

/** Tout ce qu'il faut savoir d'un dossier pour décider de la suite. Null si le dossier n'a pas de demande. */
export async function lireFaits(sb: SupabaseClient, dossierId: string): Promise<Faits | null> {
  const { data, error } = await sb.from("demandes_pdc").select(COLONNES_PDC).eq("dossier_id", dossierId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const x = data as unknown as Demande, sid = x.dossiers.session_id;
  const lire = async <T>(q: PromiseLike<{ data: unknown; error: { message: string } | null }>) => { const r = await q; if (r.error) throw new Error(r.error.message); return r.data as T; };
  const [organisme, suite, signatures, session, docs, envois, factures] = await Promise.all([
    x.dossiers.organismes ? lire<SessionQ["organismes"]>(sb.from("organismes").select("*").eq("id", x.dossiers.organismes.id).single()) : organismeDe(sb, null),
    lire<Suite | null>(sb.from("suites").select("*").eq("dossier_id", dossierId).maybeSingle()),
    lire<SignatureS[]>(sb.from("signatures").select("id, titre, statut, groupe, ordre, signataire_nom, signataire_email, expire_le, signe_le, zone, fichier_signe").eq("dossier_id", dossierId).order("created_at", { ascending: false }).order("ordre")),
    lireSession(sb, sid),
    sid ? lire<DocumentS[]>(sb.from("documents_qualiopi").select("id, modele, titre, statut, envoyer_le, erreur, apprenant_id, donnees, participants_qualiopi(role, reponses, recu_le)").eq("session_id", sid).in("modele", ["convocation", "acquis", "positionnement", "positionnement_court", "avis_fin", "avis_entreprise", "avis_formateur", "avis_froid"]).neq("statut", "annule")) : Promise.resolve([]),
    lire<EnvoiS[]>(sb.from("envois_suite").select("*").eq("dossier_id", dossierId).order("quand")),
    lire<FactureDossier[]>(sb.from("factures").select("*").eq("dossier_id", dossierId).order("created_at")),
  ]);
  const infos = reglages(organisme).infos;
  const [joints, prevu] = await Promise.all([
    suite?.joints.length ? lire<Faits["joints"]>(sb.from("documents_qualiopi").select("id, titre").in("id", suite.joints).eq("statut", "archive")) : [],
    session || !suite ? null : suite.formateur_id ? lire<{ nom: string } | null>(sb.from("formateurs").select("nom").eq("id", suite.formateur_id).maybeSingle()) : suite.session_id ? lire<{ formateurs: { nom: string } | null } | null>(sb.from("sessions").select("formateurs(nom)").eq("id", suite.session_id).maybeSingle()).then((s) => s?.formateurs ?? null) : null,
  ]);
  return {
    reglages: REGLAGES_ORGANISME.filter((r) => ["ref_peda", "ref_admin", "ref_handicap", ...(x.donnees.lieu === "centre" ? ["acces"] : [])].includes(r.k) && !infos[r.k]).map((r) => r.l),
    suite, x, signatures, session, docs, envois, factures, memesDates: !session || memesSeances(session.seances, x.donnees),
    bloquants: x.dossiers.statut === "a_preparer" ? aCorriger(x, aujourdhuiParis()) : [], propositions: proposerFactures(x), representant: lireOrganisme(x.dossiers.organismes).organisme.representant_email ?? "", joints, formateur: session?.formateurs?.nom ?? prevu?.nom ?? null, maintenant: maintenantParis(),
  };
}

// ---------- Envois : chacun une seule fois, avec sa preuve ----------
type Courrier = { nom: string; email: string; sujet: string; texte: string; pieces: PieceJointe[] };
/** La ligne réserve l'envoi avant qu'il parte : deux passages n'écrivent pas deux fois. Un échec est repris au bout d'une heure, cinq fois au plus. */
export async function envoyerUneFois(admin: SupabaseClient, dossierId: string, cle: string, preparer: () => Promise<Courrier>, forcer = false): Promise<boolean> {
  const maintenant = new Date().toISOString();
  const { data: neuf, error } = await admin.from("envois_suite").insert({ dossier_id: dossierId, cle }).select("id").maybeSingle();
  if (error && error.code !== "23505") throw new Error(error.message);
  let id = neuf?.id as string | undefined;
  if (!id) {
    const { data: e } = await admin.from("envois_suite").select("id, statut, essais, quand").eq("dossier_id", dossierId).eq("cle", cle).single();
    if (!e || e.statut === "envoye" || e.statut === "fait") return !!e;
    if (!forcer && (e.statut === "envoi" || e.essais >= ESSAIS_MAX || Date.now() - new Date(e.quand).getTime() < 36e5)) return false;
    const { data: pris } = await admin.from("envois_suite").update({ statut: "envoi", essais: e.essais + 1, quand: maintenant }).eq("id", e.id).eq("essais", e.essais).eq("statut", e.statut).select("id");
    if (!pris?.length) return false;
    id = e.id as string;
  }
  let m: Courrier | null = null;
  try {
    m = await preparer();
    await envoyerMail({ a: m.email, sujet: m.sujet, texte: m.texte, pieces: m.pieces });
  } catch (e) {
    await admin.from("envois_suite").update({ statut: "erreur", erreur: (e as Error).message.slice(0, 300), ...(m ? { nom: m.nom, destinataire: m.email } : {}) }).eq("id", id);
    return false;
  }
  const { error: e2 } = await admin.from("envois_suite").update({ statut: "envoye", erreur: null, nom: m.nom, destinataire: m.email, sujet: m.sujet, texte: m.texte, pieces: m.pieces.map((p) => p.nom), quand: new Date().toISOString() }).eq("id", id);
  if (e2) console.error("Preuve d'envoi non enregistrée :", e2.message);
  return true;
}
const bonjour = (nom: string, t: string) => `Bonjour ${nom},\n\n${t}\n\nPour toute question, répondez simplement à ce mail.\n\nBien cordialement,\nL'équipe Proprev Formation`;
const pdf = (nom: string, o: Uint8Array): PieceJointe => ({ nom: `${nomFichier(nom)}.pdf`, contenu: Buffer.from(o), type: "application/pdf" });
async function telecharger(admin: SupabaseClient, chemin: string | null | undefined) {
  const { data } = chemin ? await admin.storage.from("documents").download(chemin) : { data: null };
  if (!data) throw new Error("Un document signé est introuvable.");
  return new Uint8Array(await data.arrayBuffer());
}

/** Page d'une seule personne dans un document signé pour tout le groupe, avec le certificat de signature : elle ne voit pas les autres. */
export async function extraire(octets: Uint8Array, zones: { page: number }[], rang: number) {
  const src = await PDFDocument.load(octets), doc = await PDFDocument.create(), debut = rang ? zones[rang - 1].page + 1 : 0;
  const pages = [...Array(zones[rang].page - debut + 1).keys()].map((i) => debut + i), preuves = src.getPageIndices().filter((i) => i > zones.at(-1)!.page);
  (await doc.copyPages(src, [...pages, ...preuves])).forEach((p) => doc.addPage(p));
  doc.setTitle(src.getTitle() ?? "");
  return doc.save();
}

/** Feuille d'émargement avec les signatures, certificats et attestations signés. */
export async function justificatifs(admin: SupabaseClient, f: Faits) {
  const { x } = f, d = x.donnees, dernier = (doc: "certificats" | "attestations") => circuits(f.signatures, doc)!.toSorted((a, b) => a.ordre - b.ordre).at(-1)!;
  const [c, a] = [dernier("certificats"), dernier("attestations")], [certificats, attestations] = await Promise.all([telecharger(admin, c.fichier_signe), telecharger(admin, a.fichier_signe)]);
  // signé sur papier : la feuille du Cockpit serait vide, on ne l'envoie pas comme preuve
  const signee = f.session?.seances.some((s) => s.emargements.some((e) => e.apprenant_id));
  const emargement = signee ? await feuillePdc(d, parOrdre(x.salaries_pdc), lireOrganisme(x.dossiers.organismes).organisme, await seancesFeuille(f.session!)) : null;
  return { certificats, attestations, emargement, zonesC: [c.zone].flat() as { page: number }[], zonesA: [a.zone].flat() as { page: number }[] };
}

/** Ce que la loi demande de donner au stagiaire avant son inscription définitive : article L.6353-8 du code du travail. */
async function envoyerAvant(admin: SupabaseClient, f: Faits, cle: string, forcer = false) {
  const { x } = f, d = x.donnees, cible = envoisAvant(f).find((e) => e.cle === cle), particulier = client(d) === "particulier";
  if (!cible || !emailValide(cible.email)) return false;
  return envoyerUneFois(admin, x.dossier_id, cle, async () => {
    // document refait : la personne a déjà reçu une première version
    const dejaInforme = f.envois.some((e) => e.cle !== cle && e.cle.startsWith("avant:") && e.cle.endsWith(cible.apprenant) && e.statut === "envoye");
    const [programme, joints] = await Promise.all([lireProgramme(x), lirePieces(admin, f.joints.map((y) => y.id))]), une = (t?: string) => (t ?? "").replace(/\s*\r?\n\s*/g, ", ").trim();
    const infos = [
      `Dates : ${d.debut === d.fin ? `le ${dateFr(d.debut)}` : `du ${dateFr(d.debut)} au ${dateFr(d.fin)}`}, ${d.heures} heures${d.dates ? ` (${une(d.dates)})` : ""}`, `Horaires : ${horaires(d)}`, `Lieu : ${lieu(d)}`,
      `Formateur : ${f.formateur ?? "son nom vous sera donné avec la convocation"}`,
      `Évaluation : ${une(d.evaluation) || "questionnaire à l'entrée et en fin de formation, puis attestation avec vos résultats"}`,
      particulier ? "Votre contact : répondez à ce mail" : `Votre contact chez ${d.denomination} : ${[d.signataire_nom, d.courriel || d.signataire_email, d.telephone].filter(Boolean).join(", ")}`,
    ];
    return { nom: cible.nom, email: cible.email!, sujet: `${dejaInforme ? "Mise à jour, votre" : "Votre"} formation : ${d.intitule}`, pieces: [...(programme ? [pdf(`Programme ${d.intitule}`, programme)] : []), ...joints],
      texte: bonjour(cible.nom, `${particulier ? "Votre contrat de formation vous est envoyé à signer dans un autre mail. Avant de vous engager, voici" : `${d.denomination} prévoit de vous inscrire à la formation « ${d.intitule} ». Voici`} ce qu'il faut savoir.\n\n${infos.map((t) => `- ${t}`).join("\n")}\n\nObjectifs :\n${(d.objectifs ?? "").split(/\r?\n/).filter((t) => t.trim()).map((t) => `- ${t.trim().replace(/^[-•*]\s*/, "")}`).join("\n")}${programme ? "\n\nLe programme est en pièce jointe." : `\n\nProgramme :\n${d.contenu ?? ""}`}${f.joints.some((y) => estReglement(y.titre)) ? " Le règlement intérieur aussi : merci de le lire." : ""}\n\nSi vous êtes en situation de handicap ou si vous avez un besoin particulier, dites-le-nous dès maintenant pour que nous préparions votre accueil. Votre convocation arrivera avant le début.`) };
  }, forcer);
}

async function envoyerFin(admin: SupabaseClient, f: Faits, cle: string, forcer = false) {
  const { x } = f, d = x.donnees, cible = envoisFin(f).find((e) => e.cle === cle);
  if (!cible || !emailValide(cible.email)) return false;
  return envoyerUneFois(admin, x.dossier_id, cle, async () => {
    const j = await justificatifs(admin, f), feuille = j.emargement ? [pdf(`Emargement ${d.denomination}`, j.emargement)] : [], nom = cible.nom, email = cible.email!, titre = `« ${d.intitule} »`;
    if (cle === "fin:entreprise") {
      const rembourse = client(d) === "opco" && d.subrogation !== "oui" ? `\n\nPour votre remboursement, déposez ces documents et notre facture sur votre espace ${d.opco}.` : "";
      return { nom, email, sujet: `Fin de formation : ${d.intitule}`, pieces: [...feuille, pdf(`Certificats de realisation ${d.denomination}`, j.certificats), pdf(`Attestations de formation ${d.denomination}`, j.attestations)],
        texte: bonjour(nom, `La formation ${titre} est terminée. Vous trouverez en pièces jointes ${feuille.length ? "la feuille d'émargement, " : ""}les certificats de réalisation et les attestations de formation.${rembourse}`) };
    }
    if (cle === "fin:financeur") return { nom, email, sujet: `Justificatifs de réalisation, dossier n° ${x.dossiers.numero_financeur ?? "à préciser"}`, pieces: [...feuille, pdf(`Certificats de realisation ${d.denomination}`, j.certificats)],
      texte: bonjour(nom, `Voici les justificatifs de la formation ${titre} pour la société ${d.denomination} (SIRET ${d.siret}), dossier n° ${x.dossiers.numero_financeur ?? "à préciser"} : ${feuille.length ? "feuille d'émargement et " : ""}certificats de réalisation.`) };
    const rang = stagiairesFormes(parOrdre(x.salaries_pdc)).findIndex((s) => cle === `fin:stagiaire:${s.apprenant_id}`);
    return { nom, email, sujet: `Votre attestation de formation : ${d.intitule}`, pieces: [pdf(`Attestation de formation ${nom}`, await extraire(j.attestations, j.zonesA, rang)), pdf(`Certificat de realisation ${nom}`, await extraire(j.certificats, j.zonesC, rang)), ...(client(d) === "particulier" ? feuille : [])],
      texte: bonjour(nom, `Merci d'avoir suivi la formation ${titre}. Vous trouverez en pièces jointes votre attestation de formation et votre certificat de réalisation. Gardez-les : ils prouvent les compétences travaillées.`) };
  }, forcer);
}

/** Envoie une facture déjà créée, puis note la date d'envoi. */
export async function envoyerFacture(admin: SupabaseClient, f: Faits, fac: FactureDossier, forcer = false) {
  const d = f.x.donnees, email = fac.cle === "opco" ? f.suite?.financeur_email : d.signataire_email || d.courriel, nom = fac.cle === "opco" ? d.opco : d.signataire_nom || d.denomination;
  if (!emailValide(email) || !fac.fichier) return false;
  const ok = await envoyerUneFois(admin, f.x.dossier_id, `facture:${fac.cle}`, async () => ({
    nom, email: email!, sujet: `Facture ${fac.numero} : ${d.intitule}`, pieces: [pdf(`Facture ${fac.numero}`, await telecharger(admin, fac.fichier))],
    texte: bonjour(nom, `Vous trouverez en pièce jointe la facture ${fac.numero} pour la formation « ${d.intitule} »${fac.cle === "opco" ? `, dossier n° ${f.x.dossiers.numero_financeur}` : ""}. Les coordonnées bancaires et la date limite de paiement y sont indiquées.`),
  }), forcer);
  if (ok) await admin.from("factures").update({ envoyee_le: new Date().toISOString() }).eq("id", fac.id).is("envoyee_le", null);
  return ok;
}
/** Renvoie un mail qui n'est pas parti, à la demande d'une personne. */
export async function renvoyer(admin: SupabaseClient, dossierId: string, cle: string) {
  const f = await lireFaits(admin, dossierId);
  if (!f) return false;
  if (cle.startsWith("avant:")) return envoyerAvant(admin, f, cle, true);
  if (cle.startsWith("fin:")) return finSignee(f) && envoyerFin(admin, f, cle, true);
  const fac = facturesFaites(f).find((x) => `facture:${x.cle}` === cle);
  return !!fac && envoyerFacture(admin, f, fac, true);
}

export async function facturer(sb: SupabaseClient, admin: SupabaseClient, f: Faits, p: Proposition, par: string | null) {
  const fac = await emettreFacture(sb, f.x, p);
  await admin.from("journal").insert({ qui: par, objet: "facture", objet_id: fac.id, action: "création", details: { numero: fac.numero, dossier: f.x.dossier_id, automatique: !par } });
  await envoyerFacture(admin, f, fac);
  const apres = await lireFaits(admin, f.x.dossier_id);
  if (apres && !aFacturer(apres).length) await admin.from("dossiers").update({ statut: "facture", updated_at: new Date().toISOString() }).eq("id", f.x.dossier_id).in("statut", ["accorde", "realise"]);
  return fac;
}

// ---------- Une étape à la fois ----------
type Action = { nom: string; faire: () => Promise<unknown> };
/** Ce que l'enchaînement peut faire tout de suite, dans l'ordre. Rien si tout attend une personne ou une date. */
function prochaines(admin: SupabaseClient, f: Faits): Action[] {
  const { x, suite, session } = f, d = x.donnees, par = suite!.created_by, id = x.dossier_id, l: Action[] = [], accord = circuitAccord(f.signatures);
  const maj = async (statut: string, de: string[], plus = {}) => {
    const { error } = await admin.from("dossiers").update({ statut, ...plus, updated_at: new Date().toISOString() }).eq("id", id).in("statut", de);
    if (error) throw new Error(error.message);
  };
  const ajouter = (nom: string, faire: Action["faire"]) => l.push({ nom, faire });

  // même jour que le document à signer, jamais après le début
  const informer = () => { if (avantDebut(f)) for (const e of envoisAvant(f)) if (e.email && !["envoye", "fait"].includes(envoi(f, e.cle)?.statut ?? "")) ajouter(e.cle, () => envoyerAvant(admin, f, e.cle)); };

  if (x.dossiers.statut === "a_preparer") {
    if (!accord && !f.bloquants.length) ajouter("accord", async () => {
      // réservé : un double passage n'envoie pas deux conventions
      const { error } = await admin.from("envois_suite").insert({ dossier_id: id, cle: "accord" });
      if (error) { if (error.code === "23505") return; throw new Error(error.message); }
      try {
        const r = await demanderAccord(x, par);
        await admin.from("envois_suite").update({ statut: "fait", nom: r.signataire, sujet: "Demande de signature", quand: new Date().toISOString() }).eq("dossier_id", id).eq("cle", "accord");
        if (r.echec) throw new Error(`Le document est créé, mais le mail n'est pas parti (${r.echec}). Copiez le lien de signature dans la demande.`);
      } catch (e) {
        await admin.from("envois_suite").delete().eq("dossier_id", id).eq("cle", "accord").eq("statut", "envoi");
        throw e;
      }
    });
    // sans OPCO, la signature des deux parties vaut accord
    if (signe(accord) && client(d) !== "opco") ajouter("accepte", () => maj("accorde", ["a_preparer"], { montant_accorde: prix(d, x.salaries_pdc.length)?.total ?? null }));
    informer();
    return l;
  }
  informer();
  if (!accordOk(f)) return l;

  if (!inscrits(f) && (suite!.formateur_id || suite!.session_id || session) && !finNotee(f)) { ajouter("session", () => ouvrirSession(admin, x, { formateur: suite!.formateur_id, demandeMail: true, existante: suite!.session_id })); return l; }
  if (session && inscrits(f) && !f.reglages.length) ajouter("parcours", async () => {
    const { data, error } = await admin.from("sessions").select(COLONNES_SESSION).eq("id", session.id).single();
    if (error) throw new Error(error.message);
    await programmer(admin, par, data as unknown as SessionQ, { suite: { dossier: id, stagiaires: x.salaries_pdc.map((s) => s.apprenant_id), joints: suite!.joints } });
  });
  for (const s of session?.seances ?? []) {
    if (s.cloturee_le || !passee(s, f.maintenant)) continue;
    ajouter(`seance:${s.id}`, async () => {
      const detail = await lireSeance(s.id);
      if (!detail) return;
      const [{ toutes, formateur }, signes] = await Promise.all([personnesSeance(admin, detail), emargementsSeance(admin, s.id)]), faits = new Set(signes.map(cleEmargement));
      if (formateur && toutes.every((p) => faits.has(p.cle)) && !signes.some(aConfirmer)) {
        const r = await figerSeance(admin, s.id, "Clôture automatique : tout le monde a signé, présences confirmées");
        if (r) await admin.from("journal").insert({ qui: null, objet: "seance", objet_id: s.id, action: "séance clôturée", details: { par: "enchaînement automatique", ...r } });
      } else if (s.date === f.maintenant.jour) { // un seul rappel, le jour même : après minuit le lien ne sert plus
        const { error } = await admin.from("envois_suite").insert({ dossier_id: id, cle: `seance:${s.id}`, statut: "fait", sujet: "Rappel d'émargement" });
        if (!error) await demanderSignatures(detail, true);
      }
    });
  }

  if (!finNotee(f) && toutClos(f) && f.memesDates && ficheAcquis(f) && !incoherences(f).length) {
    const doc = ficheAcquis(f)!, le = f.maintenant.jour, fins: [string, Fin][] = [];
    for (const s of x.salaries_pdc) {
      const r = resultat(doc, s.apprenant_id), heures = Math.min(heuresEmargees(session, s.apprenant_id) ?? 0, heuresPrevues(d));
      if (r) fins.push([s.id, { heures, resultat: r === "absent" ? "" : r, le }]);
    }
    if (fins.length === x.salaries_pdc.length) ajouter("fin", async () => {
      for (const [sid, fin] of fins) { const { error } = await admin.from("salaries_pdc").update({ fin }).eq("id", sid).is("fin", null); if (error) throw new Error(error.message); }
      await admin.from("journal").insert({ qui: null, objet: "demande PDC", objet_id: x.id, action: "fin de formation notée", details: { source: "émargement et fiche du formateur" } });
    });
  }
  if (finNotee(f) && (terminee(f) || (d.fin ?? "9999") <= f.maintenant.jour) && stagiairesFormes(x.salaries_pdc).length && !(circuits(f.signatures, "certificats") && circuits(f.signatures, "attestations"))) ajouter("documents", async () => {
    // les documents portent la date du jour où ils partent en signature, jamais une date plus ancienne
    const { data: relu, error } = await admin.from("signatures").select("titre, statut, groupe").eq("dossier_id", id);
    if (error) throw new Error(error.message);
    const jour = aujourdhuiParis();
    if (!circuits(relu, "certificats") && !circuits(relu, "attestations")) for (const s of x.salaries_pdc) if (s.fin && s.fin.le !== jour) { s.fin = { ...s.fin, le: jour }; await admin.from("salaries_pdc").update({ fin: s.fin }).eq("id", s.id); }
    const r = await demanderFin(x, relu, par);
    if (r.echec) throw new Error(`Les documents sont créés, mais le mail n'est pas parti (${r.echec}). Copiez les liens dans la demande.`);
  });

  if (finSignee(f)) {
    if (x.dossiers.statut === "accorde") ajouter("realise", () => maj("realise", ["accorde"]));
    for (const e of envoisFin(f)) if (e.email && !["envoye", "fait"].includes(envoi(f, e.cle)?.statut ?? "")) ajouter(e.cle, () => envoyerFin(admin, f, e.cle));
    if (suite!.facture === "auto" && !factureManuelle(f) && !f.propositions.manques.length && !f.propositions.alertes.length) for (const p of aFacturer(f)) ajouter(`facturer:${p.cle}`, () => facturer(admin, admin, f, p, null));
    for (const y of facturesFaites(f)) if (y.cle && y.fichier && !y.envoyee_le && !(y.cle === "opco" && depotPortail(f))) ajouter(`envoyer:${y.cle}`, () => envoyerFacture(admin, f, y));
  }
  return l;
}

/** Fait avancer un dossier aussi loin que possible. Un seul passage à la fois. */
export async function avancerSuite(admin: SupabaseClient, dossierId: string) {
  const maintenant = new Date();
  const { data: s } = await admin.from("suites").select("verrou").eq("dossier_id", dossierId).eq("actif", true).is("terminee_le", null).maybeSingle();
  if (!s || (s.verrou && maintenant.getTime() - new Date(s.verrou).getTime() < 10 * 6e4)) return { actions: [] as string[], erreur: null };
  // le verrou n'est pris que s'il n'a pas changé depuis la lecture : deux passages simultanés ne se croisent pas
  const q = admin.from("suites").update({ verrou: maintenant.toISOString(), passe_le: maintenant.toISOString() }).eq("dossier_id", dossierId).eq("actif", true);
  const { data: pris, error } = await (s.verrou ? q.eq("verrou", s.verrou) : q.is("verrou", null)).select("dossier_id");
  if (error) throw new Error(error.message);
  if (!pris.length) return { actions: [] as string[], erreur: null };
  const faites: string[] = [];
  let erreur: string | null = null;
  try {
    for (let tour = 0; tour < 25; tour++) {
      const f = await lireFaits(admin, dossierId);
      if (!f?.suite?.actif) break;
      if (arrete(f)) { await mettreEnPause(admin, dossierId, f.x.dossiers.statut === "refuse" ? "Demande refusée." : "Dossier annulé."); break; }
      const a = prochaines(admin, f).find((y) => !faites.includes(y.nom));
      if (!a) {
        if (etapes(f).every((e) => e.etat === "fait")) await admin.from("suites").update({ terminee_le: new Date().toISOString() }).eq("dossier_id", dossierId);
        break;
      }
      faites.push(a.nom);
      // une étape en panne n'empêche pas les autres d'avancer ; elle est reprise au passage suivant
      try { await a.faire(); } catch (e) { erreur = (e as Error).message.slice(0, 500); console.error("Enchaînement :", a.nom, erreur); }
    }
  } finally {
    await admin.from("suites").update({ verrou: null, erreur, updated_at: new Date().toISOString() }).eq("dossier_id", dossierId);
  }
  return { actions: faites, erreur };
}

/** Appelé avec les mails programmés, toutes les 5 minutes : chaque dossier repasse au plus toutes les 10 minutes, en journée. */
export async function passageSuites(admin: SupabaseClient, maintenant = new Date()) {
  const { minutes } = maintenantParis(maintenant), jour = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Paris", weekday: "short" }).format(maintenant);
  if (minutes < 8 * 60 || minutes >= 20 * 60) return { dossiers: 0, rappels: 0 };
  const { data, error } = await admin.from("suites").select("dossier_id").eq("actif", true).is("terminee_le", null)
    .or(`passe_le.is.null,passe_le.lt.${new Date(maintenant.getTime() - 9 * 6e4).toISOString()}`).order("passe_le", { nullsFirst: true }).limit(8);
  if (error) throw new Error(error.message);
  const debut = Date.now();
  let dossiers = 0, rappels = 0;
  for (const s of data) {
    if (Date.now() - debut > 60_000) break; // la suite au prochain passage
    await avancerSuite(admin, s.dossier_id).catch((e: Error) => console.error("Enchaînement :", e.message));
    dossiers++;
  }
  if (jour !== "Sat" && jour !== "Sun" && minutes < 19 * 60) {
    const { data: s } = await admin.from("signatures").select("groupe, dossiers!inner(suites!inner(actif))").eq("statut", "en_attente").eq("dossiers.suites.actif", true).not("groupe", "is", null).limit(300);
    rappels = await rappelerSignatures(admin, (s ?? []).map((y) => y.groupe as string), maintenant);
  }
  return { dossiers, rappels };
}

/** Arrête les envois à venir de ce dossier. Ce qui est déjà parti ou signé reste. */
export async function mettreEnPause(sb: SupabaseClient, dossierId: string, motif: string) {
  const { data, error } = await sb.from("suites").update({ actif: false, motif, updated_at: new Date().toISOString() }).eq("dossier_id", dossierId).eq("actif", true).select("dossier_id");
  if (error) throw new Error(error.message);
  if (!data.length) return;
  // session partagée avec d'autres dossiers : les documents du formateur les concernent aussi, ils partent quand même
  const { data: d } = await sb.from("dossiers").select("session_id").eq("id", dossierId).single();
  const { data: autres } = d?.session_id ? await sb.from("dossiers").select("id").eq("session_id", d.session_id).neq("id", dossierId).limit(1) : { data: null };
  const q = sb.from("documents_qualiopi").update({ statut: "brouillon" }).eq("donnees->>suite", dossierId).eq("statut", "programme");
  await (autres?.length ? q.not("apprenant_id", "is", null) : q);
}
export async function relancerSuite(sb: SupabaseClient, dossierId: string) {
  const { data: s, error: e1 } = await sb.from("signatures").select("titre, statut, groupe").eq("dossier_id", dossierId);
  if (e1) throw new Error(e1.message);
  // la signature a été annulée : le document corrigé peut repartir
  if (!circuitAccord(s)) await sb.from("envois_suite").delete().eq("dossier_id", dossierId).eq("cle", "accord");
  const { error } = await sb.from("suites").update({ actif: true, motif: null, erreur: null, terminee_le: null, verrou: null, passe_le: null, updated_at: new Date().toISOString() }).eq("dossier_id", dossierId);
  if (error) throw new Error(error.message);
  await sb.from("documents_qualiopi").update({ statut: "programme" }).eq("donnees->>suite", dossierId).eq("statut", "brouillon");
}
