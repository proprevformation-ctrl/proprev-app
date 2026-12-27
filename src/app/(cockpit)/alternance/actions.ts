"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { CHAMPS_CFA, PARTIES, type Donnees, type Partie } from "@/data/alternance";
import type { Etat } from "@/components/FormEtat";
import { opco } from "@/data/opco";
import { moi } from "@/lib/auth";
import { ajouterJours, aujourdhuiParis } from "@/lib/dates";
import { champ, dateFr } from "@/lib/format";
import { journaliser } from "@/lib/journal";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServeur } from "@/lib/supabase/server";
import { lancerCircuit } from "@/lib/circuit";
import { financement, nombre, soldeRupture } from "@/lib/alternance/calculs";
import { avancerCandidats } from "@/lib/qualiopi/candidats";
import { cerfaApprentissage, ZONES_CERFA } from "@/lib/alternance/cerfa";
import { controlerContrat, erreurs, siretValide } from "@/lib/alternance/controles";
import { convention, facture } from "@/lib/alternance/documents";
import { circuits, COLONNES, lieuHabituel, lireCfa, lireChamps, lirePartie, mailQuestionnaire, nomApprenti, modifiable, preremplirEmployeur, sansAttestation, signe, TITRES, vider, type Ligne, type Organisme } from "@/lib/alternance/dossier";

type Sb = Awaited<ReturnType<typeof supabaseServeur>>;
const rafraichir = (id: string) => { revalidatePath(`/alternance/${id}`); revalidatePath("/alternance"); };
const motif = (t: string) => t.replace(/[%_\\]/g, "\\$&"); // recherche exacte, sans tenir compte des majuscules
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Seules la direction et la gestion ont accès à l'alternance. */
async function gestion() {
  const m = await moi();
  if (m.role !== "direction" && m.role !== "gestion") throw new Error("Réservé à la direction et à la gestion.");
  return { m, sb: await supabaseServeur() };
}
async function lire(sb: Sb, id: string) {
  const { data, error } = await sb.from("contrats_alternance").select(COLONNES).eq("id", id).single();
  if (error) throw new Error(error.message);
  return data as unknown as Ligne;
}
/** Exécute l'action et montre l'erreur dans la page au lieu de la faire planter. */
async function essayer(f: () => Promise<Etat>): Promise<Etat> {
  try { return await f(); } catch (e) {
    if ((e as { digest?: string }).digest?.startsWith("NEXT_")) throw e; // redirection
    console.error("Alternance :", e);
    return { erreur: (e as Error).message };
  }
}

/** Données reprises du dernier contrat pour la même formation : rien à ressaisir pour toute une promotion. */
async function formationConnue(sb: Sb, formationId: string | null): Promise<Donnees> {
  if (!formationId) return {};
  const { data } = await sb.from("contrats_alternance").select("formation, dossiers!inner(formation_id)").eq("dossiers.formation_id", formationId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (data) return data.formation as Donnees;
  const { data: f } = await sb.from("formations").select("intitule, duree_heures, code_certification").eq("id", formationId).single();
  return Object.fromEntries(Object.entries({ intitule: f?.intitule, heures: f?.duree_heures ? String(f.duree_heures) : "", rncp: f?.code_certification?.replace(/\D/g, ""), distance: "0", contenu: "Voir le programme joint" }).filter(([, v]) => v)) as Donnees;
}

async function creerFiche(sb: Sb, par: string, dossierId: string, a: { id: string; nom: string; prenom: string | null; email: string | null; telephone: string | null; venu_par?: string | null }) {
  const { data: d, error } = await sb.from("dossiers").select("formation_id, entreprise_id, date_debut, date_fin, organismes(id, nom, siret, nda, uai, adresse, cfa), entreprises(nom, siret, effectif, idcc, adresse, dirigeant)").eq("id", dossierId).single();
  if (error) throw new Error(error.message);
  const e = d.entreprises as unknown as Parameters<typeof preremplirEmployeur>[0] | null;
  // même société : on reprend ce qui a déjà été vérifié pour son dernier contrat
  const { data: connu } = d.entreprise_id ? await sb.from("contrats_alternance").select("employeur, dossiers!inner(entreprise_id)").eq("dossiers.entreprise_id", d.entreprise_id).order("updated_at", { ascending: false }).limit(1).maybeSingle() : { data: null };
  const plein = (o: Record<string, string | null | undefined>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v));
  const { data, error: e2 } = await sb.from("contrats_alternance").insert({
    dossier_id: dossierId, apprenant_id: a.id, created_by: par,
    employeur: { ...(e ? await preremplirEmployeur(e) : {}), ...sansAttestation((connu?.employeur ?? {}) as Donnees) },
    apprenti: plein({ nom: a.nom, prenom: a.prenom, courriel: a.email, telephone: a.telephone, regime: "2" }),
    contrat: plein({ mode: "1", type: "11", base: "SMIC", annee_remuneration: "1", venu_par: a.venu_par, debut: d.date_debut, debut_pratique: d.date_debut, fin: d.date_fin }),
    formation: { ...lieuHabituel(lireCfa(d.organismes as unknown as Organisme | null).cfa), ...(await formationConnue(sb, d.formation_id)), ...plein({ debut: d.date_debut, fin: d.date_fin }) },
  }).select("id").single();
  if (e2) throw new Error(e2.message);
  await journaliser(sb, par, "contrat d'apprentissage", data.id, "création");
  return data.id as string;
}

