import { moi } from "@/lib/auth";
import { supabaseServeur } from "@/lib/supabase/server";

const refus = (erreur: string, status = 400) => Response.json({ erreur }, { status });
const MAX = 4 * 1024 * 1024;
const OFFICE = "application/vnd.openxmlformats-officedocument.";

/** Le type est lu dans le fichier lui-même ; l'extension ne sert qu'à distinguer Word d'Excel. */
function typeReel(o: Uint8Array, nom: string): [string, string] | null {
  const t = Buffer.from(o.slice(0, 12)).toString("latin1");
  if (t.startsWith("%PDF-")) return ["application/pdf", "pdf"];
  if (t.startsWith("\x89PNG")) return ["image/png", "png"];
  if (t.startsWith("\xff\xd8\xff")) return ["image/jpeg", "jpg"];
  if (t.startsWith("RIFF") && t.endsWith("WEBP")) return ["image/webp", "webp"];
  if (t.startsWith("PK\x03\x04") && /\.docx$/i.test(nom)) return [`${OFFICE}wordprocessingml.document`, "docx"];
  if (t.startsWith("PK\x03\x04") && /\.xlsx$/i.test(nom)) return [`${OFFICE}spreadsheetml.sheet`, "xlsx"];
  return null;
}

/** Reçoit une capture ou un document pour la conversation, avec les droits de la personne connectée. */
export async function POST(request: Request) {
  const m = await moi();
  if (m.role !== "direction") return refus("Réservé à la direction.", 403);
  if (Number(request.headers.get("content-length") ?? 0) > MAX) return refus("Ce fichier dépasse 4 Mo.", 413);
  const octets = new Uint8Array(await request.arrayBuffer());
  if (octets.length > MAX) return refus("Ce fichier dépasse 4 Mo.", 413);
  const nom = (new URL(request.url).searchParams.get("nom") ?? "").replace(/[\u0000-\u001f]/g, "").slice(0, 120);
  const type = typeReel(octets, nom);
  if (!type) return refus("Format non lu : envoyez une image, un PDF, un fichier Word ou Excel.");
  const chemin = `conversation/${m.id}/${crypto.randomUUID()}.${type[1]}`;
  const { error } = await (await supabaseServeur()).storage.from("documents").upload(chemin, octets, { contentType: type[0] });
  if (error) { console.error("Conversation, pièce :", error.message); return refus("Enregistrement impossible. Réessayez.", 500); }
  return Response.json({ chemin, nom: nom || `piece.${type[1]}`, type: type[0] });
}

/** Rouvre une pièce de sa propre conversation. */
export async function GET(request: Request) {
  const m = await moi(), chemin = new URL(request.url).searchParams.get("chemin") ?? "";
  if (m.role !== "direction" || !new RegExp(`^conversation/${m.id}/[0-9a-f-]{36}\\.[a-z]{3,4}$`).test(chemin)) return refus("Pièce introuvable.", 404);
  const { data } = await (await supabaseServeur()).storage.from("documents").download(chemin);
  if (!data) return refus("Pièce introuvable.", 404);
  return new Response(data, { headers: { "content-type": data.type, "x-content-type-options": "nosniff", "cache-control": "private, no-store" } });
}
