import QRCode from "qrcode";
import { gererSeance } from "@/lib/acces";
import { cleEmargement, codeQr, emargementsSeance, etatSeance, personnesSeance } from "@/lib/emargement";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** QR code du moment et liste des présents, rafraîchis par l'écran de la classe. */
export async function GET(request: Request, ctx: RouteContext<"/api/seances/[id]/etat">) {
  const { id } = await ctx.params;
  const g = await gererSeance(id, request.headers.get("x-jeton"));
  if (!g) return Response.json({ erreur: "Accès refusé." }, { status: 403 });
  const admin = supabaseAdmin();
  const [{ toutes }, signes] = await Promise.all([personnesSeance(admin, g.seance), emargementsSeance(admin, id)]);
  const par = new Map(signes.map((e) => [cleEmargement(e), e]));
  const etat = etatSeance(g.seance);
  const base = (process.env.APP_URL || new URL(request.url).origin).replace(/\/$/, "");
  return Response.json({
    etat,
    confirmer: g.role === "lien_formateur",
    qr: etat === "ouverte" ? await QRCode.toString(`${base}/emarger/${id}?c=${codeQr(g.seance)}`, { type: "svg", margin: 1, errorCorrectionLevel: "M" }) : null,
    personnes: toutes.map((p) => { const e = par.get(p.cle); return { cle: p.cle, nom: p.nom, role: p.role, emargement: e ? { id: e.id, mode: e.mode, signe_le: e.signe_le, confirme: Boolean(e.confirme_le) } : null }; }),
  }, { headers: { "cache-control": "no-store" } });
}
