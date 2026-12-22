import { supabaseAdmin } from "@/lib/supabase/admin";
import { envoyerMail } from "@/lib/mail";
import { passageCommunication } from "@/lib/communication/passage";

export const maxDuration = 120;

/**
 * Envoie les mails dont l'heure est passée, puis fait avancer les publications LinkedIn et Facebook.
 * Appelé toutes les 5 minutes par Supabase (pg_cron, voir supabase/migrations/0002_cron_mails.sql)
 * et une fois par jour par Vercel en secours. Protégé par CRON_SECRET.
 */
export async function GET(request: Request) {
  if (request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return new Response("Non autorisé", { status: 401 });
  }
  const sb = supabaseAdmin();
  const { data: aEnvoyer } = await sb
    .from("mails_programmes")
    .select("*")
    .eq("statut", "programme")
    .lte("envoyer_le", new Date().toISOString())
    .order("envoyer_le")
    .limit(40);
  let envoyes = 0, erreurs = 0;
  for (const m of aEnvoyer ?? []) {
    // on réserve le mail pour ne pas l'envoyer deux fois si deux appels se croisent
    const { data: pris } = await sb.from("mails_programmes").update({ statut: "envoi" }).eq("id", m.id).eq("statut", "programme").select("id");
    if (!pris?.length) continue;
    try {
      await envoyerMail({ a: m.destinataire, cc: m.copie, sujet: m.sujet, texte: m.corps });
      await sb.from("mails_programmes").update({ statut: "envoye", envoye_le: new Date().toISOString(), erreur: null }).eq("id", m.id);
      envoyes++;
    } catch (e) {
      await sb.from("mails_programmes").update({ statut: "erreur", erreur: String((e as Error).message).slice(0, 500) }).eq("id", m.id);
      erreurs++;
    }
  }
  // une panne de la communication ne doit jamais bloquer les mails
  let communication: unknown;
  try { communication = await passageCommunication(sb); } catch (e) { console.error("Communication :", e); communication = { erreur: true }; }
  return Response.json({ envoyes, erreurs, communication });
}
