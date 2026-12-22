import { fairePasserAgents } from "@/lib/agents/passage";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const maxDuration = 300;

/** Passage quotidien de l'équipe IA (vercel.json, du lundi au vendredi). Protégé par CRON_SECRET. */
export async function GET(request: Request) {
  if (!process.env.CRON_SECRET || request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return new Response("Non autorisé", { status: 401 });
  }
  const sb = supabaseAdmin();
  // on ne garde pas au-delà d'un an les textes jamais utilisés
  const limite = new Date(Date.now() - 365 * 864e5).toISOString();
  await sb.from("propositions_ia").delete().in("statut", ["refusee", "perimee"]).lt("created_at", limite);
  const r = await fairePasserAgents(sb);
  return Response.json(r, { status: r.erreurs.length ? 500 : 200 });
}
