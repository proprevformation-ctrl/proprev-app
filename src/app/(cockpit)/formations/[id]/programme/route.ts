import { moi } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServeur } from "@/lib/supabase/server";

/** PDF du programme, pour toute l'équipe. */
export async function GET(_: Request, ctx: RouteContext<"/formations/[id]/programme">) {
  await moi();
  const { id } = await ctx.params;
  const { data } = await (await supabaseServeur()).from("formations").select("programme").eq("id", id).maybeSingle();
  const { data: u } = data?.programme ? await supabaseAdmin().storage.from("documents").createSignedUrl(data.programme, 600) : { data: null };
  return u ? Response.redirect(u.signedUrl, 302) : new Response("Programme introuvable.", { status: 404 });
}
