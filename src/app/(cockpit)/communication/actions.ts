"use server";
import { revalidatePath } from "next/cache";
import { agentPar, sujetPar, sujetsDe, type Reseau } from "@/data/communication";
import { moi, peutEcrire } from "@/lib/auth";
import { heureParis } from "@/lib/dates";
import { champ } from "@/lib/format";
import { journaliser } from "@/lib/journal";
import { lundiProchain, preparerSemaine, rediger } from "@/lib/communication/agents";
import { bloque, controlerPost } from "@/lib/communication/controles";
import { supabaseServeur } from "@/lib/supabase/server";

type Etat = { message?: string; erreur?: string } | undefined;
const OUVERTS = ["brouillon", "refuse", "erreur", "valide"];

async function acces(domaine: "crm" | "tout") {
  const m = await moi();
  if (!peutEcrire(m.role, domaine)) throw new Error("Votre rôle ne permet pas cette action.");
  return { m, sb: await supabaseServeur() };
}

export async function preparer(): Promise<Etat> {
  const { m, sb } = await acces("crm");
  try {
    const n = await preparerSemaine(sb, lundiProchain(), m.id);
    revalidatePath("/communication");
    return { message: n ? `${n} brouillons sont prêts à relire.` : "La semaine prochaine est déjà préparée." };
  } catch (e) { return { erreur: (e as Error).message }; }
}

export async function ecrirePost(_e: Etat, f: FormData): Promise<Etat> {
  const { m, sb } = await acces("crm");
  const a = agentPar(champ(f, "cible") ?? "");
  const s = sujetPar(champ(f, "sujet") ?? "");
  const quand = champ(f, "prevue_le");
  if (!a || !s || !quand) return { erreur: "Choisissez l'agent, le sujet et la date." };
  if (!sujetsDe(a).includes(s)) return { erreur: `${a.nom} ne traite pas ce sujet. Choisissez-en un autre.` };
  const { data: passes } = await sb.from("publications").select("texte").eq("cible", a.cible).eq("reseau", "linkedin").order("created_at", { ascending: false }).limit(4);
  const { count } = await sb.from("publications").select("id", { count: "exact", head: true }).eq("cible", a.cible).eq("sujet", s.code).eq("reseau", "linkedin");
  const textes = await rediger(a, s, count ?? 0, (passes ?? []).map((p) => p.texte));
  const { error } = await sb.from("publications").insert(textes.map((t) => ({ ...t, cible: a.cible, sujet: s.code, prevue_le: heureParis(quand), created_by: m.id })));
  if (error) return { erreur: error.message };
  revalidatePath("/communication");
  return { message: "Les deux brouillons sont prêts à relire." };
}

/** Enregistre les corrections et, si demandé, valide : seul un texte relu par la direction ou la gestion peut partir. */
export async function enregistrerPost(id: string, _e: Etat, f: FormData): Promise<Etat> {
  const valider = f.get("geste") === "valider";
  const { m, sb } = await acces(valider ? "tout" : "crm");
  const texte = (champ(f, "texte") ?? "").replace(/\r\n/g, "\n");
  const quand = champ(f, "prevue_le");
  const { data: p } = await sb.from("publications").select("reseau, texte, statut").eq("id", id).single();
  if (!p || !quand) return { erreur: "Publication introuvable ou date manquante." };
  const alertes = controlerPost(texte, p.reseau as Reseau);
  if (valider && bloque(alertes)) return { erreur: alertes.filter((x) => x.niveau === "bloquant").map((x) => x.detail).join(" ") };
  // une correction retire la validation précédente
  const { data, error } = await sb.from("publications").update({
    texte, prevue_le: heureParis(quand), erreur: null,
    statut: valider ? "valide" : "brouillon",
    valide_par: valider ? m.id : null, valide_le: valider ? new Date().toISOString() : null,
  }).eq("id", id).in("statut", OUVERTS).select("id");
  if (error) return { erreur: error.message };
  if (!data.length) return { erreur: "Ce post est déjà parti ou n'est pas modifiable." };
  await journaliser(sb, m.id, "publication", id, valider ? "validation" : "modification", texte !== p.texte ? { texte } : undefined);
  revalidatePath("/communication");
  return { message: valider ? "Validé." : "Enregistré en brouillon." };
}

export async function refuserPost(id: string) {
  const { m, sb } = await acces("crm");
  await sb.from("publications").update({ statut: "refuse", valide_par: null, valide_le: null }).eq("id", id).in("statut", OUVERTS);
  await journaliser(sb, m.id, "publication", id, "refus");
  revalidatePath("/communication");
}

/** Post copié et publié à la main sur le réseau. */
export async function marquerPublie(id: string) {
  const { m, sb } = await acces("tout");
  await sb.from("publications").update({ statut: "publie", publie_le: new Date().toISOString(), erreur: null, valide_par: m.id }).eq("id", id).in("statut", ["valide", "erreur"]);
  await journaliser(sb, m.id, "publication", id, "publication manuelle");
  revalidatePath("/communication");
}

export async function reglerAgents(actif: boolean) {
  const { sb } = await acces("tout");
  await sb.from("reglages").upsert({ cle: "agents_actifs", valeur: actif });
  revalidatePath("/communication");
}

export async function choisirPages(f: FormData) {
  const { sb } = await acces("tout");
  await sb.from("reglages").upsert({ cle: "canaux", valeur: { linkedin: champ(f, "linkedin") ?? undefined, facebook: champ(f, "facebook") ?? undefined } });
  revalidatePath("/communication");
}

