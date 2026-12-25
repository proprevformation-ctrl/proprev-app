"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { Bloc, Donnees } from "@/data/alternance";
import { opco } from "@/data/opco";
import { BLOCS_DEMANDE, BLOCS_SALARIE, DEMANDE_DEFAUT, RESULTATS } from "@/data/pdc";
import type { Etat } from "@/components/FormEtat";
import { chercherSiret } from "@/lib/annuaire";
import { nombre } from "@/lib/alternance/calculs";
import { erreursBlocs, manquesBlocs, siretValide } from "@/lib/alternance/controles";
import { circuits, lireChamps } from "@/lib/alternance/dossier";
import { moi, peutEcrire } from "@/lib/auth";
import { lancerCircuit } from "@/lib/circuit";
import { ajouterJours, aujourdhuiParis } from "@/lib/dates";
import { champ } from "@/lib/format";
import { journaliser } from "@/lib/journal";
import { conventionPdc } from "@/lib/pdc/convention";
import { COLONNES_PDC, lireOrganisme, lireProgramme, parOrdre, preremplirSociete, sansVide, stagiairesFormes, type Demande, type Fin } from "@/lib/pdc/demande";
import { heuresEmargees, lireSession } from "@/lib/pdc/emargement";
import { attestationsPdc, certificatsPdc } from "@/lib/pdc/fin";
import { adresseSociete, controlerDemande, demiJournees, lieu, nomSalarie, prix } from "@/lib/pdc/regles";
import { supabaseServeur } from "@/lib/supabase/server";

type Sb = Awaited<ReturnType<typeof supabaseServeur>>;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const rafraichir = (d: { id: string; dossier_id: string }) => { revalidatePath(`/dossiers/pdc/${d.id}`); revalidatePath(`/dossiers/${d.dossier_id}`); revalidatePath("/dossiers"); };

