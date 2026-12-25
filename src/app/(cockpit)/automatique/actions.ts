"use server";
import { revalidatePath } from "next/cache";
import type { Etat } from "@/components/FormEtat";
import { nombre } from "@/lib/alternance/calculs";
import { moi, peutEcrire } from "@/lib/auth";
import { champ } from "@/lib/format";
import { journaliser } from "@/lib/journal";
import { formateurChoisi } from "@/lib/pdc/operations";
import { prix } from "@/lib/pdc/regles";
import { emailValide } from "@/lib/qualiopi/contenu";
import { aFacturer, depotPortail, envoisAvant, envoisFin, finSignee } from "@/lib/suite/etapes";
import { avancerSuite, facturer, lireFaits, mettreEnPause, relancerSuite, renvoyer } from "@/lib/suite/moteur";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServeur } from "@/lib/supabase/server";

const UUID = /^[0-9a-f-]{36}$/i;

/** Droits de la personne, puis erreur montrée dans la page au lieu de la faire planter. */
async function agir(dossierId: string, faire: (o: { sb: Awaited<ReturnType<typeof supabaseServeur>>; m: Awaited<ReturnType<typeof moi>> }) => Promise<Etat>): Promise<Etat> {
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) return { erreur: "Réservé à la direction et à la gestion." };
  try {
    const r = await faire({ sb: await supabaseServeur(), m });
    revalidatePath("/automatique"); revalidatePath("/(cockpit)/dossiers/pdc/[id]", "page"); revalidatePath(`/dossiers/${dossierId}`);
    return r;
  } catch (e) {
    if ((e as { digest?: string }).digest?.startsWith("NEXT_")) throw e; // redirection
    console.error("Automatique :", (e as Error).message);
    return { erreur: (e as Error).message };
  }
}

/** Le seul clic nécessaire : à partir de là, chaque étape suit la précédente. */
export async function lancer(dossierId: string, _: Etat, f: FormData): Promise<Etat> {
  return agir(dossierId, async ({ sb, m }) => {
    const faits = await lireFaits(sb, dossierId);
    if (!faits) return { erreur: "Ouvrez d'abord la demande de ce dossier." };
    const session = champ(f, "session_id"), email = champ(f, "financeur_email")?.toLowerCase() ?? null, formateur = faits.session || session ? null : await formateurChoisi(sb, f);
    if (!faits.session && !session && !formateur) return { erreur: "Choisissez le formateur, ou une session déjà prévue." };
    if (session && !UUID.test(session)) return { erreur: "Session inconnue." };
    if (email && !emailValide(email)) return { erreur: "L'adresse du financeur est à vérifier." };
    if (formateur) {
      const { data } = await sb.from("formateurs").select("nom, email").eq("id", formateur).single();
      if (!emailValide(data?.email)) return { erreur: `Il manque l'e-mail de ${data?.nom ?? "ce formateur"} : il en a besoin pour signer et donner les résultats. Ajoutez-le dans Formateurs.` };
    }
    const { error } = await sb.from("suites").insert({
      dossier_id: dossierId, formateur_id: formateur, session_id: session, financeur_email: email, facture: f.get("facture") === "auto" ? "auto" : "valider",
      joints: pieces(f), created_by: m.id,
    });
    if (error) return { erreur: error.code === "23505" ? "L'automatique est déjà lancé pour ce dossier." : error.message };
    await journaliser(sb, m.id, "dossier", dossierId, "enchaînement automatique lancé");
    const r = await avancerSuite(supabaseAdmin(), dossierId);
    return r.erreur ? { erreur: `C'est lancé, mais une étape a échoué : ${r.erreur}` } : { message: r.actions.includes("accord") ? "C'est lancé : le document est parti en signature." : "C'est lancé. La prochaine étape est indiquée ci-dessus." };
  });
}

export async function pause(dossierId: string, _e: Etat, _f: FormData): Promise<Etat> { // eslint-disable-line @typescript-eslint/no-unused-vars
  return agir(dossierId, async ({ sb, m }) => {
    await mettreEnPause(sb, dossierId, "Mis en pause à la main.");
    await journaliser(sb, m.id, "dossier", dossierId, "enchaînement automatique en pause");
    return { message: "En pause : plus rien ne part tout seul pour ce dossier." };
  });
}
export async function reprendre(dossierId: string, _e: Etat, _f: FormData): Promise<Etat> { // eslint-disable-line @typescript-eslint/no-unused-vars
  return agir(dossierId, async ({ sb, m }) => {
    await relancerSuite(sb, dossierId);
    await journaliser(sb, m.id, "dossier", dossierId, "enchaînement automatique repris");
    const r = await avancerSuite(supabaseAdmin(), dossierId);
    return r.erreur ? { erreur: `C'est reparti, mais une étape a échoué : ${r.erreur}` } : { message: "C'est reparti." };
  });
}
const pieces = (f: FormData) => f.getAll("joints").filter((x): x is string => typeof x === "string" && UUID.test(x));
export async function regler(dossierId: string, _: Etat, f: FormData): Promise<Etat> {
  return agir(dossierId, async ({ sb }) => {
    const email = champ(f, "financeur_email")?.toLowerCase() ?? null;
    if (email && !emailValide(email)) return { erreur: "L'adresse du financeur est à vérifier." };
    const { error } = await sb.from("suites").update({ facture: f.get("facture") === "auto" ? "auto" : "valider", ...(f.has("financeur_email") ? { financeur_email: email } : {}), ...(f.has("choix_joints") ? { joints: pieces(f) } : {}), updated_at: new Date().toISOString() }).eq("dossier_id", dossierId);
    if (error) throw new Error(error.message);
    return { message: "Enregistré." };
  });
}