const ALTERNANTS_MAX = 10;
/** Une demande : une société, une formation, un ou plusieurs alternants. Chacun a son dossier et son contrat. */
export async function creerContrats(_: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { m, sb } = await gestion();
    const [entreprise, intitule, debut, fin] = ["entreprise", "formation", "debut", "fin"].map((k) => champ(f, k));
    const colonne = (k: string) => f.getAll(k).map((v) => String(v).trim());
    const [prenoms, noms, emails, venus] = ["prenom", "nom", "email", "venu_par"].map(colonne);
    const alternants = noms.map((nom, i) => ({ nom, prenom: prenoms[i] ?? "", email: emails[i] || null, venu_par: venus[i] || null })).filter((a) => a.nom || a.prenom);
    if (!entreprise || !intitule || !debut || !fin || !alternants.length || alternants.some((a) => !a.nom || !a.prenom)) return { erreur: "Remplissez tous les champs marqués d'une étoile." };
    if (alternants.length > ALTERNANTS_MAX) return { erreur: `${ALTERNANTS_MAX} alternants au plus par demande.` };
    if (new Set(alternants.map((a) => `${a.prenom} ${a.nom}`.toLowerCase())).size < alternants.length) return { erreur: "Le même alternant est écrit deux fois." };
    if (fin <= debut) return { erreur: "La fin du contrat doit être après son début." };
    const siret = champ(f, "siret")?.replace(/\D/g, "") || null;
    if (siret && !siretValide(siret)) return { erreur: "Ce SIRET n'est pas valable, vérifiez les 14 chiffres." };

    const chercher = siret ? sb.from("entreprises").select("id, siret, opco").eq("siret", siret) : sb.from("entreprises").select("id, siret, opco").eq("nom", entreprise);
    let ent = (await chercher.limit(1)).data?.[0] ?? (siret ? (await sb.from("entreprises").select("id, siret, opco").eq("nom", entreprise).is("siret", null).limit(1)).data?.[0] : undefined);
    if (!ent) {
      const { data, error } = await sb.from("entreprises").insert({ nom: entreprise, siret, opco: champ(f, "opco"), created_by: m.id }).select("id, siret, opco").single();
      if (error) throw new Error(error.message);
      ent = data;
    } else if (siret && !ent.siret) await sb.from("entreprises").update({ siret }).eq("id", ent.id);
    let { data: form } = await sb.from("formations").select("id").eq("intitule", intitule).limit(1).maybeSingle();
    if (!form) {
      const { data, error } = await sb.from("formations").insert({ intitule }).select("id").single();
      if (error) throw new Error(error.message);
      form = data;
    }
    const financeur = champ(f, "opco") ?? opco(ent.opco)?.nom ?? null, crees: string[] = [];
    for (const { venu_par, ...a } of alternants) {
      try {
        // même personne déjà connue (même e-mail, même nom et même prénom) : on reprend sa fiche
        const { data: connu } = a.email ? await sb.from("apprenants").select("id, nom, prenom, email, telephone").eq("email", a.email).ilike("nom", motif(a.nom)).ilike("prenom", motif(a.prenom)).limit(1).maybeSingle() : { data: null };
        let app = connu;
        if (!app) {
          const { data, error } = await sb.from("apprenants").insert({ ...a, entreprise_id: ent.id }).select("id, nom, prenom, email, telephone").single();
          if (error) throw new Error(error.message);
          app = data;
        }
        const { data: d, error } = await sb.from("dossiers").insert({ type: "alternance", entreprise_id: ent.id, formation_id: form!.id, organisme_id: champ(f, "organisme_id"), financeur, date_debut: debut, date_fin: fin, responsable: m.id }).select("id").single();
        if (error) throw new Error(error.message);
        const { error: e2 } = await sb.from("dossier_apprenants").insert({ dossier_id: d.id, apprenant_id: app!.id });
        if (e2) throw new Error(e2.message);
        crees.push(await creerFiche(sb, m.id, d.id, { ...app!, venu_par }));
      } catch (e) {
        if (!crees.length) throw e;
        revalidatePath("/alternance");
        return { erreur: `${crees.length} contrat(s) créé(s), puis un problème est survenu pour ${a.prenom} ${a.nom} (${(e as Error).message}). Ouvrez Alternance pour voir les contrats créés et ne recommencez que pour les suivants.` };
      }
    }
    revalidatePath("/alternance");
    redirect(crees.length > 1 ? `/alternance/societe/${ent.id}` : `/alternance/${crees[0]}`);
  });
}