/** Les fiches contiennent des numéros de sécurité sociale : direction et gestion seulement. */
async function gestion() {
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) throw new Error("Réservé à la direction et à la gestion.");
  return { m, sb: await supabaseServeur() };
}
/** Exécute l'action et montre l'erreur dans la page au lieu de la faire planter. */
async function essayer(f: () => Promise<Etat>): Promise<Etat> {
  try { return await f(); } catch (e) {
    if ((e as { digest?: string }).digest?.startsWith("NEXT_")) throw e; // redirection
    console.error("Demande PDC :", (e as Error).message);
    return { erreur: (e as Error).message };
  }
}
async function lire(sb: Sb, id: string) {
  const { data, error } = await sb.from("demandes_pdc").select(COLONNES_PDC).eq("id", id).single();
  if (error) throw new Error(error.message);
  const { data: s, error: e2 } = await sb.from("signatures").select("titre, statut, groupe").eq("dossier_id", data.dossier_id);
  if (e2) throw new Error(e2.message);
  return { d: data as unknown as Demande, signatures: s, circuit: circuits(s, "convention") };
}
/** Une demande déposée, signée ou en cours de signature ne change plus. */
async function modifiable(sb: Sb, id: string) {
  const x = await lire(sb, id);
  if (x.d.dossiers.statut !== "a_preparer") throw new Error("La demande est déjà déposée : elle ne se modifie plus.");
  if (x.circuit) throw new Error("La convention est signée ou en cours de signature. Annulez la signature avant de modifier.");
  return x.d;
}
async function formationId(sb: Sb, intitule: string) {
  const { data } = await sb.from("formations").select("id").eq("intitule", intitule).limit(1);
  if (data?.[0]) return data[0].id as string;
  const { data: n, error } = await sb.from("formations").insert({ intitule }).select("id").single();
  if (error) throw new Error(error.message);
  return n.id as string;
}
const MEMOIRE_FORMATION = ["objectif", "objectif_pro", "objectifs", "contenu", "domaine", "heures", "matin_debut", "matin_fin", "aprem_debut", "aprem_fin", "modalite", "distance", "certifiante", "certification", "tarif"];
/** Textes de la formation : la fiche du catalogue d'abord, complétée par la dernière demande sur le même sujet. */
async function formationConnue(sb: Sb, id: string | null): Promise<Donnees> {
  if (!id) return {};
  const [{ data: p }, { data: f }] = await Promise.all([
    sb.from("demandes_pdc").select("donnees, dossiers!inner(formation_id)").eq("dossiers.formation_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    sb.from("formations").select("duree_heures, objectifs, objectif_pro, domaine, contenu").eq("id", id).maybeSingle(),
  ]);
  return {
    ...(p ? sansVide(Object.fromEntries(MEMOIRE_FORMATION.map((k) => [k, (p.donnees as Donnees)[k]]))) : {}),
    ...sansVide({ heures: f?.duree_heures ? String(f.duree_heures).replace(".", ",") : "", objectifs: f?.objectifs, objectif_pro: f?.objectif_pro, domaine: f?.domaine, contenu: f?.contenu }),
  };
}

/** Ouvre la demande d'un dossier : société, formation et réglages habituels déjà remplis. */
async function creerFiche(sb: Sb, par: string, dossierId: string) {
  const { data: d, error } = await sb.from("dossiers").select("financeur, formation_id, date_debut, date_fin, formations(intitule), entreprises(id, nom, siret, effectif, idcc, opco, adresse, dirigeant, compte_opco), dossier_apprenants(apprenants(id, nom, prenom, email, telephone))").eq("id", dossierId).single();
  if (error) throw new Error(error.message);
  const e = d.entreprises as unknown as (Parameters<typeof preremplirSociete>[0] & { id: string }) | null;
  const [{ data: contact }, { data: derniere }, formation] = await Promise.all([
    e ? sb.from("contacts").select("email, telephone").eq("entreprise_id", e.id).order("created_at").limit(1).maybeSingle() : Promise.resolve({ data: null }),
    sb.from("demandes_pdc").select("donnees").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    formationConnue(sb, d.formation_id),
  ]);
  // même société : on reprend sa dernière demande (coordonnées et signataire déjà vérifiés)
  const { data: connue } = e ? await sb.from("demandes_pdc").select("donnees, dossiers!inner(entreprise_id)").eq("dossiers.entreprise_id", e.id).order("created_at", { ascending: false }).limit(1).maybeSingle() : { data: null };
  const societe = sansVide(Object.fromEntries(BLOCS_DEMANDE[0].champs.map((c) => [c.k, (connue?.donnees as Donnees | undefined)?.[c.k]])));
  const donnees = {
    ...DEMANDE_DEFAUT, ...sansVide({ mention_tva: (derniere?.donnees as Donnees | undefined)?.mention_tva }), ...formation,
    ...(e ? await preremplirSociete(e, (opco(e.opco) ?? opco(d.financeur))?.nom, contact) : {}), ...societe,
    ...sansVide({ intitule: (d.formations as unknown as { intitule: string } | null)?.intitule, debut: d.date_debut, fin: d.date_fin }),
  };
  const { data, error: e2 } = await sb.from("demandes_pdc").insert({ dossier_id: dossierId, donnees, created_by: par }).select("id").single();
  if (e2) throw new Error(e2.message);
  const apprenants = (d.dossier_apprenants as unknown as { apprenants: { id: string; nom: string; prenom: string | null; email: string | null; telephone: string | null } | null }[]).flatMap((l) => l.apprenants ?? []);
  if (apprenants.length) {
    const { error: e3 } = await sb.from("salaries_pdc").insert(apprenants.map((a) => ({ demande_id: data.id, apprenant_id: a.id, donnees: sansVide({ nom: a.nom, prenom: a.prenom, courriel: a.email, telephone: a.telephone }) })));
    if (e3) throw new Error(e3.message);
  }
  await journaliser(sb, par, "demande PDC", data.id, "création");
  return data.id as string;
}

export async function commencerDemande(_: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { m, sb } = await gestion();
    const siret = champ(f, "siret")?.replace(/\D/g, "") ?? "", intitule = champ(f, "formation"), nom = champ(f, "nom");
    let entreprise = champ(f, "entreprise_id");
    if (!entreprise && !siret && !nom) return { erreur: "Choisissez la société, ou écrivez son SIRET." };
    if (!entreprise && siret && !siretValide(siret)) return { erreur: "Ce SIRET n'est pas valable : vérifiez les 14 chiffres." };
    if (!entreprise) {
      const { data: connue } = siret ? await sb.from("entreprises").select("id").eq("siret", siret).limit(1) : await sb.from("entreprises").select("id").eq("nom", nom!).limit(1);
      entreprise = connue?.[0]?.id ?? null;
    }
    if (!entreprise) {
      const o = siret ? await chercherSiret(siret).catch(() => null) : null;
      if (!o && !nom) return { erreur: "Ce SIRET n'a pas été trouvé dans l'annuaire officiel. Écrivez aussi le nom de la société." };
      const { data, error } = await sb.from("entreprises").insert({ nom: nom ?? o!.nom, siret: siret || null, adresse: o?.adresse, activite: o?.activite, dirigeant: o?.dirigeant, idcc: o?.idcc, created_by: m.id }).select("id").single();
      if (error) throw new Error(error.message);
      entreprise = data.id as string;
    }
    const [{ data: e }, { data: organismes }] = await Promise.all([
      sb.from("entreprises").select("opco").eq("id", entreprise).single(),
      sb.from("organismes").select("id, nom").order("nom"),
    ]);
    const { data: d, error } = await sb.from("dossiers").insert({
      type: "pdc", entreprise_id: entreprise, formation_id: intitule ? await formationId(sb, intitule) : null, financeur: opco(e?.opco)?.nom ?? e?.opco,
      organisme_id: organismes?.find((o) => /proprev/i.test(o.nom))?.id ?? organismes?.[0]?.id, responsable: m.id,
    }).select("id").single();
    if (error) throw new Error(error.message);
    redirect(`/dossiers/pdc/${await creerFiche(sb, m.id, d.id)}`);
  });
}

