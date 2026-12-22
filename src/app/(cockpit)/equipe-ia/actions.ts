"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AGENTS_QUOTIDIENS } from "@/data/agents";
import { OPCOS } from "@/data/opco";
import { iaBranchee, iaDisponible, rediger } from "@/lib/agents/claude";
import { nouvelleCle } from "@/lib/agents/acces";
import { fairePasserAgents } from "@/lib/agents/passage";
import type { Mail, Note, Tache } from "@/lib/agents/regles";
import { moi } from "@/lib/auth";
import { ajouterJours, aujourdhuiParis } from "@/lib/dates";
import { champ, dateFr, STATUTS_DOSSIER, TYPES_DOSSIER } from "@/lib/format";
import { journaliser } from "@/lib/journal";
import { supabaseServeur } from "@/lib/supabase/server";

export type Etat = { message?: string; erreur?: string } | undefined;

async function membre() {
  const m = await moi();
  if (m.role === "formateur") throw new Error("Réservé à l'équipe administrative et commerciale.");
  return m;
}

/** Réserve la proposition pour qu'un double clic ou deux personnes ne la valident pas deux fois. */
async function reserver(sb: Awaited<ReturnType<typeof supabaseServeur>>, id: string, qui: string, valeurs: Record<string, unknown>) {
  const { data, error } = await sb.from("propositions_ia")
    .update({ ...valeurs, traite_par: qui, traite_le: new Date().toISOString() })
    .eq("id", id).eq("statut", "a_valider").select("id");
  if (error) throw new Error(error.message);
  return Boolean(data?.length);
}
const DEJA = "Cette proposition a déjà été traitée. Rechargez la page.";

export async function validerProposition(id: string, _e: Etat, f: FormData): Promise<Etat> {
  const m = await membre();
  const sb = await supabaseServeur();
  const { data: p } = await sb.from("propositions_ia").select("type, contenu, agent, dossier_id, entreprise_id").eq("id", id).maybeSingle();
  if (!p) return { erreur: DEJA };

  let table: string, ligne: Record<string, unknown>, contenu: Mail | Tache | Note;
  if (p.type === "mail") {
    const mail = { destinataire: champ(f, "destinataire") ?? "", sujet: champ(f, "sujet") ?? "", corps: champ(f, "corps")?.replace(/\r\n/g, "\n") ?? "" };
    if (!mail.destinataire || !mail.sujet || !mail.corps) return { erreur: "Destinataire, objet et message sont obligatoires." };
    if (/\[à compléter\]/i.test(mail.sujet + mail.corps)) return { erreur: "Remplacez d'abord les passages [à compléter]." };
    contenu = mail;
    table = "mails_programmes";
    ligne = { ...mail, envoyer_le: new Date().toISOString() };
  } else if (p.type === "note") {
    return validerNote(sb, m.id, id, p.entreprise_id, p.contenu as Note, champ(f, "texte")?.replace(/\r\n/g, "\n") ?? "");
  } else {
    const tache = { titre: champ(f, "titre") ?? "", echeance: champ(f, "echeance"), responsable: champ(f, "responsable") };
    if (!tache.titre) return { erreur: "Le titre de la tâche est obligatoire." };
    contenu = tache;
    table = "taches";
    ligne = { ...tache, responsable: tache.responsable ?? m.id };
  }
  const avant = p.contenu as Record<string, unknown>;
  const modifiee = Object.entries(contenu).some(([k, v]) => (v ?? null) !== (avant[k] ?? null));
  if (!(await reserver(sb, id, m.id, { statut: "validee", contenu, modifiee }))) return { erreur: DEJA };
  const { error } = await sb.from(table).insert({ ...ligne, dossier_id: p.dossier_id, entreprise_id: p.entreprise_id, created_by: m.id });
  if (error) {
    await sb.from("propositions_ia").update({ statut: "a_valider", contenu: avant, modifiee: null, traite_par: null, traite_le: null }).eq("id", id);
    return { erreur: error.message };
  }
  await journaliser(sb, m.id, "proposition_ia", id, "validation", { agent: p.agent, type: p.type, modifiee });
  revalidatePath("/equipe-ia");
}

