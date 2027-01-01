import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Role } from "../auth";
import { aujourdhuiParis, heureParis } from "../dates";
import { lireEnvois, type Envoi } from "./lire";
import { preparerEnvois } from "./preparer";
import { alerter } from "./push";

/** Au plus une alerte par heure et par appareil. */
const ENTRE_ALERTES = 60 * 6e4;
/** Mêmes droits que dans la base : le commercial ne voit que les mails commerciaux et ses demandes. */
const visible = (e: Envoi, role: Role, id: string) => role === "direction" || role === "gestion" || (role === "commercial" && (["commercial", "prospection"].includes(e.agent) || e.created_by === id));

/** Chaque matin : une alerte s'il reste des mails à envoyer. Dans la journée : seulement quand il y en a de nouveaux. */
export function aPrevenir(envois: { created_at: string }[], prevenu: string | null, debutJour: string, maintenant: number) {
  if (!envois.length) return false;
  if (!prevenu || prevenu < debutJour) return true;
  return maintenant - Date.parse(prevenu) >= ENTRE_ALERTES && envois.some((e) => Date.parse(e.created_at) > Date.parse(prevenu));
}

/** Appelé avec les mails programmés, toutes les 5 minutes. Ne fait rien la nuit. */
export async function passageEnvois(admin: SupabaseClient, maintenant = new Date()) {
  const heure = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", hourCycle: "h23" }).format(maintenant));
  if (heure < 8 || heure >= 19) return;
  const debutJour = heureParis(`${aujourdhuiParis()}T00:00`);
  const { data: fait, error } = await admin.from("executions_ia").select("id").eq("agent", "envois").gte("quand", debutJour).limit(1);
  if (error) throw new Error(error.message);
  if (!fait.length) {
    let erreur: string | null = null, n = 0;
    try { n = await preparerEnvois(admin); } catch (e) { erreur = (e as Error).message.slice(0, 500); console.error("Envois du jour :", erreur); }
    await admin.from("executions_ia").insert({ agent: "envois", propositions: n, erreur });
  }

  const { data: appareils, error: e2 } = await admin.from("abonnements_push").select("id, adresse, p256dh, auth, prevenu_le, profils!inner(id, role, actif)").eq("profils.actif", true);
  if (e2) throw new Error(e2.message);
  if (!appareils.length) return;
  const tous = await lireEnvois(admin);
  for (const a of appareils) {
    const { id, role } = a.profils as unknown as { id: string; role: Role }, l = tous.filter((e) => visible(e, role, id));
    if (!aPrevenir(l, a.prevenu_le && new Date(a.prevenu_le).toISOString(), debutJour, maintenant.getTime())) continue;
    // réservé avant l'envoi : deux passages ne préviennent pas deux fois
    const q = admin.from("abonnements_push").update({ prevenu_le: maintenant.toISOString() }).eq("id", a.id);
    const { data: pris } = await (a.prevenu_le ? q.eq("prevenu_le", a.prevenu_le) : q.is("prevenu_le", null)).select("id");
    if (!pris?.length) continue;
    // ni nom ni objet : l'alerte s'affiche sur un écran verrouillé
    const m = l.length > 1 ? { titre: `${l.length} mails à envoyer`, texte: "Ils sont déjà écrits. Touchez ici pour les relire et les envoyer." } : { titre: "1 mail à envoyer", texte: "Il est déjà écrit. Touchez ici pour le relire et l'envoyer." };
    try { await alerter(admin, a, m); }
    catch (e) { console.error("Alerte non envoyée :", (e as Error).message); }
  }
}
