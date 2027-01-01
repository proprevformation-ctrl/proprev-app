import { lireAcces } from "@/lib/acces";
import { lireElection } from "@/lib/deleguesServeur";
import { sessionsDe } from "@/lib/espace";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** Procès-verbal signé : c'est son affichage pour les élèves et le formateur de la session. */
export async function GET(req: Request, ctx: RouteContext<"/espace/[jeton]/delegues/pv">) {
  const non = () => new Response("Document indisponible.", { status: 404 }), a = await lireAcces((await ctx.params).jeton), admin = supabaseAdmin();
  const e = a && await lireElection(admin, new URL(req.url).searchParams.get("election") ?? "").catch(() => null);
  if (!a || !e?.document_id || !(await sessionsDe(a)).includes(e.session_id)) return non();
  const { data: d } = await admin.from("documents_qualiopi").select("fichier").eq("id", e.document_id).eq("statut", "archive").maybeSingle();
  const { data: u } = d?.fichier ? await admin.storage.from("documents").createSignedUrl(d.fichier, 600) : { data: null };
  return u ? Response.redirect(u.signedUrl, 302) : non();
}