/** Ouvre le contrat d'un dossier déjà présent dans le Cockpit. Un contrat par apprenti : les suivants reçoivent leur propre dossier. */
export async function ouvrirContrat(dossierId: string, apprenantId: string) {
  const { m, sb } = await gestion();
  const [{ data: a }, { data: d }, { data: deja }] = await Promise.all([
    sb.from("apprenants").select("id, nom, prenom, email, telephone").eq("id", apprenantId).single(),
    sb.from("dossiers").select("*, dossier_apprenants(apprenant_id)").eq("id", dossierId).single(),
    sb.from("contrats_alternance").select("id").eq("dossier_id", dossierId).eq("apprenant_id", apprenantId).maybeSingle(),
  ]);
  if (deja) redirect(`/alternance/${deja.id}`);
  if (!a || !d) throw new Error("Dossier introuvable.");
  let cible = dossierId;
  if (d.dossier_apprenants.length > 1) {
    const { data, error } = await sb.from("dossiers").insert({
      type: d.type, entreprise_id: d.entreprise_id, formation_id: d.formation_id, organisme_id: d.organisme_id, session_id: d.session_id, financeur: d.financeur,
      date_debut: d.date_debut, date_fin: d.date_fin, responsable: d.responsable, notes: `Contrat séparé du dossier ${d.reference ?? "commun"}.`,
    }).select("id").single();
    if (error) throw new Error(error.message);
    cible = data.id;
    await sb.from("dossier_apprenants").insert({ dossier_id: cible, apprenant_id: a.id });
    await sb.from("dossier_apprenants").delete().eq("dossier_id", dossierId).eq("apprenant_id", a.id);
  }
  redirect(`/alternance/${await creerFiche(sb, m.id, cible, a)}`);
}

/** Même société (et même formation pour la partie formation) : la saisie sert à tous ses contrats encore modifiables. */
async function recopier(sb: Sb, par: string, c: Ligne, partie: "employeur" | "formation", d: Donnees) {
  if (!c.dossiers.entreprise_id) return 0;
  const { data, error } = await sb.from("contrats_alternance").select(COLONNES).eq("dossiers.entreprise_id", c.dossiers.entreprise_id).neq("id", c.id);
  if (error) throw new Error(error.message);
  const autres = (data as unknown as Ligne[]).filter((o) => modifiable(o) && (partie === "employeur" || o.dossiers.formation_id === c.dossiers.formation_id));
  for (const o of autres) {
    // les attestations de l'employeur valent pour un seul contrat : celles de l'autre contrat restent telles quelles
    const v = partie === "employeur" ? { ...sansAttestation(d), ...vider({ attestation_maitre: o.employeur.attestation_maitre, attestation_pieces: o.employeur.attestation_pieces }) } : d;
    const { error: e } = await sb.from("contrats_alternance").update({ [partie]: v, updated_at: new Date().toISOString() }).eq("id", o.id);
    if (e) throw new Error(e.message);
    await journaliser(sb, par, "contrat d'apprentissage", o.id, `modification : ${PARTIES[partie]} (recopiée d'un autre alternant)`);
    revalidatePath(`/alternance/${o.id}`);
  }
  return autres.length;
}