/** Depuis un dossier PDC déjà présent dans le Cockpit. */
export async function ouvrirDemande(dossierId: string) {
  const { m, sb } = await gestion();
  const { data } = await sb.from("demandes_pdc").select("id").eq("dossier_id", dossierId).maybeSingle();
  redirect(`/dossiers/pdc/${data?.id ?? await creerFiche(sb, m.id, dossierId)}`);
}

/** Reporte la demande sur le dossier (listes, calendrier, fiche de dépôt, facture). */
async function reporter(sb: Sb, dossierId: string, d: Donnees, nb: number) {
  const { error } = await sb.from("dossiers").update({
    financeur: d.opco ?? null, date_debut: DATE.test(d.debut ?? "") ? d.debut : null, date_fin: DATE.test(d.fin ?? "") ? d.fin : null,
    montant_demande: prix(d, nb)?.total ?? null, ...(d.intitule ? { formation_id: await formationId(sb, d.intitule) } : {}), updated_at: new Date().toISOString(),
  }).eq("id", dossierId);
  if (error) throw new Error(error.message);
}

/** Tout est enregistré, même incomplet ; on dit aussitôt ce qui manque ou ce qui est faux. */
function apresSaisie(blocs: Bloc[], d: Donnees, message: string) {
  const m = manquesBlocs(blocs, d), l = [...(m.length ? [`Il manque : ${m.join(", ")}.`] : []), ...erreursBlocs(blocs, d)];
  return l.length ? { message, erreur: `Vous pouvez continuer, mais il faudra corriger avant de valider :\n${l.join("\n")}` } : { message };
}
/** Tout ce qui empêche de valider la demande (signature et dépôt). */
const aCorriger = (x: Demande, jour: string) => [...new Set(controlerDemande(x.donnees, parOrdre(x.salaries_pdc), lireOrganisme(x.dossiers.organismes).manques, jour, !!x.dossiers.formations?.programme).filter((v) => v.niveau === "bloquant").map((v) => `${v.titre} : ${v.detail}`))];