/** Ajoute la fiche relue aux notes de l'entreprise, sans toucher à ce qui y est déjà. */
async function validerNote(sb: Awaited<ReturnType<typeof supabaseServeur>>, qui: string, id: string, entrepriseId: string, avant: Note, texte: string): Promise<Etat> {
  if (!texte) return { erreur: "La fiche est vide." };
  const { data: e } = await sb.from("entreprises").select("notes").eq("id", entrepriseId).maybeSingle();
  if (!e) return { erreur: "Entreprise introuvable." };
  if (!(await reserver(sb, id, qui, { statut: "validee", contenu: { texte }, modifiee: texte !== avant.texte }))) return { erreur: DEJA };
  const notes = [e.notes, `Fiche avant appel du ${dateFr(aujourdhuiParis())}\n${texte}`].filter(Boolean).join("\n\n");
  const { data: faite, error } = await sb.from("entreprises").update({ notes }).eq("id", entrepriseId).select("id");
  if (error || !faite.length) {
    await sb.from("propositions_ia").update({ statut: "a_valider", contenu: avant, modifiee: null, traite_par: null, traite_le: null }).eq("id", id);
    return { erreur: error?.message ?? "Vous n'avez pas le droit de modifier cette entreprise." };
  }
  await journaliser(sb, qui, "proposition_ia", id, "validation", { agent: "prospection", type: "note" });
  revalidatePath("/equipe-ia");
}

/** Crée la clé des agents Claude et coupe les précédentes. Elle ne s'affiche qu'une fois. */
export async function creerCleClaude(): Promise<{ cle?: string; erreur?: string }> {
  const m = await moi();
  if (m.role !== "direction") return { erreur: "Réservé à la direction." };
  const sb = await supabaseServeur();
  const { error: e1 } = await sb.from("acces_agents").update({ revoque_le: new Date().toISOString() }).is("revoque_le", null);
  if (e1) return { erreur: e1.message };
  const { cle, empreinte } = nouvelleCle();
  const { error } = await sb.from("acces_agents").insert({ empreinte, created_by: m.id });
  if (error) return { erreur: error.message };
  await journaliser(sb, m.id, "acces_agents", null, "création de la clé");
  return { cle };
}

export async function couperClaude() {
  const m = await moi();
  if (m.role !== "direction") throw new Error("Réservé à la direction.");
  const sb = await supabaseServeur();
  const { error } = await sb.from("acces_agents").update({ revoque_le: new Date().toISOString() }).is("revoque_le", null);
  if (error) throw new Error(error.message);
  await journaliser(sb, m.id, "acces_agents", null, "accès coupé");
  revalidatePath("/equipe-ia");
}

export async function refuserProposition(id: string) {
  const m = await membre();
  const sb = await supabaseServeur();
  if (await reserver(sb, id, m.id, { statut: "refusee" })) await journaliser(sb, m.id, "proposition_ia", id, "refus");
  revalidatePath("/equipe-ia");
}

/** Crée d'un coup les tâches affichées. Les mails, eux, se valident toujours un par un. */
export async function creerToutesLesTaches(ids: string[]) {
  const m = await membre();
  const sb = await supabaseServeur();
  const { data } = await sb.from("propositions_ia").select("id, agent, contenu, dossier_id, entreprise_id").in("id", ids).eq("type", "tache").eq("statut", "a_valider");
  for (const p of data ?? []) {
    if (!(await reserver(sb, p.id, m.id, { statut: "validee", modifiee: false }))) continue;
    const t = p.contenu as Tache;
    const { error } = await sb.from("taches").insert({ ...t, responsable: t.responsable ?? m.id, dossier_id: p.dossier_id, entreprise_id: p.entreprise_id, created_by: m.id });
    if (error) {
      await sb.from("propositions_ia").update({ statut: "a_valider", modifiee: null, traite_par: null, traite_le: null }).eq("id", p.id);
      throw new Error(error.message);
    }
    await journaliser(sb, m.id, "proposition_ia", p.id, "validation", { agent: p.agent, type: "tache", groupee: true });
  }
  revalidatePath("/equipe-ia");
}