export async function enregistrerPartie(id: string, partie: Partie, _: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { m, sb } = await gestion();
    if (!Object.hasOwn(PARTIES, partie)) return { erreur: "Partie inconnue." };
    const c = await lire(sb, id);
    if (circuits(c.dossiers.signatures, "cerfa") || circuits(c.dossiers.signatures, "convention")) return { erreur: "Des documents sont signés ou en cours de signature. Annulez la signature (étape 2) avant de modifier." };
    const d = lirePartie(partie, f);
    const { error } = await sb.from("contrats_alternance").update({ [partie]: d, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) throw new Error(error.message);
    if (partie === "contrat") await sb.from("dossiers").update({ date_debut: DATE.test(d.debut ?? "") ? d.debut : null, date_fin: DATE.test(d.fin ?? "") ? d.fin : null }).eq("id", c.dossier_id);
    await journaliser(sb, m.id, "contrat d'apprentissage", id, `modification : ${PARTIES[partie]}`);
    const n = f.get("aussi") === "on" && (partie === "employeur" || partie === "formation") ? await recopier(sb, m.id, c, partie, d) : 0;
    rafraichir(id);
    const e = erreurs(partie, d), fait = n ? `Enregistré, ici et pour ${n} autre${n > 1 ? "s" : ""} alternant${n > 1 ? "s" : ""}` : "Enregistré";
    return e.length ? { erreur: `${fait}, mais à corriger :\n${e.join("\n")}` } : { message: `${fait}.` };
  });
}

export async function changerOpco(id: string, _: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { sb } = await gestion();
    const c = await lire(sb, id);
    const { error } = await sb.from("dossiers").update({ financeur: champ(f, "opco"), organisme_id: champ(f, "organisme_id") }).eq("id", c.dossier_id);
    if (error) throw new Error(error.message);
    rafraichir(id);
    return { message: "Enregistré." };
  });
}

export async function envoyerQuestionnaire(id: string, partie: "employeur" | "apprenti", _: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { m, sb } = await gestion();
    const email = champ(f, "email");
    if (!email) return { erreur: "Indiquez l'adresse e-mail." };
    const c = await lire(sb, id);
    if (c.dossiers.statut !== "a_preparer") return { erreur: "Le contrat est déjà déposé." };
    if (circuits(c.dossiers.signatures, "cerfa") || circuits(c.dossiers.signatures, "convention")) return { erreur: "Annulez d'abord la signature en cours." };
    const q = c.questionnaires_alternance.find((x) => x.partie === partie), maintenant = new Date();
    // un nouvel envoi à une autre adresse rend l'ancien lien inutilisable
    const jeton = q && q.email === email ? q.jeton : Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString("hex");
    const { error } = await sb.from("questionnaires_alternance").upsert({
      contrat_id: id, partie, email, jeton, envoye_le: maintenant.toISOString(), relances: 0, derniere_relance: null, recu_le: null, erreur: null,
      expire_le: new Date(maintenant.getTime() + 60 * 864e5).toISOString(),
    }, { onConflict: "contrat_id,partie" });
    if (error) throw new Error(error.message);
    await journaliser(sb, m.id, "contrat d'apprentissage", id, `questionnaire envoyé : ${partie}`);
    rafraichir(id);
    try { await mailQuestionnaire({ partie, email, jeton }, { apprenti: nomApprenti(c.apprenti), entreprise: c.employeur.denomination ?? "votre employeur", relance: false }); } catch (e) {
      return { erreur: `Le lien est prêt, mais le mail n'est pas parti (${(e as Error).message}). Copiez le lien et envoyez-le vous-même.` };
    }
    return { message: `Questionnaire envoyé à ${email}. Rappel automatique toutes les 48 heures, cinq fois au plus.` };
  });
}

