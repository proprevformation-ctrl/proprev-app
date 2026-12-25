import { fichesDemande } from "@/lib/alternance/documents";
import { moi, peutEcrire } from "@/lib/auth";
import { aujourdhuiParis } from "@/lib/dates";
import { supabaseServeur } from "@/lib/supabase/server";
import { ficheDemande, lireSociete } from "../../lire";

const refus = (t: string, status: number) => new Response(t, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

/** Fiches de demande d'une société, une page par alternant. */
export async function GET(_: Request, ctx: RouteContext<"/alternance/societe/[id]/pdf">) {
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) return refus("Réservé à la direction et à la gestion.", 403);
  const x = await lireSociete(await supabaseServeur(), (await ctx.params).id);
  if (!x?.contrats.length) return refus("Aucun contrat pour cette société.", 404);
  const octets = await fichesDemande({ societe: x.societe.nom, le: aujourdhuiParis(), fiches: x.contrats.map(ficheDemande) });
  return new Response(Buffer.from(octets), { headers: { "content-type": "application/pdf", "content-disposition": 'inline; filename="demandes-apprentissage.pdf"', "cache-control": "private, no-store" } });
}
