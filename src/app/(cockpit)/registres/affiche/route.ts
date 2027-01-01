import { moi, peutEcrire } from "@/lib/auth";
import { pdfAffiche } from "@/lib/registres/pdf";
import { ouvertAuPublic } from "@/lib/registres/public";
import { pdf, refus } from "../../qualiopi/garde";

export async function GET() {
  if (!peutEcrire((await moi()).role, "tout")) return refus("Réservé à la direction et à la gestion.", 403);
  const o = await ouvertAuPublic();
  return pdf(await pdfAffiche({ signalement: o.signalement?.noms ?? [], mediation: o.mediation?.noms ?? [] }), "Affiche - À qui parler.pdf");
}
