import { moi, peutEcrire } from "@/lib/auth";
import { aujourdhuiParis } from "@/lib/dates";
import { cerfaApprentissage } from "@/lib/alternance/cerfa";
import { certificat, convention } from "@/lib/alternance/documents";
import { COLONNES, lireCfa, type Ligne } from "@/lib/alternance/dossier";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServeur } from "@/lib/supabase/server";

const refus = (t: string, status = 400) => new Response(t, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

/** PDF d'un contrat : cerfa, convention, certificat (période en paramètres) ou facture émise. */
export async function GET(request: Request, ctx: RouteContext<"/alternance/[id]/pdf/[doc]">) {
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) return refus("Réservé à la direction et à la gestion.", 403);
  const { id, doc } = await ctx.params;
  const { data } = await (await supabaseServeur()).from("contrats_alternance").select(COLONNES).eq("id", id).maybeSingle();
  if (!data) return refus("Contrat introuvable.", 404);
  const c = data as unknown as Ligne, { cfa } = lireCfa(c.dossiers.organismes), p = new URL(request.url).searchParams;
  let octets: Uint8Array;
  try {
    if (doc === "cerfa") octets = await cerfaApprentissage(c, cfa);
    else if (doc === "convention") octets = (await convention(c, cfa, c.dossiers.financeur)).octets;
    else if (doc === "certificat") {
      const du = p.get("du") ?? "", au = p.get("au") ?? "", heures = p.get("heures") ?? "";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(du) || !/^\d{4}-\d{2}-\d{2}$/.test(au) || au < du || !heures) return refus("Période et heures réalisées sont nécessaires.");
      if (au > aujourdhuiParis()) return refus("La période n'est pas terminée : le certificat atteste ce qui a été réalisé.");
      octets = await certificat({ cfa, x: c, numeroDossier: c.dossiers.numero_financeur, du, au, heures, absences: p.get("absences") ?? "", le: aujourdhuiParis() });
    } else {
      const e = c.echeances_alternance.find((x) => x.facture_id === doc);
      const { data: u } = e ? await supabaseAdmin().storage.from("documents").createSignedUrl(`alternance/factures/${doc}.pdf`, 600) : { data: null };
      return u ? Response.redirect(u.signedUrl, 302) : refus("Document introuvable.", 404);
    }
  } catch (e) {
    console.error("PDF d'alternance :", e);
    return refus("Le document n'a pas pu être créé : complétez d'abord les informations du contrat.");
  }
  return new Response(Buffer.from(octets), { headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${doc}.pdf"`, "cache-control": "private, no-store" } });
}
