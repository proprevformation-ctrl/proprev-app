import { lireParJeton } from "@/app/document/[jeton]/lire";
import { estChamp } from "@/lib/qualiopi/contenu";
import { empreinte } from "@/lib/signature";
import { supabaseAdmin } from "@/lib/supabase/admin";

const refus = (erreur: string, status = 400) => Response.json({ erreur }, { status });
/** Le type est lu dans le fichier lui-même, pas dans son nom. */
function typeReel(o: Uint8Array) {
  const t = Buffer.from(o.slice(0, 8)).toString("latin1");
  return t.startsWith("%PDF-") ? ["application/pdf", "pdf"] : t.startsWith("\x89PNG") ? ["image/png", "png"] : t.startsWith("\xff\xd8\xff") ? ["image/jpeg", "jpg"] : null;
}

/** Reçoit une pièce jointe d'un document à remplir (une par champ : la nouvelle remplace l'ancienne). */
export async function POST(request: Request, ctx: RouteContext<"/api/document/[jeton]">) {
  const { jeton } = await ctx.params, q = new URL(request.url).searchParams, cle = q.get("cle") ?? "";
  const x = await lireParJeton(jeton);
  if (!x || x.etat !== "ouvert") return refus("Ce lien n'est plus valable.", 410);
  if (!x.sections.some((s) => s.role === x.role && s.blocs.some((b) => estChamp(b) && b.type === "fichier" && b.k === cle))) return refus("Pièce inconnue.");
  if (Number(request.headers.get("content-length") ?? 0) > 4.2 * 1024 * 1024) return refus("Ce fichier dépasse 4 Mo.", 413);
  const octets = new Uint8Array(await request.arrayBuffer()), type = typeReel(octets);
  if (octets.length > 4.2 * 1024 * 1024) return refus("Ce fichier dépasse 4 Mo.", 413);
  if (!type) return refus("Envoyez un PDF ou une photo (JPG ou PNG).");
  const sb = supabaseAdmin(), chemin = `qualiopi/pieces/${x.d.id}/${crypto.randomUUID()}.${type[1]}`;
  const { error: e1 } = await sb.storage.from("documents").upload(chemin, octets, { contentType: type[0] });
  if (e1) return refus("Enregistrement impossible. Réessayez.", 500);
  const anciennes = x.d.pieces_qualiopi.filter((p) => p.role === x.role && p.cle === cle);
  const { error } = await sb.from("pieces_qualiopi").insert({ document_id: x.d.id, role: x.role, cle, nom: (q.get("nom") ?? "").replace(/[\u0000-\u001f]/g, "").slice(0, 120) || `piece.${type[1]}`, type: type[0], fichier: chemin, empreinte: empreinte(octets) });
  if (error) { await sb.storage.from("documents").remove([chemin]); return refus("Enregistrement impossible. Réessayez.", 500); }
  if (anciennes.length) {
    await sb.from("pieces_qualiopi").delete().in("id", anciennes.map((p) => p.id));
    await sb.storage.from("documents").remove(anciennes.map((p) => p.fichier));
  }
  return Response.json({ ok: true });
}
