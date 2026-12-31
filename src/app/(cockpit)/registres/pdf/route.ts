import { estRegistre, REGISTRES } from "@/data/registres";
import { moi, peutEcrire } from "@/lib/auth";
import { pdfRegistre } from "@/lib/registres/pdf";
import { supabaseServeur } from "@/lib/supabase/server";
import { pdf, refus } from "../../qualiopi/garde";

export async function GET(request: Request) {
  if (!peutEcrire((await moi()).role, "tout")) return refus("Réservé à la direction et à la gestion.", 403);
  const r = new URL(request.url).searchParams.get("r");
  if (!estRegistre(r)) return refus("Registre inconnu.");
  return pdf((await pdfRegistre(await supabaseServeur(), r, { vide: true }))!, `Registre ${REGISTRES[r].nom}.pdf`);
}