/** Facture relue par une personne : numéro définitif, PDF, puis envoi. */
export async function validerFacture(dossierId: string, cle: string, _: Etat, f: FormData): Promise<Etat> {
  return agir(dossierId, async ({ sb, m }) => {
    const faits = await lireFaits(sb, dossierId), p = faits && aFacturer(faits).find((x) => x.cle === cle), euros = (k: string) => Math.round((nombre(champ(f, k) ?? "") ?? 0) * 100) / 100, montant = euros("montant"), acompte = f.has("acompte") ? euros("acompte") : 0;
    if (!faits || !p) return { erreur: "Cette facture est déjà faite. Rechargez la page." };
    if (!finSignee(faits)) return { erreur: "Les certificats doivent être signés avant de facturer." };
    if (faits.propositions.manques.length) return { erreur: `Il manque ${faits.propositions.manques.join(", ")}.` };
    const plafond = prix(faits.x.donnees, faits.x.salaries_pdc.length)?.total ?? 0;
    if (montant <= 0) return { erreur: "Écrivez le montant de la facture." };
    if (montant > plafond) return { erreur: `Le montant dépasse le prix prévu (${plafond.toLocaleString("fr-FR")} €).` };
    if (acompte < 0 || acompte > montant) return { erreur: "Le montant déjà payé ne peut pas dépasser la facture." };
    const fac = await facturer(sb, supabaseAdmin(), faits, { ...p, montant, acompte }, m.id);
    if (p.cle === "opco" && depotPortail(faits)) return { message: `Facture ${fac.numero} créée. Déposez-la avec les certificats sur l'espace ${faits.x.donnees.opco}.` };
    const { data } = await sb.from("factures").select("envoyee_le").eq("id", fac.id).single();
    return data?.envoyee_le ? { message: `Facture ${fac.numero} créée et envoyée.` } : { erreur: `Facture ${fac.numero} créée, mais le mail n'est pas parti. Il est réessayé tout seul, ou renvoyez-le ci-dessous.` };
  });
}

/** Ce qu'une personne a fait hors du Cockpit : dépôt sur le portail de l'OPCO, ou documents remis en main propre. */
export async function noterFait(dossierId: string, cle: string, _e: Etat, _f: FormData): Promise<Etat> { // eslint-disable-line @typescript-eslint/no-unused-vars
  return agir(dossierId, async ({ sb, m }) => {
    const faits = await lireFaits(sb, dossierId), envoi = faits && (cle === "depot" ? { nom: faits.x.donnees.opco } : [...envoisAvant(faits), ...envoisFin(faits)].find((e) => e.cle === cle));
    if (!faits || !envoi || (!cle.startsWith("avant:") && !finSignee(faits))) return { erreur: "Cette étape n'est pas encore ouverte." };
    const { error } = await sb.from("envois_suite").upsert({ dossier_id: dossierId, cle, statut: "fait", nom: envoi.nom, sujet: cle === "depot" ? "Déposé sur le portail du financeur" : "Remis en main propre", erreur: null, quand: new Date().toISOString() }, { onConflict: "dossier_id,cle" });
    if (error) throw new Error(error.message);
    if (cle === "depot") await sb.from("factures").update({ envoyee_le: new Date().toISOString() }).eq("dossier_id", dossierId).eq("cle", "opco").is("envoyee_le", null);
    await journaliser(sb, m.id, "dossier", dossierId, "envoi noté", { cle });
    await avancerSuite(supabaseAdmin(), dossierId);
    return { message: "C'est noté." };
  });
}
export async function renvoyerMail(dossierId: string, cle: string, _e: Etat, _f: FormData): Promise<Etat> { // eslint-disable-line @typescript-eslint/no-unused-vars
  return agir(dossierId, async () => (await renvoyer(supabaseAdmin(), dossierId, cle) ? { message: "Mail envoyé." } : { erreur: "Le mail n'est pas parti. Vérifiez l'adresse, puis réessayez." }));
}
