import { lireAcces } from "@/lib/acces";
import { sessionsDe } from "@/lib/espace";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function GET(_: Request, ctx: RouteContext<"/espace/[jeton]/document/[id]">) {
  const { jeton, id } = await ctx.params;
  const a = await lireAcces(jeton);
  if (!a || !/^[0-9a-f-]{36}$/i.test(id)) return new Response("Document indisponible.", { status: 404 });
  const admin = supabaseAdmin();
  const { data: d } = await admin.from("documents_session").select("fichier").eq("id", id).eq("type", "partage").in("session_id", await sessionsDe(a)).maybeSingle();
  const { data: u } = d ? await admin.storage.from("documents").createSignedUrl(d.fichier, 600) : { data: null };
  return u ? Response.redirect(u.signedUrl, 302) : new Response("Document indisponible.", { status: 404 });
}
