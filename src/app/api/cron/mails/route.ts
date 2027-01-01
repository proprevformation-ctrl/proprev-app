import { supabaseAdmin } from "@/lib/supabase/admin";
import { passageEnvois } from "@/lib/envois/passage";
import { envoyerMail } from "@/lib/mail";
import { passageCommunication } from "@/lib/communication/passage";
import { relancerQuestionnaires } from "@/lib/alternance/dossier";
import { demanderSignaturesDuMoment } from "@/lib/demandes";
import { passageFinanceurs } from "@/lib/financeurs/passage";
import { passageCandidats } from "@/lib/qualiopi/candidats";
import { passageNavettes } from "@/lib/qualiopi/navetteMoteur";
import { passageQualiopi } from "@/lib/qualiopi/suivi";
import { passageRegistres } from "@/lib/registres/moteur";
import { passageSuites } from "@/lib/suite/moteur";

export const maxDuration = 300;

/**
 * Envoie les mails dont l'heure est passée, puis les demandes de signature des demi-journées qui commencent,
 * puis les rappels des questionnaires d'apprentissage, puis les dossiers automatiques (contrat, session, attestations, facture), puis les mails aux candidats de chaque session, puis les fiches navettes de l'alternance, puis les envois et rappels des documents Qualiopi, puis les absences du jour et les alertes des registres, puis fait avancer les publications LinkedIn et Facebook,
 * et lit les réponses des financeurs dans la boîte mail (au plus toutes les 15 minutes).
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
  // ce qui attend un clic, et l'alerte sur les téléphones (voir src/lib/envois)
  await passageEnvois(sb).catch((e: Error) => console.error("Mails à envoyer :", e.message));

  // une erreur ici ne doit pas masquer le résultat des mails programmés
  const demandes = await demanderSignaturesDuMoment().catch((e: Error) => ({ erreur: e.message }));
  const questionnaires = await relancerQuestionnaires(sb).catch((e: Error) => ({ erreur: e.message }));
  // avant les documents Qualiopi : une convocation programmée pour aujourd'hui part dans le même passage
  const suites = await passageSuites(sb).catch((e: Error) => ({ erreur: e.message }));
  const candidats = await passageCandidats(sb).catch((e: Error) => ({ erreur: e.message }));
  const navettes = await passageNavettes(sb).catch((e: Error) => ({ erreur: e.message }));
  const qualiopi = await passageQualiopi(sb).catch((e: Error) => ({ erreur: e.message }));
  const registres = await passageRegistres(sb).catch((e: Error) => ({ erreur: e.message }));
  // une panne de la communication ne doit jamais bloquer les mails ni les signatures
  let communication: unknown;
  try { communication = await passageCommunication(sb); } catch (e) { console.error("Communication :", e); communication = { erreur: true }; }
  // en dernier : une boîte mail lente ne retarde aucun envoi
  const financeurs = await passageFinanceurs(sb).catch((e: Error) => ({ erreur: e.message }));
  return Response.json({ envoyes, erreurs, demandes, questionnaires, suites, candidats, navettes, qualiopi, registres, communication, financeurs });
}