export async function enregistrerDemande(id: string, _: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { m, sb } = await gestion();
    const x = await modifiable(sb, id), d = lireChamps(BLOCS_DEMANDE, f);
    const { error } = await sb.from("demandes_pdc").update({ donnees: d, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) throw new Error(error.message);
    await reporter(sb, x.dossier_id, d, x.salaries_pdc.length);
    // la fiche entreprise profite des nouvelles informations, sans rien remplacer
    if (x.dossiers.entreprise_id) {
      const { data: e } = await sb.from("entreprises").select("siret, opco, effectif, dirigeant, idcc, adresse, compte_opco").eq("id", x.dossiers.entreprise_id).single();
      const connu: Record<string, unknown> = { siret: siretValide(d.siret) ? d.siret.replace(/\D/g, "") : null, opco: d.opco, effectif: Number.isInteger(nombre(d.effectif)) ? nombre(d.effectif) : null, dirigeant: d.signataire_nom, idcc: d.idcc, adresse: d.cp ? adresseSociete(d) : null, compte_opco: d.compte_ouvert === "oui" ? "Ouvert" : null };
      const ajout = Object.fromEntries(Object.entries(connu).filter(([k, v]) => v != null && e && (e as Record<string, unknown>)[k] == null));
      if (Object.keys(ajout).length) await sb.from("entreprises").update(ajout).eq("id", x.dossiers.entreprise_id);
    }
    // le catalogue aussi : la prochaine demande sur cette formation sera déjà remplie
    if (d.intitule) {
      const f = await formationId(sb, d.intitule), { data: e } = await sb.from("formations").select("duree_heures, objectifs, objectif_pro, domaine, contenu").eq("id", f).single();
      const connu: Record<string, unknown> = { duree_heures: nombre(d.heures), objectifs: d.objectifs, objectif_pro: d.objectif_pro, domaine: d.domaine, contenu: d.contenu };
      const ajout = Object.fromEntries(Object.entries(connu).filter(([k, v]) => v != null && e && (e as Record<string, unknown>)[k] == null));
      if (Object.keys(ajout).length) await sb.from("formations").update(ajout).eq("id", f);
    }
    await journaliser(sb, m.id, "demande PDC", id, "modification");
    rafraichir(x);
    return apresSaisie(BLOCS_DEMANDE, d, "Enregistré.");
  });
}

const ident = (s: Donnees) => ({ nom: s.nom_usage || s.nom, prenom: s.prenom ?? null, email: s.courriel ?? null, telephone: s.telephone ?? null });

export async function enregistrerSalarie(id: string, salarieId: string | null, _: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { m, sb } = await gestion();
    const x = await modifiable(sb, id), s = lireChamps(BLOCS_SALARIE, f);
    // le nom suffit pour enregistrer : le reste s'affiche en rouge et bloque seulement la signature et le dépôt
    if (!s.nom) return { erreur: "Écrivez au moins le nom de naissance pour enregistrer ce salarié." };
    if (salarieId) {
      const ligne = x.salaries_pdc.find((l) => l.id === salarieId);
      if (!ligne) return { erreur: "Ce salarié n'est plus dans la demande." };
      const { error } = await sb.from("salaries_pdc").update({ donnees: s, updated_at: new Date().toISOString() }).eq("id", salarieId);
      if (error) throw new Error(error.message);
      const { error: e2 } = await sb.from("apprenants").update(ident(s)).eq("id", ligne.apprenant_id);
      if (e2) throw new Error(e2.message);
    } else {
      const { data: a, error } = await sb.from("apprenants").insert({ ...ident(s), entreprise_id: x.dossiers.entreprise_id }).select("id").single();
      if (error) throw new Error(error.message);
      await rattacher(sb, x, a.id, s);
    }
    await journaliser(sb, m.id, "demande PDC", id, salarieId ? "salarié modifié" : "salarié ajouté");
    rafraichir(x);
    return { ...apresSaisie(BLOCS_SALARIE, { ...s, opco: x.donnees.opco ?? "" }, `${nomSalarie(s)} : enregistré.`), ajoute: !salarieId };
  });
}
async function rattacher(sb: Sb, x: Demande, apprenantId: string, s: Donnees) {
  const { error } = await sb.from("salaries_pdc").insert({ demande_id: x.id, apprenant_id: apprenantId, donnees: s });
  if (error) throw new Error(error.code === "23505" ? "Ce salarié est déjà dans la demande." : error.message);
  await sb.from("dossier_apprenants").upsert({ dossier_id: x.dossier_id, apprenant_id: apprenantId });
  await reporter(sb, x.dossier_id, x.donnees, x.salaries_pdc.length + 1);
}