export async function faireSigner(id: string, doc: "cerfa" | "convention", _e: Etat, _f: FormData): Promise<Etat> { // eslint-disable-line @typescript-eslint/no-unused-vars
  return essayer(async () => {
    const { m, sb } = await gestion();
    const c = await lire(sb, id), { cfa, manques } = lireCfa(c.dossiers.organismes);
    if (circuits(c.dossiers.signatures, doc)) return { erreur: "Une signature est déjà en cours pour ce document." };
    const bloquants = controlerContrat(c, cfa, manques, aujourdhuiParis(), false).filter((v) => v.niveau === "bloquant");
    if (bloquants.length) return { erreur: `À corriger avant de faire signer : ${bloquants.map((v) => v.titre).join(", ")}.` };
    const { employeur: e, apprenti: a } = c, titre = `${TITRES[doc]} · ${nomApprenti(a)}`;
    const entreprise = { nom: e.signataire_nom, email: e.signataire_email }, centre = { nom: cfa.representant_nom, email: cfa.representant_email };
    let echec: string | null;
    if (doc === "cerfa") {
      const z = ZONES_CERFA;
      echec = await lancerCircuit({ titre, octets: await cerfaApprentissage(c, cfa), dossierId: c.dossier_id, par: m.id, signataires: [
        { ...entreprise, zone: z.employeur }, { nom: nomApprenti(a), email: a.courriel, zone: z.apprenti },
        ...(a.mineur === "oui" ? [{ nom: a.rl_nom, email: a.rl_courriel, zone: z.representant }] : []), { ...centre, zone: z.cfa },
      ] });
    } else {
      const { octets, zones } = await convention(c, cfa, c.dossiers.financeur);
      echec = await lancerCircuit({ titre, octets, dossierId: c.dossier_id, par: m.id, signataires: [{ ...entreprise, zone: zones.employeur }, { ...centre, zone: zones.cfa }] });
    }
    await journaliser(sb, m.id, "contrat d'apprentissage", id, `signature demandée : ${TITRES[doc]}`);
    // le programme et les documents d'inscription partent le même jour ; en cas de panne, le passage automatique s'en charge
    if (doc === "cerfa") {
      const { data: k } = await sb.from("contrats_alternance").select("apprenant_id").eq("id", id).single();
      const { data: l } = k?.apprenant_id ? await sb.from("session_apprenants").select("session_id, sessions!inner(date_debut)").eq("apprenant_id", k.apprenant_id).gt("sessions.date_debut", aujourdhuiParis()) : { data: null };
      for (const x of l ?? []) await avancerCandidats(supabaseAdmin(), x.session_id).catch((err) => console.error("Mails aux candidats :", err));
    }
    rafraichir(id);
    return echec ? { erreur: `La demande est créée, mais le mail n'est pas parti (${echec}). Copiez le lien dans le tableau.` } : { message: `Envoyé à ${e.signataire_nom}. Les suivants recevront leur lien à leur tour.` };
  });
}

export async function annulerCircuit(id: string, groupe: string) {
  const { m, sb } = await gestion();
  const { error } = await sb.from("signatures").update({ statut: "annule" }).eq("groupe", groupe);
  if (error) throw new Error(error.message);
  await journaliser(sb, m.id, "contrat d'apprentissage", id, "signature annulée", { groupe });
  rafraichir(id);
}

export async function noterDepot(id: string, _: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { m, sb } = await gestion();
    const c = await lire(sb, id), le = champ(f, "date_depot");
    if (!le || le > aujourdhuiParis()) return { erreur: "Indiquez la date du dépôt." };
    if (f.get("papier") !== "on" && !(signe(circuits(c.dossiers.signatures, "cerfa")) && signe(circuits(c.dossiers.signatures, "convention")))) return { erreur: "Le Cerfa et la convention ne sont pas signés par tous. S'ils l'ont été sur papier, cochez la case." };
    const { error } = await sb.from("dossiers").update({ statut: "depose", date_depot: le, numero_financeur: champ(f, "numero") ?? c.dossiers.numero_financeur, updated_at: new Date().toISOString() }).eq("id", c.dossier_id).eq("statut", "a_preparer");
    if (error) throw new Error(error.message);
    await sb.from("taches").insert({ titre: `Vérifier la réponse de ${c.dossiers.financeur ?? "l'OPCO"} : contrat de ${nomApprenti(c.apprenti)}`, dossier_id: c.dossier_id, echeance: ajouterJours(le, 20), responsable: m.id, created_by: m.id });
    await journaliser(sb, m.id, "dossier", c.dossier_id, "dépôt noté");
    rafraichir(id);
    return { message: "Dépôt noté. L'OPCO a 20 jours pour répondre : une tâche de suivi est créée." };
  });
}