export async function lancerAgents(): Promise<Etat> {
  const m = await membre();
  if (m.role === "commercial") return { erreur: "Réservé à la direction et à la gestion." };
  try {
    const { nouvelles, erreurs } = await fairePasserAgents(await supabaseServeur());
    revalidatePath("/equipe-ia");
    if (erreurs.length) return { erreur: `Passage incomplet. ${erreurs.join(" ; ")}` };
    return { message: nouvelles ? `${nouvelles} nouvelle${nouvelles > 1 ? "s" : ""} proposition${nouvelles > 1 ? "s" : ""}.` : "Rien de nouveau : tout est à jour." };
  } catch (e) {
    return { erreur: (e as Error).message };
  }
}

export async function reglerAgent(code: string, actif: boolean) {
  const m = await moi();
  if (m.role !== "direction") throw new Error("Réservé à la direction.");
  if (!AGENTS_QUOTIDIENS.includes(code)) return;
  const sb = await supabaseServeur();
  const { error } = await sb.from("agents_ia").upsert({ code, actif, modifie_par: m.id, modifie_le: new Date().toISOString() });
  if (error) throw new Error(error.message);
  await journaliser(sb, m.id, "agent_ia", code, actif ? "mise en marche" : "arrêt");
  revalidatePath("/equipe-ia");
}

export async function demanderRedaction(_e: Etat, f: FormData): Promise<Etat> {
  const m = await membre();
  const consigne = champ(f, "consigne")?.slice(0, 2000);
  if (!consigne) return { erreur: "Dites en une phrase ce que le mail doit dire." };
  const sb = await supabaseServeur();
  const [genre, cible] = (champ(f, "cible") ?? "").split(":");
  let entrepriseId = genre === "entreprise" ? cible : null;
  const contexte: string[] = [];
  if (genre === "dossier") {
    const { data: d } = await sb.from("dossiers").select("reference, type, statut, financeur, date_debut, date_fin, entreprise_id").eq("id", cible).maybeSingle();
    if (!d) return { erreur: "Dossier introuvable." };
    entrepriseId = d.entreprise_id;
    contexte.push(`Dossier ${d.reference ?? "sans référence"} : ${TYPES_DOSSIER[d.type]}, statut ${STATUTS_DOSSIER[d.statut]}, financeur ${d.financeur ?? "non précisé"}, formation du ${dateFr(d.date_debut)} au ${dateFr(d.date_fin)}.`);
  }
  let destinataire = "";
  if (entrepriseId) {
    const { data: e } = await sb.from("entreprises").select("nom, activite, contacts(email, desinscrit)").eq("id", entrepriseId).maybeSingle();
    if (e) {
      contexte.push(`Entreprise : ${e.nom}${e.activite ? `, activité : ${e.activite}` : ""}.`);
      destinataire = e.contacts.find((c) => c.email && !c.desinscrit)?.email ?? "";
    }
  }
  const commun = {
    agent: "redacteur", type: "mail", cle: `redacteur:${crypto.randomUUID()}`, pourquoi: `Demande de ${m.nom} : ${consigne}`, priorite: 1, created_by: m.id,
    dossier_id: genre === "dossier" ? cible : null, entreprise_id: entrepriseId,
  };
  if (!iaBranchee()) {
    const { data: claude } = await sb.rpc("agents_claude_etat").maybeSingle<{ relie: boolean }>();
    if (!claude?.relie) return { erreur: "Claude n'est pas encore relié au Cockpit." };
    const { error } = await sb.from("propositions_ia").insert({
      ...commun, titre: `Mail demandé : ${consigne.slice(0, 80)}`, statut: "a_rediger", contenu: { destinataire, sujet: "", corps: "" },
      consigne: [consigne, ...contexte].join("\n"),
    });
    if (error) return { erreur: error.message };
    revalidatePath("/equipe-ia");
    return { message: "Demande notée. Claude l'écrira à son prochain passage, puis vous la relirez ici." };
  }
  try {
    if (!(await iaDisponible())) return { erreur: "L'écriture par l'IA n'est pas disponible : clé absente ou plafond du mois atteint." };
    const mail = await rediger("redacteur", consigne, contexte.join("\n") || undefined);
    const { error } = await sb.from("propositions_ia").insert({
      ...commun, titre: mail.sujet, contenu: { destinataire, ...mail }, redige_par: "claude",
    });
    if (error) return { erreur: error.message };
  } catch (e) {
    console.error("rédaction IA", e);
    return { erreur: "L'IA n'a pas pu écrire ce mail. Réessayez dans un instant." };
  }
  revalidatePath("/equipe-ia");
  return { message: "Brouillon prêt : relisez-le dans la liste ci-dessous." };
}