/** Salarié déjà formé ou déjà connu de la même société : sa dernière fiche est reprise. */
export async function reprendreSalarie(id: string, _: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { m, sb } = await gestion();
    const x = await modifiable(sb, id), apprenant = champ(f, "apprenant_id");
    if (!apprenant || !x.dossiers.entreprise_id) return { erreur: "Choisissez un salarié." };
    const { data: a } = await sb.from("apprenants").select("id, nom, prenom, email, telephone, salaries_pdc(donnees, updated_at)").eq("id", apprenant).eq("entreprise_id", x.dossiers.entreprise_id).maybeSingle();
    if (!a) return { erreur: "Ce salarié n'a pas été trouvé dans cette société." };
    const fiche = (a.salaries_pdc as { donnees: Donnees; updated_at: string }[]).sort((p, q) => q.updated_at.localeCompare(p.updated_at))[0]?.donnees;
    await rattacher(sb, x, a.id, fiche ?? sansVide({ nom: a.nom, prenom: a.prenom, courriel: a.email, telephone: a.telephone }));
    await journaliser(sb, m.id, "demande PDC", id, "salarié ajouté");
    rafraichir(x);
    return { message: `${[a.prenom, a.nom].filter(Boolean).join(" ")} ajouté. Vérifiez sa fiche.` };
  });
}

export async function retirerSalarie(id: string, salarieId: string) {
  const { m, sb } = await gestion();
  const x = await modifiable(sb, id), s = x.salaries_pdc.find((l) => l.id === salarieId);
  if (!s) return;
  const { error } = await sb.from("salaries_pdc").delete().eq("id", salarieId);
  if (error) throw new Error(error.message);
  await sb.from("dossier_apprenants").delete().eq("dossier_id", x.dossier_id).eq("apprenant_id", s.apprenant_id);
  await reporter(sb, x.dossier_id, x.donnees, x.salaries_pdc.length - 1);
  await journaliser(sb, m.id, "demande PDC", id, "salarié retiré");
  rafraichir(x);
}

export async function faireSignerConvention(id: string, _e: Etat, _f: FormData): Promise<Etat> { // eslint-disable-line @typescript-eslint/no-unused-vars
  return essayer(async () => {
    const { m, sb } = await gestion();
    const x = await modifiable(sb, id), { organisme: o } = lireOrganisme(x.dossiers.organismes), d = x.donnees, salaries = parOrdre(x.salaries_pdc);
    const bloquants = aCorriger(x, aujourdhuiParis());
    if (bloquants.length) return { erreur: `La demande ne peut pas partir. À corriger :\n${bloquants.join("\n")}` };
    if (!d.signataire_email) return { erreur: "Il manque l'e-mail du dirigeant qui signe (rubrique La société)." };
    if (!o.representant_email) return { erreur: "Il manque l'e-mail du représentant de l'organisme (fiche de l'organisme)." };
    const { octets, zones } = await conventionPdc(d, salaries, o, aujourdhuiParis(), await lireProgramme(x));
    const echec = await lancerCircuit({ titre: `Convention de formation · ${d.denomination} · ${d.intitule}`, octets, dossierId: x.dossier_id, par: m.id, signataires: [
      { nom: d.signataire_nom, email: d.signataire_email, zone: zones.societe }, { nom: o.representant_nom, email: o.representant_email, zone: zones.organisme },
    ] });
    await journaliser(sb, m.id, "demande PDC", id, "signature demandée : convention");
    rafraichir(x);
    return echec ? { erreur: `La demande est créée, mais le mail n'est pas parti (${echec}). Copiez le lien dans le tableau.` } : { message: `Envoyé à ${d.signataire_nom}. ${o.representant_nom} recevra son lien ensuite.` };
  });
}

export async function annulerSignature(id: string, doc: "convention" | "certificats" | "attestations") {
  const { m, sb } = await gestion();
  const { d, signatures } = await lire(sb, id), groupe = circuits(signatures, doc)?.[0].groupe;
  if (doc === "convention" && d.dossiers.statut !== "a_preparer") throw new Error("La demande est déjà déposée.");
  if (!groupe) return;
  const { error } = await sb.from("signatures").update({ statut: "annule" }).eq("groupe", groupe).eq("dossier_id", d.dossier_id);
  if (error) throw new Error(error.message);
  await journaliser(sb, m.id, "demande PDC", id, "signature annulée", { groupe });
  rafraichir(d);
}