/** Accord reçu : numéro de dossier, montant annuel accordé, et échéancier proposé. */
export async function noterAccord(id: string, _: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { m, sb } = await gestion();
    const c = await lire(sb, id), numero = champ(f, "numero"), npec = champ(f, "npec");
    if (!numero || !nombre(npec)) return { erreur: "Le numéro de dossier et le montant annuel accordé sont nécessaires." };
    if (c.dossiers.statut === "a_preparer") return { erreur: "Notez d'abord le dépôt." };
    if (c.rupture_le) return { erreur: "Le contrat est rompu : l'échéancier a déjà été soldé." };
    if (c.echeances_alternance.some((e) => e.facture_id)) return { erreur: "Des échéances sont déjà facturées : modifiez les lignes une par une." };
    // le montant accordé tient déjà compte d'une éventuelle réduction pour la distance
    const plan = financement(c.contrat, { ...c.formation, npec: npec!, distance: "0" }, c.apprenti);
    if (!plan) return { erreur: "Les dates du contrat sont à compléter." };
    const { error: e1 } = await sb.from("echeances_alternance").delete().eq("contrat_id", id).is("facture_id", null);
    if (e1) throw new Error(e1.message);
    const { error } = await sb.from("echeances_alternance").insert(plan.echeances.map((e) => ({ ...e, contrat_id: id })));
    if (error) throw new Error(error.message);
    const total = plan.lignes.reduce((t, l) => t + l.opco, 0);
    await sb.from("dossiers").update({ statut: "accorde", numero_financeur: numero, montant_accorde: total.toFixed(2), updated_at: new Date().toISOString() }).eq("id", c.dossier_id);
    await journaliser(sb, m.id, "dossier", c.dossier_id, "accord noté", { npec });
    rafraichir(id);
    return { message: "Échéancier créé. Comparez-le avec celui de l'accord de l'OPCO, qui fait foi, et corrigez les lignes au besoin." };
  });
}

export async function enregistrerEcheance(id: string, echeanceId: string | null, _: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { sb } = await gestion();
    const montant = nombre(champ(f, "montant")), le = champ(f, "exigible_le"), libelle = champ(f, "libelle");
    if (!montant || !le || !libelle) return { erreur: "Libellé, montant et date sont nécessaires." };
    const v = { libelle, montant, exigible_le: le, periode_debut: champ(f, "periode_debut"), periode_fin: champ(f, "periode_fin") };
    const type = champ(f, "type");
    const { error } = echeanceId
      ? await sb.from("echeances_alternance").update(v).eq("id", echeanceId).eq("contrat_id", id).is("facture_id", null)
      : await sb.from("echeances_alternance").insert({ ...v, contrat_id: id, type: type === "employeur" || type === "opco" ? type : "frais" });
    if (error) throw new Error(error.message);
    rafraichir(id);
    return { message: "Enregistré." };
  });
}
export async function supprimerEcheance(id: string, echeanceId: string) {
  const { sb } = await gestion();
  const { error } = await sb.from("echeances_alternance").delete().eq("id", echeanceId).eq("contrat_id", id).is("facture_id", null);
  if (error) throw new Error(error.message);
  rafraichir(id);
}

