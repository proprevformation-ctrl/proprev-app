import { leconAutorisee } from "@/lib/espace";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** Temps passé sur une leçon, mesuré par le serveur : l'écart entre deux signaux, jamais une durée envoyée par le navigateur. */
export async function POST(request: Request, ctx: RouteContext<"/api/espace/[jeton]/temps">) {
  const { jeton } = await ctx.params;
  const c = await request.json().catch(() => null) as { lecon?: string } | null;
  const { acces, lecon } = await leconAutorisee(jeton, String(c?.lecon ?? ""));
  if (acces.type !== "apprenant") return new Response(null, { status: 204 });
  const admin = supabaseAdmin();
  const maintenant = new Date();
  const { data: p } = await admin.from("progression").select("dernier_battement, temps_secondes").eq("apprenant_id", acces.id).eq("lecon_id", lecon.id).maybeSingle();
  const ecart = p?.dernier_battement ? (maintenant.getTime() - new Date(p.dernier_battement).getTime()) / 1000 : 0;
  // au-delà de 90 secondes, la page était fermée ou cachée : on ne compte pas l'absence
  const ajout = ecart > 0 && ecart <= 90 ? Math.round(ecart) : 0;
  await admin.from("progression").upsert({ apprenant_id: acces.id, lecon_id: lecon.id, dernier_battement: maintenant.toISOString(), temps_secondes: (p?.temps_secondes ?? 0) + ajout }, { onConflict: "apprenant_id,lecon_id" });
  return new Response(null, { status: 204 });
}
