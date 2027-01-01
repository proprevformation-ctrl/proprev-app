"use server";
import { revalidatePath } from "next/cache";
import type { Etat } from "@/components/FormEtat";
import { moi, peutEcrire } from "@/lib/auth";
import { envoyerLot, envoyerProposition } from "@/lib/envois/envoyer";
import { adresseValide, alerter } from "@/lib/envois/push";
import { champ } from "@/lib/format";
import { journaliser } from "@/lib/journal";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServeur } from "@/lib/supabase/server";

async function membre() {
  const m = await moi();
  if (m.role === "formateur") throw new Error("Réservé à l'équipe administrative et commerciale.");
  return { m, sb: await supabaseServeur() };
}
/** Le nombre affiché dans le menu change aussi. */
const rafraichir = () => revalidatePath("/", "layout");
async function essayer(f: () => Promise<Etat>): Promise<Etat> {
  try { return await f(); } catch (e) { console.error("Mails à envoyer :", e); return { erreur: (e as Error).message }; }
}

export async function envoyer(id: string, _e: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { m, sb } = await membre();
    const r = await envoyerProposition(sb, m.id, id, { destinataire: champ(f, "destinataire") ?? "", sujet: champ(f, "sujet") ?? "", corps: champ(f, "corps")?.replace(/\r\n/g, "\n") ?? "" });
    rafraichir();
    return r;
  });
}

export async function envoyerGroupe(id: string, _e: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { m, sb } = await membre();
    if (!peutEcrire(m.role, "tout")) return { erreur: "Réservé à la direction et à la gestion." };
    const r = await envoyerLot(sb, m.id, id, f.getAll("apprenant").map(String));
    rafraichir();
    return r;
  });
}

/** La personne ne veut pas envoyer ce mail : il ne revient pas pour la même situation. */
export async function ecarter(id: string) {
  const { m, sb } = await membre();
  const { data, error } = await sb.from("propositions_ia").update({ statut: "refusee", traite_par: m.id, traite_le: new Date().toISOString() }).eq("id", id).eq("statut", "a_valider").select("id");
  if (error) throw new Error(error.message);
  if (data.length) await journaliser(sb, m.id, "proposition_ia", id, "refus");
  rafraichir();
}

export async function reessayer(id: string) {
  const { sb } = await membre();
  const { error } = await sb.from("mails_programmes").update({ statut: "programme", erreur: null, envoyer_le: new Date().toISOString() }).eq("id", id).eq("statut", "erreur");
  if (error) throw new Error(error.message);
  rafraichir();
}

/** Ajoute cet appareil et lui envoie aussitôt une alerte d'essai. */
export async function activerAlertes(a: { endpoint?: string; keys?: { p256dh?: string; auth?: string } }): Promise<{ erreur?: string }> {
  const { m } = await membre(), p256dh = a.keys?.p256dh, auth = a.keys?.auth;
  if (!a.endpoint || !p256dh || !auth || !adresseValide(a.endpoint) || a.endpoint.length > 1000 || !/^[\w-]{80,100}=*$/.test(p256dh) || !/^[\w-]{16,40}=*$/.test(auth)) return { erreur: "Ce navigateur ne permet pas les alertes. Essayez avec Chrome." };
  // clé de service : un appareil peut passer d'une personne à une autre, et la base ne laisse chacun voir que les siens
  const admin = supabaseAdmin();
  const { data, error } = await admin.from("abonnements_push").upsert({ adresse: a.endpoint, p256dh, auth, profil_id: m.id, prevenu_le: new Date().toISOString() }, { onConflict: "adresse" }).select("id, adresse, p256dh, auth").single();
  if (error) return { erreur: error.message };
  try {
    if (!(await alerter(admin, data, { titre: "Les alertes sont activées", texte: "Vous serez prévenu ici quand un mail est à envoyer." }))) return { erreur: "L'appareil a refusé l'alerte. Réessayez." };
  } catch (e) {
    await admin.from("abonnements_push").delete().eq("id", data.id);
    console.error("Alerte d'essai :", e);
    return { erreur: "L'alerte d'essai n'est pas partie. Réessayez dans une minute." };
  }
  return {};
}

export async function arreterAlertes(adresse: string) {
  const { sb } = await membre();
  const { error } = await sb.from("abonnements_push").delete().eq("adresse", adresse);
  if (error) throw new Error(error.message);
}
