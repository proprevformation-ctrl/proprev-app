"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { garantirAcces, lienEspace } from "@/lib/acces";
import { moi, peutEcrire } from "@/lib/auth";
import { ajouterJours, joursFeries } from "@/lib/dates";
import { champ } from "@/lib/format";
import { journaliser } from "@/lib/journal";
import { envoyerMail } from "@/lib/mail";
import { empreinte } from "@/lib/signature";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServeur } from "@/lib/supabase/server";

async function gestion() {
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) throw new Error("Réservé à la direction et à la gestion.");
  return { m, sb: await supabaseServeur() };
}
function retour(id: string, type: "erreur" | "ok", texte: string): never {
  redirect(`/sessions/${id}?${type}=${encodeURIComponent(texte)}`);
}

/** Demi-journées d'une période, selon les jours de la semaine et les horaires cochés dans le formulaire. */
function demiJournees(f: FormData, debut: string, fin: string): { erreur: string } | { seances: { date: string; debut: string; fin: string }[] } {
  if (fin < debut) return { erreur: "Le dernier jour doit être après le premier jour." };
  const demi = [["matin_debut", "matin_fin"], ["aprem_debut", "aprem_fin"]].map(([a, b]) => [champ(f, a), champ(f, b)]).filter((x): x is [string, string] => Boolean(x[0] && x[1]));
  if (!demi.length) return { erreur: "Indiquez au moins un horaire de demi-journée." };
  if (demi.some(([a, b]) => b <= a)) return { erreur: "Un horaire de fin doit être après son horaire de début." };
  const jours = f.getAll("jours").map(Number), feries = f.get("feries") === "on";
  const seances: { date: string; debut: string; fin: string }[] = [];
  for (let j = debut; j <= fin; j = ajouterJours(j, 1)) {
    if (!jours.includes(new Date(j + "T00:00:00Z").getUTCDay()) || (!feries && joursFeries(Number(j.slice(0, 4))).includes(j))) continue;
    demi.forEach(([a, b]) => seances.push({ date: j, debut: a, fin: b }));
    if (seances.length > 800) return { erreur: "La période est trop longue. Créez les demi-journées en plusieurs fois." };
  }
  return seances.length ? { seances } : { erreur: "Aucun jour ne correspond : vérifiez les dates et les jours de la semaine." };
}

export async function creerSession(f: FormData) {
  const { m, sb } = await gestion();
  const debut = champ(f, "date_debut"), fin = champ(f, "date_fin"), intitule = champ(f, "intitule");
  const refus = (t: string): never => redirect(`/sessions?erreur=${encodeURIComponent(t)}`);
  if (!intitule || !debut || !fin) return refus("Intitulé et dates sont obligatoires.");
  const p = demiJournees(f, debut, fin);
  if ("erreur" in p) return refus(p.erreur);
  const seances = p.seances;
  const { data, error } = await sb.from("sessions").insert({
    intitule, date_debut: debut, date_fin: fin, lieu: champ(f, "lieu"), distanciel: f.get("distanciel") === "on",
    organisme_id: champ(f, "organisme_id"), formateur_id: champ(f, "formateur_id"), demande_mail: f.get("demande_mail") === "on",
  }).select("id").single();
  if (error) return refus(error.message);
  if (seances.length) {
    const { error: e2 } = await sb.from("seances").insert(seances.map((s) => ({ ...s, session_id: data.id })));
    if (e2) { await sb.from("sessions").delete().eq("id", data.id); return refus(e2.message); }
  }
  await journaliser(sb, m.id, "session", data.id, "création", { seances: seances.length });
  redirect(`/sessions/${data.id}`);
}

export async function modifierSession(id: string, f: FormData) {
  const { sb } = await gestion();
  const { error } = await sb.from("sessions").update({
    intitule: champ(f, "intitule") ?? undefined, lieu: champ(f, "lieu"), distanciel: f.get("distanciel") === "on", organisme_id: champ(f, "organisme_id"),
    formateur_id: champ(f, "formateur_id"), demande_mail: f.get("demande_mail") === "on",
  }).eq("id", id);
  if (error) retour(id, "erreur", error.message);
  retour(id, "ok", "Session enregistrée.");
}