/** Dépôt fait sur le portail : le dossier passe à « Déposé » et les étapes suivantes deviennent des tâches. */
export async function noterDepotPdc(id: string, _: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { m, sb } = await gestion();
    const { d: x } = await lire(sb, id), d = x.donnees, le = champ(f, "date_depot");
    if (!le || le > aujourdhuiParis()) return { erreur: "Indiquez la date du dépôt." };
    if (f.get("signee") !== "on") return { erreur: "Cochez la case : la convention doit être signée, ou remplacée par un devis accepté." };
    // contrôlée à la date du dépôt, pas à celle de la saisie
    const bloquants = aCorriger(x, le);
    if (bloquants.length) return { erreur: `Le dossier ne peut pas être validé. À corriger :\n${bloquants.join("\n")}` };
    const { data: maj, error } = await sb.from("dossiers").update({ statut: "depose", date_depot: le, numero_financeur: champ(f, "numero") ?? x.dossiers.numero_financeur, updated_at: new Date().toISOString() }).eq("id", x.dossier_id).eq("statut", "a_preparer").select("id");
    if (error) throw new Error(error.message);
    if (!maj.length) return { erreur: "Le dépôt est déjà noté." };
    const pour = `${d.denomination}, ${d.intitule}`, tache = (titre: string, echeance: string) => ({ titre: `${titre} : ${pour}`, echeance, dossier_id: x.dossier_id, responsable: m.id, created_by: m.id });
    const { error: e2 } = await sb.from("taches").insert([
      tache(`Regarder la réponse de ${d.opco ?? "l'OPCO"}`, ajouterJours(le, 7)),
      ...(DATE.test(d.debut ?? "") ? [tache("Accord reçu ? Envoyer convocation, programme, règlement intérieur et livret d'accueil", ajouterJours(d.debut, -7))] : []),
      ...(DATE.test(d.fin ?? "") ? [tache("Heures suivies et résultats à noter, certificats et attestations à signer, puis facture au montant accordé", ajouterJours(d.fin, 1))] : []),
    ]);
    if (e2) throw new Error(e2.message);
    await journaliser(sb, m.id, "dossier", x.dossier_id, "dépôt noté");
    rafraichir(x);
    return { message: "Dépôt noté. Les tâches de suivi sont créées." };
  });
}

/** Crée la session d'émargement avec les dates et les salariés de la demande, ou y inscrit ceux qui manquent. */
export async function preparerEmargement(id: string, _: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { m, sb } = await gestion();
    const { d: x } = await lire(sb, id), d = x.donnees, seances = demiJournees(d);
    if (!x.salaries_pdc.length || !d.intitule || !seances) return { erreur: "Complétez d'abord l'intitulé, les dates, les horaires, la durée et les salariés." };
    let session = x.dossiers.session_id;
    if (!session) {
      const nom = champ(f, "formateur_nom");
      let formateur = champ(f, "formateur_id");
      if (!formateur && !nom) return { erreur: "Choisissez le formateur, ou écrivez son nom." };
      if (!formateur) {
        const { data: connu } = await sb.from("formateurs").select("id").eq("nom", nom!).limit(1);
        formateur = connu?.[0]?.id ?? null;
        if (!formateur) {
          const { data, error } = await sb.from("formateurs").insert({ nom, email: champ(f, "formateur_email")?.toLowerCase() ?? null }).select("id").single();
          if (error) throw new Error(error.message);
          formateur = data.id as string;
        }
      }
      const { data: s, error } = await sb.from("sessions").insert({
        intitule: `${d.intitule} · ${d.denomination}`.slice(0, 200), formation_id: x.dossiers.formations?.id ?? null, organisme_id: x.dossiers.organismes?.id ?? null, date_debut: d.debut, date_fin: d.fin,
        lieu: lieu(d), distanciel: d.modalite === "distance", formateur_id: formateur, demande_mail: f.get("demande_mail") === "on",
      }).select("id").single();
      if (error) throw new Error(error.message);
      const { error: e2 } = await sb.from("seances").insert(seances.map((q) => ({ ...q, session_id: s.id })));
      const { data: relie, error: e3 } = e2 ? { data: null, error: e2 } : await sb.from("dossiers").update({ session_id: s.id }).eq("id", x.dossier_id).is("session_id", null).select("id");
      if (e3 || !relie?.length) { await sb.from("sessions").delete().eq("id", s.id); throw new Error(e3?.message ?? "La session vient d'être créée par quelqu'un d'autre. Rechargez la page."); }
      session = s.id as string;
    }
    const { error } = await sb.from("session_apprenants").upsert(x.salaries_pdc.map((s) => ({ session_id: session, apprenant_id: s.apprenant_id })), { onConflict: "session_id,apprenant_id", ignoreDuplicates: true });
    if (error) throw new Error(error.message);
    await journaliser(sb, m.id, "demande PDC", id, "émargement préparé");
    rafraichir(x);
    return { message: "L'émargement est prêt." };
  });
}