/** Émet la facture (ou l'avoir) d'une échéance : numéro, PDF figé, ligne de facturation. */
export async function facturer(id: string, echeanceId: string, _e: Etat, _f: FormData): Promise<Etat> { // eslint-disable-line @typescript-eslint/no-unused-vars
  return essayer(async () => {
    const { m, sb } = await gestion();
    const c = await lire(sb, id), e = c.echeances_alternance.find((x) => x.id === echeanceId), { cfa, manques } = lireCfa(c.dossiers.organismes);
    if (!e || e.facture_id) return { erreur: "Cette échéance est déjà facturée." };
    if (manques.length) return { erreur: `Identité du CFA à compléter : ${manques.join(", ")}.` };
    const jour = aujourdhuiParis(), montant = Number(e.montant), d = c.dossiers;
    if (e.exigible_le > jour) return { erreur: `Cette échéance se facture à partir du ${dateFr(e.exigible_le)}.` };
    if (!d.numero_financeur) return { erreur: "Le numéro de dossier de l'OPCO manque." };
    const employeur = e.type === "employeur", payeur = employeur ? c.employeur.denomination : d.financeur;
    if (!payeur) return { erreur: "Indiquez l'OPCO du contrat." };
    const { data: numero, error: e1 } = await sb.rpc("prochain_numero_facture");
    if (e1) throw new Error(e1.message);
    const a = c.employeur;
    const octets = await facture({
      cfa, numero, date: jour, payeur, montant, designation: `Formation par apprentissage : ${e.libelle}`,
      payeurDetail: employeur ? [`${a.numero ?? ""} ${a.voie ?? ""}`.trim(), `${a.cp ?? ""} ${a.commune ?? ""}`.trim(), `SIRET ${a.siret ?? ""}`] : [`Dossier n° ${d.numero_financeur}`],
      details: [
        `Apprenti : ${nomApprenti(c.apprenti)}`, `Employeur : ${a.denomination}, SIRET ${a.siret}`, `Contrat du ${dateFr(c.contrat.debut)} au ${dateFr(c.rupture_le ?? c.contrat.fin)}, dossier n° ${d.numero_financeur}`,
        `Certification : ${c.formation.intitule}, RNCP ${c.formation.rncp?.replace(/\D/g, "")}`, ...(e.periode_debut && e.periode_fin ? [`Période réalisée : du ${dateFr(e.periode_debut)} au ${dateFr(e.periode_fin)}`] : []),
      ],
    });
    const { data: fac, error } = await sb.from("factures").insert({ numero, dossier_id: c.dossier_id, date_facture: jour, payeur, montant_ht: montant, canal: employeur ? "entreprise" : "opco" }).select("id").single();
    if (error) return { erreur: error.code === "23505" ? "Ce numéro vient d'être pris par une autre facture. Recommencez." : error.message };
    const { data: pris } = await sb.from("echeances_alternance").update({ facture_id: fac.id }).eq("id", e.id).is("facture_id", null).select("id");
    const { error: e3 } = pris?.length ? await supabaseAdmin().storage.from("documents").upload(`alternance/factures/${fac.id}.pdf`, octets, { contentType: "application/pdf" }) : { error: null };
    if (!pris?.length || e3) { // double clic ou stockage en panne : on ne laisse pas de facture sans document
      await sb.from("echeances_alternance").update({ facture_id: null }).eq("facture_id", fac.id);
      await sb.from("factures").delete().eq("id", fac.id);
      return { erreur: e3 ? `La facture n'a pas pu être enregistrée (${e3.message}). Recommencez.` : "Cette échéance vient d'être facturée." };
    }
    if (c.echeances_alternance.every((x) => x.facture_id || x.id === e.id)) await sb.from("dossiers").update({ statut: "facture" }).eq("id", c.dossier_id);
    await journaliser(sb, m.id, "facture", numero, "création", { contrat: id });
    rafraichir(id);
    return { message: `${montant < 0 ? "Avoir" : "Facture"} ${numero} créé${montant < 0 ? "" : "e"}. Téléchargez le PDF, puis ${employeur ? "envoyez-le à l'employeur" : "déposez-le sur l'espace de l'OPCO"}.` };
  });
}

export async function marquerPayee(id: string, factureId: string) {
  const { m, sb } = await gestion();
  const { error } = await sb.from("factures").update({ statut: "payee" }).eq("id", factureId);
  if (error) throw new Error(error.message);
  const c = await lire(sb, id);
  if (c.echeances_alternance.every((e) => e.factures?.statut === "payee")) await sb.from("dossiers").update({ statut: "paye" }).eq("id", c.dossier_id);
  await journaliser(sb, m.id, "facture", factureId, "payée");
  rafraichir(id);
}