export async function ajouterSeance(id: string, f: FormData) {
  const { sb } = await gestion();
  const { error } = await sb.from("seances").insert({ session_id: id, date: champ(f, "date"), debut: champ(f, "debut"), fin: champ(f, "fin"), formateur_id: champ(f, "formateur_id") });
  if (error) retour(id, "erreur", error.code === "23505" ? "Cette demi-journée existe déjà." : "Vérifiez la date et les horaires.");
  revalidatePath(`/sessions/${id}`);
}

export async function ajouterPeriode(id: string, f: FormData) {
  const { m, sb } = await gestion();
  const du = champ(f, "du"), au = champ(f, "au");
  if (!du || !au) return retour(id, "erreur", "Indiquez le premier et le dernier jour.");
  const p = demiJournees(f, du, au);
  if ("erreur" in p) return retour(id, "erreur", p.erreur);
  const { data, error } = await sb.from("seances").upsert(p.seances.map((s) => ({ ...s, session_id: id })), { onConflict: "session_id,date,debut", ignoreDuplicates: true }).select("id");
  if (error) return retour(id, "erreur", error.message);
  await journaliser(sb, m.id, "session", id, "demi-journées créées", { du, au, nombre: data.length });
  retour(id, "ok", `${data.length} demi-journée(s) créée(s).${data.length < p.seances.length ? " Les autres existaient déjà." : ""}`);
}

/** Retire les demi-journées d'une période, sauf celles qui ont une signature (même annulée) ou une feuille papier. */
export async function supprimerPeriode(id: string, f: FormData) {
  const { m, sb } = await gestion();
  const du = champ(f, "du"), au = champ(f, "au");
  if (!du || !au) return retour(id, "erreur", "Indiquez le premier et le dernier jour.");
  const { data } = await sb.from("seances").select("id, emargements(id), documents_session(id)").eq("session_id", id).gte("date", du).lte("date", au).is("cloturee_le", null);
  const libres = (data ?? []).filter((x) => !x.emargements.length && !x.documents_session.length).map((x) => x.id);
  for (let i = 0; i < libres.length; i += 100) {
    const { error } = await sb.from("seances").delete().in("id", libres.slice(i, i + 100));
    if (error) return retour(id, "erreur", "Une signature vient d'arriver. Rechargez la page et recommencez.");
  }
  await journaliser(sb, m.id, "session", id, "demi-journées supprimées", { du, au, nombre: libres.length });
  retour(id, "ok", `${libres.length} demi-journée(s) supprimée(s). Celles qui ont une signature ou une feuille sont gardées.`);
}

export async function supprimerSeance(id: string, seance: string) {
  const { sb } = await gestion();
  const { error } = await sb.from("seances").delete().eq("id", seance);
  if (error) retour(id, "erreur", "Cette demi-journée a déjà des signatures ou une feuille : elle ne peut pas être supprimée.");
  revalidatePath(`/sessions/${id}`);
}

/** Inscrit des apprenants : existants, repris d'un dossier, ou collés dans une liste « Prénom ; Nom ; e-mail ». */
export async function inscrire(id: string, f: FormData) {
  const { m, sb } = await gestion();
  const ids = new Set<string>();
  const existant = champ(f, "apprenant_id"), dossier = champ(f, "dossier_id"), liste = champ(f, "liste");
  if (existant) ids.add(existant);
  if (dossier) {
    const { data } = await sb.from("dossier_apprenants").select("apprenant_id").eq("dossier_id", dossier);
    (data ?? []).forEach((x) => ids.add(x.apprenant_id));
    await sb.from("dossiers").update({ session_id: id }).eq("id", dossier).is("session_id", null);
  }
  const lignes = (liste ?? "").split(/\r?\n/).map((l) => l.split(/[;\t]/).map((x) => x.trim())).filter((l) => l.some(Boolean));
  const fausses = lignes.filter((l) => !l[0] || !l[1] || (l[2] && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(l[2])));
  if (fausses.length) retour(id, "erreur", `Ligne à corriger : « ${fausses[0].join(" ; ")} ». Format attendu : Prénom ; Nom ; e-mail.`);
  if (lignes.length) {
    const { data, error } = await sb.from("apprenants").insert(lignes.map(([prenom, nom, email]) => ({ prenom, nom, email: email?.toLowerCase() || null }))).select("id");
    if (error) retour(id, "erreur", error.message);
    data!.forEach((x) => ids.add(x.id));
  }
  if (!ids.size) retour(id, "erreur", "Aucun apprenant à inscrire.");
  const { error } = await sb.from("session_apprenants").upsert([...ids].map((a) => ({ session_id: id, apprenant_id: a })), { onConflict: "session_id,apprenant_id", ignoreDuplicates: true });
  if (error) retour(id, "erreur", error.message);
  await journaliser(sb, m.id, "session", id, "inscription", { nombre: ids.size });
  retour(id, "ok", `${ids.size} apprenant(s) inscrit(s).`);
}

