import "server-only";
import { redirect } from "next/navigation";
import { moi, peutEcrire } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServeur } from "@/lib/supabase/server";

/** Pages réservées à la direction et à la gestion. */
export async function garde() {
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) redirect("/");
  return supabaseServeur();
}
export const refus = (t: string, status = 400) => new Response(t, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
export async function versFichier(chemin: string | null | undefined, nom?: string) {
  const { data } = chemin ? await supabaseAdmin().storage.from("documents").createSignedUrl(chemin, 600, nom ? { download: nom } : undefined) : { data: null };
  return data ? Response.redirect(data.signedUrl, 302) : refus("Document introuvable.", 404);
}
export const pdf = (octets: Uint8Array, nom: string) => new Response(Buffer.from(octets), { headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="document.pdf"; filename*=UTF-8''${encodeURIComponent(nom)}`, "cache-control": "private, no-store" } });