/** Heures réellement suivies et résultat de chaque salarié. Les documents portent la date du jour : ils ne peuvent pas être antidatés. */
export async function enregistrerFin(id: string, _: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { m, sb } = await gestion();
    const { d: x, signatures } = await lire(sb, id), d = x.donnees, le = aujourdhuiParis();
    if (circuits(signatures, "certificats") || circuits(signatures, "attestations")) return { erreur: "Les documents sont signés ou en cours de signature. Annulez la signature avant de modifier." };
    if (!d.fin || le < d.fin) return { erreur: "La formation n'est pas terminée." };
    const session = await lireSession(sb, x.dossiers.session_id), fins: [string, Fin][] = [];
    for (const s of parOrdre(x.salaries_pdc)) {
      const nom = nomSalarie(s.donnees), heures = nombre(champ(f, `heures_${s.id}`) ?? ""), resultat = champ(f, `resultat_${s.id}`) ?? "", emargees = heuresEmargees(session, s.apprenant_id);
      if (heures == null || heures < 0) return { erreur: `${nom} : indiquez les heures suivies (0 si absent).` };
      if (heures > nombre(d.heures)!) return { erreur: `${nom} : pas plus de ${d.heures} heures, la durée prévue.` };
      if (emargees != null && heures > emargees) return { erreur: `${nom} : ${String(emargees).replace(".", ",")} heures sont émargées. Le certificat ne peut pas en indiquer plus.` };
      if (heures && !Object.hasOwn(RESULTATS, resultat)) return { erreur: `${nom} : choisissez le résultat de l'évaluation.` };
      if (heures && emargees == null && f.get("papier") !== "on") return { erreur: "Cochez la case : il faut avoir les feuilles d'émargement signées." };
      fins.push([s.id, { heures, resultat, le }]);
    }
    for (const [sid, fin] of fins) {
      const { error } = await sb.from("salaries_pdc").update({ fin }).eq("id", sid);
      if (error) throw new Error(error.message);
    }
    await journaliser(sb, m.id, "demande PDC", id, "fin de formation notée");
    rafraichir(x);
    return { message: "Enregistré. Les certificats et les attestations sont prêts." };
  });
}

/** Le représentant de l'organisme signe une fois les certificats, une fois les attestations : sa signature est posée sur chaque page. */
export async function faireSignerFin(id: string, _e: Etat, _f: FormData): Promise<Etat> { // eslint-disable-line @typescript-eslint/no-unused-vars
  return essayer(async () => {
    const { m, sb } = await gestion();
    const { d: x, signatures } = await lire(sb, id), d = x.donnees, { organisme: o } = lireOrganisme(x.dossiers.organismes), formes = stagiairesFormes(parOrdre(x.salaries_pdc));
    if (!formes.length) return { erreur: "Enregistrez d'abord les heures suivies et les résultats." };
    if (!o.representant_email) return { erreur: "Il manque l'e-mail du représentant de l'organisme (fiche de l'organisme)." };
    let echec: string | null = null;
    for (const [doc, titre, creer] of [["certificats", "Certificats de réalisation", certificatsPdc], ["attestations", "Attestations de formation", attestationsPdc]] as const) {
      if (circuits(signatures, doc)) continue;
      const { octets, zones } = await creer(d, formes, o);
      echec = await lancerCircuit({ titre: `${titre} · ${d.denomination} · ${d.intitule}`, octets, dossierId: x.dossier_id, par: m.id, signataires: [{ nom: o.representant_nom, email: o.representant_email, zone: zones }] }) ?? echec;
    }
    await journaliser(sb, m.id, "demande PDC", id, "signature demandée : certificats et attestations");
    rafraichir(x);
    return echec ? { erreur: `Les documents sont créés, mais le mail n'est pas parti (${echec}). Copiez les liens dans le tableau.` } : { message: `Envoyé à ${o.representant_nom} : deux documents à signer.` };
  });
}