/** Coordonnées et pièces manquantes d'un participant, corrigées depuis la session. */
export async function modifierParticipant(id: string, apprenant: string, f: FormData) {
  const { m, sb } = await gestion();
  const nom = champ(f, "nom"), email = champ(f, "email")?.toLowerCase() ?? null, pieces = champ(f, "pieces_manquantes");
  if (!nom) return retour(id, "erreur", "Le nom est obligatoire.");
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return retour(id, "erreur", "L'adresse mail n'est pas valable.");
  if (pieces && /(?:\d[\s.]*){13}/.test(pieces)) return retour(id, "erreur", "N'écrivez pas de numéro de sécurité sociale ici : notez seulement qu'il manque.");
  const { data: avant } = await sb.from("session_apprenants").select("apprenants(etat_dossier, pieces_manquantes)").eq("session_id", id).eq("apprenant_id", apprenant).maybeSingle();
  if (!avant) return retour(id, "erreur", "Cette personne n'est pas inscrite à la session.");
  const a = avant.apprenants as unknown as { etat_dossier: string; pieces_manquantes: string | null };
  const etat_dossier = a.etat_dossier === "Abandon" ? "Abandon" : pieces ? "À compléter" : a.pieces_manquantes ? "Complet" : a.etat_dossier;
  const { error } = await sb.from("apprenants").update({ nom, prenom: champ(f, "prenom"), email, telephone: champ(f, "telephone"), pieces_manquantes: pieces, etat_dossier, ...(f.has("entreprise_id") && { entreprise_id: champ(f, "entreprise_id") }) }).eq("id", apprenant);
  if (error) return retour(id, "erreur", error.message);
  await journaliser(sb, m.id, "apprenant", apprenant, "modification", { session: id });
  retour(id, "ok", "Participant enregistré.");
}

export async function desinscrire(id: string, apprenant: string) {
  const { m, sb } = await gestion();
  const { data: signes } = await sb.from("emargements").select("id, seances!inner(session_id)").eq("apprenant_id", apprenant).eq("seances.session_id", id).is("annule_le", null).limit(1);
  if (signes?.length) retour(id, "erreur", "Cette personne a déjà signé : elle reste sur la feuille d'émargement.");
  await sb.from("session_apprenants").delete().eq("session_id", id).eq("apprenant_id", apprenant);
  await journaliser(sb, m.id, "session", id, "désinscription", { apprenant });
  revalidatePath(`/sessions/${id}`);
}

type Personne = { type: "apprenant" | "formateur"; id: string };
async function envoyerLien(p: Personne, intitule: string) {
  const { sb } = await gestion();
  const { data } = await sb.from(p.type === "apprenant" ? "apprenants" : "formateurs").select("nom, email").eq("id", p.id).single();
  if (!data?.email) return "sans" as const;
  const a = await garantirAcces(sb, p.type, p.id);
  try {
    await envoyerMail({
      a: data.email, sujet: `Votre espace ${p.type} : ${intitule}`,
      texte: `Bonjour,\n\nVoici votre espace personnel pour « ${intitule} » :\n${lienEspace(a.jeton)}\n\n${p.type === "apprenant" ? "Vous y trouverez vos présences à signer, vos cours en ligne et vos documents." : "Vous y trouverez vos séances, le QR code à afficher en classe et la liste des présents."}\n\nCe lien vous est propre : gardez-le et ne le transférez pas.\n\nBien cordialement,\nL'équipe Proprev Formation`,
    });
  } catch { return "echec" as const; }
  await sb.from("acces").update({ envoye_le: new Date().toISOString() }).eq("id", a.id);
  return "ok" as const;
}

