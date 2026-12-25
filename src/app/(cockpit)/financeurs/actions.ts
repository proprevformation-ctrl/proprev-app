"use server";
import { revalidatePath } from "next/cache";
import type { Etat } from "@/components/FormEtat";
import { moi, peutEcrire, type Moi } from "@/lib/auth";
import { ajouterJours, aujourdhuiParis } from "@/lib/dates";
import { montantFr, NATURES, type Nature } from "@/lib/financeurs/lecture";
import { passageFinanceurs } from "@/lib/financeurs/passage";
import { champ, euros, STATUTS_DOSSIER } from "@/lib/format";
import { journaliser } from "@/lib/journal";
import { avancerSuite } from "@/lib/suite/moteur";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServeur } from "@/lib/supabase/server";

type Sb = Awaited<ReturnType<typeof supabaseServeur>>;
type Message = { id: string; nature: Nature; financeur: string; sujet: string; numero_dossier: string | null; numero_facture: string | null; montant: number | null; resume: string; dossier_id: string | null; facture_id: string | null; statut: string };
/** Problème à montrer à la personne : le message reste à traiter. */
class Refus extends Error {}

async function agir(faire: (sb: Sb, m: Moi) => Promise<Etat>): Promise<Etat> {
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) return { erreur: "Réservé à la direction et à la gestion." };
  try {
    const r = await faire(await supabaseServeur(), m);
    revalidatePath("/", "layout");
    return r;
  } catch (e) {
    if (!(e instanceof Refus)) console.error("Financeurs :", (e as Error).message);
    return { erreur: (e as Error).message };
  }
}

/** Réserve le message pour qu'il ne soit traité qu'une fois, et le rend si l'opération échoue. */
async function traiter(sb: Sb, m: Moi, id: string, statut: "applique" | "classe", faire: (x: Message) => Promise<string>) {
  const { data, error } = await sb.from("messages_financeurs").update({ statut, traite_par: m.id, traite_le: new Date().toISOString() }).eq("id", id).eq("statut", "a_valider").select("*").maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Refus("Ce message est déjà traité. Rechargez la page.");
  try { return await faire(data as Message); } catch (e) {
    await sb.from("messages_financeurs").update({ statut: "a_valider", traite_par: null, traite_le: null }).eq("id", id);
    throw e;
  }
}

async function tache(sb: Sb, m: Moi, x: Message, dossier: string | null, titre: string, jours: number, priorite = 1) {
  const { error } = await sb.from("taches").insert({ titre: titre.slice(0, 300), echeance: ajouterJours(aujourdhuiParis(), jours), priorite, dossier_id: dossier, responsable: m.id, created_by: m.id });
  if (error) throw new Error(error.message);
}

export async function lireMaintenant(_e: Etat, _f: FormData): Promise<Etat> { // eslint-disable-line @typescript-eslint/no-unused-vars
  return agir(async () => {
    const r = await passageFinanceurs(supabaseAdmin(), 1);
    if (r.erreur) return { erreur: r.erreur };
    return { message: r.ignore ?? (r.lus ? `${r.lus} nouveau${r.lus > 1 ? "x" : ""} mail${r.lus > 1 ? "s" : ""}.` : "Aucun nouveau mail.") };
  });
}

