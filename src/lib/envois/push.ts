import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { generateVAPIDKeys, sendNotification } from "web-push";

type Abonnement = { id: string; adresse: string; p256dh: string; auth: string };
/** Services d'alerte des navigateurs : Chrome et Edge, Firefox, Safari. Le Cockpit n'écrit à aucune autre adresse. */
const SERVICES = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];
export function adresseValide(adresse: string) {
  try { const u = new URL(adresse); return u.protocol === "https:" && !u.port && !u.username && SERVICES.some((x) => x.test(u.hostname)); } catch { return false; }
}

/** Clés du Cockpit, créées une seule fois. */
export async function clesPush(admin: SupabaseClient) {
  const lire = () => admin.from("cles_push").select("publique, privee").eq("id", 1).maybeSingle();
  let { data, error } = await lire();
  if (!data && !error) {
    const k = generateVAPIDKeys();
    await admin.from("cles_push").upsert({ id: 1, publique: k.publicKey, privee: k.privateKey }, { onConflict: "id", ignoreDuplicates: true });
    ({ data, error } = await lire());
  }
  if (error || !data) throw new Error(error?.message ?? "Clés d'alerte absentes.");
  return data as { publique: string; privee: string };
}

/** Envoie une alerte à un appareil. Renvoie false si l'appareil n'existe plus : il est alors oublié. */
export async function alerter(admin: SupabaseClient, a: Abonnement, m: { titre: string; texte: string; page?: string }) {
  const k = await clesPush(admin);
  try {
    await sendNotification({ endpoint: a.adresse, keys: { p256dh: a.p256dh, auth: a.auth } }, JSON.stringify(m), {
      vapidDetails: { subject: process.env.APP_URL?.startsWith("https://") ? process.env.APP_URL : "https://proprev-app.vercel.app", publicKey: k.publique, privateKey: k.privee }, TTL: 12 * 3600, urgency: "high", timeout: 10_000,
    });
    return true;
  } catch (e) {
    if (![404, 410].includes((e as { statusCode?: number }).statusCode ?? 0)) throw e;
    await admin.from("abonnements_push").delete().eq("id", a.id);
    return false;
  }
}
