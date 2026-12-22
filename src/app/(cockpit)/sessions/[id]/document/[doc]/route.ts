import { moi } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServeur } from "@/lib/supabase/server";

export async function GET(_: Request, ctx: RouteContext<"/sessions/[id]/document/[doc]">) {
  await moi();
  const { id, doc } = await ctx.params;
  const { data: d } = await (await supabaseServeur()).from("documents_session").select("fichier").eq("id", doc).eq("session_id", id).maybeSingle();
  const { data: u } = d ? await supabaseAdmin().storage.from("documents").createSignedUrl(d.fichier, 600) : { data: null };
  return u ? Response.redirect(u.signedUrl, 302) : new Response("Document introuvable.", { status: 404 });
}