export async function envoyerLiens(id: string, seul: Personne | null) {
  const { m, sb } = await gestion();
  const [{ data: s }, { data: ins }] = await Promise.all([
    sb.from("sessions").select("intitule, formateur_id").eq("id", id).single(),
    sb.from("session_apprenants").select("apprenant_id").eq("session_id", id),
  ]);
  if (!s) retour(id, "erreur", "Session introuvable.");
  const tous: Personne[] = seul ? [seul] : [...(ins ?? []).map((x): Personne => ({ type: "apprenant", id: x.apprenant_id })), ...(s!.formateur_id ? [{ type: "formateur" as const, id: s!.formateur_id }] : [])];
  const res: string[] = [];
  for (let i = 0; i < tous.length; i += 4) res.push(...await Promise.all(tous.slice(i, i + 4).map((p) => envoyerLien(p, s!.intitule))));
  const n = (r: string) => res.filter((x) => x === r).length;
  await journaliser(sb, m.id, "session", id, "liens envoyés", { envoyes: n("ok"), echecs: n("echec") });
  retour(id, n("ok") === tous.length ? "ok" : "erreur", `${n("ok")} lien(s) envoyé(s).${n("sans") ? ` ${n("sans")} sans adresse e-mail.` : ""}${n("echec") ? ` ${n("echec")} en échec : réessayez.` : ""}`);
}

/** Remplace un lien perdu ou partagé : l'ancien ne marche plus. */
export async function remplacerLien(id: string, p: Personne) {
  const { m, sb } = await gestion();
  await sb.from("acces").update({ revoque_le: new Date().toISOString() }).eq(`${p.type}_id`, p.id).is("revoque_le", null);
  await garantirAcces(sb, p.type, p.id);
  await journaliser(sb, m.id, "acces", p.id, "lien remplacé", { type: p.type });
  retour(id, "ok", "Nouveau lien créé. L'ancien ne marche plus.");
}

export async function partagerDocument(id: string, f: FormData) {
  const { m, sb } = await gestion();
  const fichier = f.get("fichier"), titre = champ(f, "titre");
  if (!(fichier instanceof File) || !fichier.size || !titre) retour(id, "erreur", "Titre et fichier PDF sont obligatoires.");
  const x = fichier as File;
  if (x.type !== "application/pdf" || x.size > 3.9e6) retour(id, "erreur", "Le document doit être un PDF de moins de 4 Mo.");
  const octets = new Uint8Array(await x.arrayBuffer());
  const chemin = `sessions/${id}/${crypto.randomUUID()}.pdf`;
  const { error: e1 } = await supabaseAdmin().storage.from("documents").upload(chemin, octets, { contentType: "application/pdf" });
  if (e1) retour(id, "erreur", e1.message);
  const { error } = await sb.from("documents_session").insert({ session_id: id, type: "partage", titre, fichier: chemin, empreinte: empreinte(octets), depose_par: m.nom });
  if (error) retour(id, "erreur", error.message);
  retour(id, "ok", "Document partagé dans les espaces.");
}

export async function choisirCours(id: string, f: FormData) {
  const { sb } = await gestion();
  const cours = champ(f, "cours_id");
  if (cours) await sb.from("session_cours").upsert({ session_id: id, cours_id: cours }, { onConflict: "session_id,cours_id", ignoreDuplicates: true });
  revalidatePath(`/sessions/${id}`);
}
export async function retirerCours(id: string, cours: string) {
  const { sb } = await gestion();
  await sb.from("session_cours").delete().eq("session_id", id).eq("cours_id", cours);
  revalidatePath(`/sessions/${id}`);
}

export async function modifierOrganisme(id: string, f: FormData) {
  const { m, sb } = await gestion();
  const { error } = await sb.from("organismes").update({ siret: champ(f, "siret"), nda: champ(f, "nda"), adresse: champ(f, "adresse") }).eq("id", id);
  if (error) redirect(`/sessions?erreur=${encodeURIComponent(error.message)}`);
  await journaliser(sb, m.id, "organisme", id, "modification");
  revalidatePath("/sessions");
}