export async function reglerAccesOpco(nom: string, f: FormData) {
  const m = await membre();
  const statut = champ(f, "statut");
  if (!OPCOS.some((o) => o.nom === nom) || !statut) return;
  const sb = await supabaseServeur();
  const { error } = await sb.from("acces_opco").upsert({ opco: nom, statut, note: champ(f, "note"), modifie_par: m.id, modifie_le: new Date().toISOString() });
  if (error) throw new Error(error.message);
  await journaliser(sb, m.id, "acces_opco", nom, statut);
  revalidatePath("/equipe-ia/opco");
}

const Prospect = z.object({
  siret: z.string().regex(/^\d{14}$/), nom: z.string().min(1).max(300), adresse: z.string().max(500).nullable(), ville: z.string().nullable(),
  activite: z.string().max(20).nullable(), idcc: z.string().max(200).nullable(), dirigeant: z.string().max(300).nullable(),
});

/** Crée la fiche entreprise et une affaire à appeler demain. Aucun mail n'est envoyé. */
export async function ajouterProspects(offre: string, _e: Etat, f: FormData): Promise<Etat> {
  const m = await membre();
  const fiches: z.infer<typeof Prospect>[] = [];
  try {
    for (const x of f.getAll("fiche").slice(0, 25)) fiches.push(Prospect.parse(JSON.parse(String(x))));
  } catch {
    return { erreur: "Liste illisible : relancez la recherche." };
  }
  if (!fiches.length) return { erreur: "Cochez au moins une entreprise." };
  const sb = await supabaseServeur();
  const { data: deja, error: e0 } = await sb.from("entreprises").select("siret").in("siret", fiches.map((x) => x.siret));
  if (e0) return { erreur: e0.message };
  const connus = new Set((deja ?? []).map((x) => x.siret));
  const jour = aujourdhuiParis();
  const { data: creees, error } = await sb.from("entreprises").insert(fiches.filter((x) => !connus.has(x.siret)).map((x) => ({
    nom: x.nom, siret: x.siret, adresse: x.adresse, activite: x.activite, idcc: x.idcc, dirigeant: x.dirigeant, created_by: m.id,
    notes: `Trouvée dans l'annuaire officiel des entreprises le ${dateFr(jour)}.`,
  }))).select("id");
  if (error) return { erreur: error.message };
  if (!creees.length) return { erreur: "Ces entreprises sont déjà dans le Cockpit." };
  const { error: e2 } = await sb.from("affaires").insert(creees.map((x) => ({
    entreprise_id: x.id, titre: offre, etape: "prospect", prochaine_action: "Premier appel", prochaine_date: ajouterJours(jour, 1), responsable: m.id,
  })));
  if (e2) return { erreur: `Entreprises ajoutées, mais pas les affaires : ${e2.message}` };
  await journaliser(sb, m.id, "entreprise", null, "ajout de prospects", { nombre: creees.length, offre });
  revalidatePath("/equipe-ia/entreprises");
  return { message: `${creees.length} entreprise${creees.length > 1 ? "s ajoutées" : " ajoutée"} dans Affaires, à appeler demain.` };
}

export async function modifierOrganisme(id: string, f: FormData) {
  const m = await membre();
  const sb = await supabaseServeur();
  const { error } = await sb.from("organismes").update({ siret: champ(f, "siret"), nda: champ(f, "nda"), qualiopi: champ(f, "qualiopi") }).eq("id", id);
  if (error) throw new Error(error.message);
  await journaliser(sb, m.id, "organisme", id, "modification");
  revalidatePath("/equipe-ia/opco");
}
