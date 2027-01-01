import { lireSuivi } from "@/app/suivi/[jeton]/lire";
import { typeReel } from "@/lib/fichiers";
import { empreinte } from "@/lib/signature";
import { supabaseAdmin } from "@/lib/supabase/admin";

const refus = (erreur: string, status = 400) => Response.json({ erreur }, { status }), MAX = 4.2 * 1024 * 1024;

/** Justificatif d'absence, cinq au plus. Rien n'est remplacé : chaque envoi reste dans la fiche. */
export async function POST(request: Request, ctx: RouteContext<"/api/suivi/[jeton]">) {
  const { jeton } = await ctx.params, x = await lireSuivi(jeton);
  if (!x?.ouvert || x.f.registre !== "absence") return refus("Ce lien n'est plus ouvert.", 410);
  if (Number(request.headers.get("content-length") ?? 0) > MAX) return refus("Ce fichier dépasse 4 Mo.", 413);
  const octets = new Uint8Array(await request.arrayBuffer()), type = typeReel(octets), sb = supabaseAdmin();
  if (octets.length > MAX) return refus("Ce fichier dépasse 4 Mo.", 413);
  if (!type) return refus("Envoyez un PDF ou une photo (JPG ou PNG).");
  const { count } = await sb.from("pieces_registre").select("id", { count: "exact", head: true }).eq("fiche_id", x.f.id);
  if ((count ?? 0) >= 5) return refus("Vous avez déjà envoyé cinq fichiers.");
  const chemin = `registres/${x.f.id}/${crypto.randomUUID()}.${type[1]}`;
  const { error: e1 } = await sb.storage.from("documents").upload(chemin, octets, { contentType: type[0] });
  if (e1) return refus("Enregistrement impossible. Réessayez.", 500);
  const { error } = await sb.from("pieces_registre").insert({ fiche_id: x.f.id, nom: (new URL(request.url).searchParams.get("nom") ?? "").replace(/[\u0000-\u001f]/g, "").slice(0, 120) || `justificatif.${type[1]}`, type: type[0], fichier: chemin, empreinte: empreinte(octets) });
  if (error) { await sb.storage.from("documents").remove([chemin]); return refus("Enregistrement impossible. Réessayez.", 500); }
  return Response.json({ ok: true });
}