/** Met le dossier ou la facture à jour d'après le mail, après le clic d'une personne. */
export async function appliquer(id: string, _: Etat, f: FormData): Promise<Etat> {
  return agir(async (sb, m) => {
    let aAvancer: string | null = null;
    const message = await traiter(sb, m, id, "applique", async (x) => {
      const dossierId = champ(f, "dossier_id") ?? x.dossier_id;
      if (x.nature === "paiement" || (x.nature === "paiement_bloque" && x.facture_id)) return paiement(sb, m, x);
      if (!dossierId) throw new Refus("Choisissez le dossier concerné.");
      const { data: d, error } = await sb.from("dossiers").select("id, type, statut, numero_financeur, montant_accorde, demandes_pdc(id)").eq("id", dossierId).maybeSingle();
      if (error) throw new Error(error.message);
      if (!d) throw new Refus("Dossier introuvable.");
      const maj = async (statut: string, plus = {}) => {
        const { data, error: e } = await sb.from("dossiers").update({ statut, ...plus, ...(d.numero_financeur ? {} : { numero_financeur: x.numero_dossier }), updated_at: new Date().toISOString() }).eq("id", d.id).eq("statut", d.statut).select("id");
        if (e) throw new Error(e.message);
        if (!data.length) throw new Refus("Ce dossier vient de changer. Rechargez la page.");
        await journaliser(sb, m.id, "dossier", d.id, `réponse du financeur : ${NATURES[x.nature][0].toLowerCase()}`, { message: x.id, avant: d.statut, apres: statut });
        await sb.from("messages_financeurs").update({ dossier_id: d.id }).eq("id", x.id);
        aAvancer = d.id;
      };
      const actuel = STATUTS_DOSSIER[d.statut]?.toLowerCase();

      if (x.nature === "accord") {
        const montant = montantFr(champ(f, "montant")) ?? d.montant_accorde;
        const demande = [d.demandes_pdc].flat().filter(Boolean).length > 0;
        if (d.statut === "a_preparer" && demande) throw new Refus("Le dépôt n'est pas encore noté pour ce dossier. Notez-le d'abord dans la demande.");
        if (!["a_preparer", "depose", "en_analyse"].includes(d.statut)) throw new Refus(`Ce dossier est déjà « ${actuel} ». Vérifiez que c'est le bon.`);
        if (d.type === "pdc" && !montant) throw new Refus("Écrivez le montant accordé : il est sur le courrier du financeur.");
        await maj("accorde", montant ? { montant_accorde: montant } : {});
        return "Dossier accordé.";
      }
      if (x.nature === "refus" || x.nature === "annule") {
        if (!["a_preparer", "depose", "en_analyse", "accorde"].includes(d.statut)) throw new Refus(`Ce dossier est déjà « ${actuel} ». Vérifiez que c'est le bon.`);
        await maj(x.nature === "refus" ? "refuse" : "annule");
        return x.nature === "refus" ? "Refus noté sur le dossier." : "Dossier annulé.";
      }
      if (x.nature === "complement") {
        await maj(d.statut === "depose" ? "en_analyse" : d.statut);
        await tache(sb, m, x, d.id, `${x.financeur} demande une pièce ou une correction : ${x.resume}`, 2);
        return "Tâche créée pour dans 2 jours, rattachée au dossier.";
      }
      throw new Refus("Rien à mettre à jour pour ce message.");
    });
    // l'automatique, s'il est lancé pour ce dossier, repart ou s'arrête selon la réponse
    if (aAvancer) await avancerSuite(supabaseAdmin(), aAvancer).catch((e: Error) => console.error("Enchaînement :", e.message));
    return { message };
  });
}

async function paiement(sb: Sb, m: Moi, x: Message) {
  if (!x.facture_id) throw new Refus("Cette facture n'est pas dans le Cockpit.");
  const { data: fac, error } = await sb.from("factures").select("id, numero, statut, montant_ht, dossier_id").eq("id", x.facture_id).single();
  if (error) throw new Error(error.message);
  const changer = async (statut: string) => {
    const { error: e } = await sb.from("factures").update({ statut }).eq("id", fac.id);
    if (e) throw new Error(e.message);
    await journaliser(sb, m.id, "facture", fac.id, `mail du financeur : ${NATURES[x.nature][0].toLowerCase()}`, { message: x.id, avant: fac.statut, apres: statut });
  };
  if (x.nature === "paiement_bloque") {
    await tache(sb, m, x, fac.dossier_id, `Paiement bloqué, facture ${fac.numero} (${x.financeur}) : ${x.resume}`, 0);
    if (fac.statut === "payee") {
      await changer("emise");
      if (fac.dossier_id) await sb.from("dossiers").update({ statut: "facture", updated_at: new Date().toISOString() }).eq("id", fac.dossier_id).eq("statut", "paye");
    }
    return `Tâche urgente créée pour la facture ${fac.numero}.`;
  }
  if (fac.statut !== "emise") throw new Refus(`La facture ${fac.numero} n'est pas en attente de paiement.`);
  if (x.montant != null && Number(x.montant) < Number(fac.montant_ht) - 0.01) {
    await tache(sb, m, x, fac.dossier_id, `Facture ${fac.numero} payée en partie par ${x.financeur} : ${euros(x.montant)} sur ${euros(fac.montant_ht)}. Vérifier le reste dû.`, 2);
    return "Le montant payé est plus petit que la facture : elle reste en attente, une tâche est créée.";
  }
  await changer("payee");
  if (fac.dossier_id) {
    const { data: reste, error: e2 } = await sb.from("factures").select("id").eq("dossier_id", fac.dossier_id).in("statut", ["emise", "brouillon"]).limit(1);
    if (e2) throw new Error(e2.message);
    if (!reste.length) await sb.from("dossiers").update({ statut: "paye", updated_at: new Date().toISOString() }).eq("id", fac.dossier_id).eq("statut", "facture");
  }
  return `Facture ${fac.numero} notée payée.`;
}

/** Range le message ; avec une tâche s'il reste quelque chose à faire. */
export async function classerMessage(id: string, avecTache: boolean, _e: Etat, _f: FormData): Promise<Etat> { // eslint-disable-line @typescript-eslint/no-unused-vars
  return agir(async (sb, m) => ({
    message: await traiter(sb, m, id, "classe", async (x) => {
      if (avecTache) await tache(sb, m, x, x.dossier_id, `${x.financeur}, ${NATURES[x.nature][0].toLowerCase()} : ${x.sujet}`, 2, 2);
      return avecTache ? "Tâche créée." : "Rangé.";
    }),
  }));
}
