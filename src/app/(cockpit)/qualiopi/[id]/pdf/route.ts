import { moi, peutEcrire } from "@/lib/auth";
import { LIBRE } from "@/data/qualiopi";
import { nomFichier } from "@/lib/qualiopi/contenu";
import { lireDocument, rendre } from "@/lib/qualiopi/suivi";
import { supabaseServeur } from "@/lib/supabase/server";
import { pdf, refus, versFichier } from "../../garde";

/** Version archivée, version en cours de signature, ou aperçu du moment. */
export async function GET(request: Request, ctx: RouteContext<"/qualiopi/[id]/pdf">) {
  if (!peutEcrire((await moi()).role, "tout")) return refus("Réservé à la direction et à la gestion.", 403);
  const { id } = await ctx.params, sb = await supabaseServeur(), d = await lireDocument(sb, id), q = new URL(request.url).searchParams;
  if (!d) return refus("Document introuvable.", 404);
  if (d.archive_le || (d.modele === LIBRE && !d.groupe)) return versFichier(d.fichier, d.archive_le && !d.fichier!.endsWith(".pdf") ? `${nomFichier(d.titre)}.${d.fichier!.split(".").at(-1)}` : undefined);
  if (d.groupe) {
    const { data } = await sb.from("signatures").select("fichier_original, fichier_signe").eq("groupe", d.groupe).order("ordre");
    return versFichier(data?.findLast((s) => s.fichier_signe)?.fichier_signe ?? data?.[0]?.fichier_original);
  }
  return pdf((await rendre(sb, d, q.get("vierge") === "1")).octets, `${nomFichier(d.titre)}.pdf`);
}