export async function rompre(id: string, _: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { m, sb } = await gestion();
    const c = await lire(sb, id), le = champ(f, "rupture_le"), npec = nombre(champ(f, "npec"));
    if (c.rupture_le) return { erreur: "La rupture est déjà enregistrée." };
    if (!le || le < c.contrat.debut || le >= c.contrat.fin) return { erreur: "La date de rupture doit tomber pendant le contrat." };
    if (c.echeances_alternance.length) {
      if (!npec) return { erreur: "Indiquez le montant annuel accordé." };
      const plan = financement(c.contrat, c.formation, c.apprenti), facture = (t: string) => c.echeances_alternance.filter((e) => e.type === t && e.facture_id);
      const somme = (l: { montant: number }[]) => l.reduce((t, e) => t + Number(e.montant), 0);
      // le reste à charge négocié avec l'employeur ne fait pas partie de la participation obligatoire
      const participation = facture("employeur").filter((e) => e.libelle.startsWith("Participation"));
      const s = soldeRupture({ npec, debut: c.contrat.debut, rupture: le, part: plan?.part ?? 0, probatoire: f.get("probatoire") === "on", factureOpco: somme(facture("opco")), factureEmployeur: somme(participation) });
      const { error: e1 } = await sb.from("echeances_alternance").delete().eq("contrat_id", id).is("facture_id", null).in("type", ["opco", "employeur"]);
      if (e1) throw new Error(e1.message);
      const debut = [...facture("opco")].map((e) => e.periode_fin).filter((x): x is string => !!x).sort().at(-1);
      const lignes = [
        { type: "opco", libelle: s.opco < 0 ? "Trop-perçu après rupture" : "Solde après rupture", montant: s.opco, exigible_le: le, periode_debut: debut && debut < le ? ajouterJours(debut, 1) : c.contrat.debut, periode_fin: le },
        { type: "employeur", libelle: s.employeur < 0 ? "Participation : trop-perçu après rupture" : "Participation de l'employeur après rupture", montant: s.employeur, exigible_le: le, periode_debut: null, periode_fin: null },
      ].filter((x) => x.montant !== 0).map((x) => ({ ...x, contrat_id: id }));
      if (lignes.length) { const { error } = await sb.from("echeances_alternance").insert(lignes); if (error) throw new Error(error.message); }
    }
    const { error } = await sb.from("contrats_alternance").update({ rupture_le: le, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) throw new Error(error.message);
    await sb.from("taches").insert([
      { titre: `Prévenir ${c.dossiers.financeur ?? "l'OPCO"} de la rupture : ${nomApprenti(c.apprenti)}`, priorite: 1, dossier_id: c.dossier_id, echeance: aujourdhuiParis(), responsable: m.id, created_by: m.id },
      { titre: `Aider ${nomApprenti(c.apprenti)} à retrouver un employeur (maintien au CFA jusqu'à 6 mois)`, dossier_id: c.dossier_id, echeance: ajouterJours(aujourdhuiParis(), 7), responsable: m.id, created_by: m.id },
    ]);
    await journaliser(sb, m.id, "contrat d'apprentissage", id, "rupture", { le });
    rafraichir(id);
    return { message: "Rupture enregistrée. L'échéancier est soldé au nombre de jours réalisés et deux tâches sont créées." };
  });
}

export async function enregistrerCfa(organismeId: string, _: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { m, sb } = await gestion();
    const cfa = lireChamps(CHAMPS_CFA, f);
    const { error } = await sb.from("organismes").update({ cfa }).eq("id", organismeId);
    if (error) throw new Error(error.message);
    await journaliser(sb, m.id, "organisme", organismeId, "identité du CFA modifiée");
    revalidatePath("/alternance", "layout");
    if (cfa.siret && !siretValide(cfa.siret)) return { erreur: "Enregistré, mais le SIRET n'est pas valable : vérifiez les 14 chiffres." };
    if (cfa.uai && !/^\d{7}[A-Z]$/i.test(cfa.uai)) return { erreur: "Enregistré, mais l'UAI doit avoir 7 chiffres et une lettre." };
    return { message: "Enregistré." };
  });
}
