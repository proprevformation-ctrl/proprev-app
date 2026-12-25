import { moi, peutEcrire } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServeur } from "@/lib/supabase/server";

/** Dernière version d'un document signé par plusieurs personnes. */
export async function GET(_: Request, ctx: RouteContext<"/alternance/[id]/signe/[groupe]">) {
  const m = await moi();
  const { groupe } = await ctx.params;
  const { data } = peutEcrire(m.role, "tout") ? await (await supabaseServeur()).from("signatures").select("fichier_original, fichier_signe").eq("groupe", groupe).order("ordre") : { data: null };
  const chemin = data?.findLast((s) => s.fichier_signe)?.fichier_signe ?? data?.[0]?.fichier_original;
  const { data: u } = chemin ? await supabaseAdmin().storage.from("documents").createSignedUrl(chemin, 600) : { data: null };
  return u ? Response.redirect(u.signedUrl, 302) : new Response("Document introuvable.", { status: 404 });
}
