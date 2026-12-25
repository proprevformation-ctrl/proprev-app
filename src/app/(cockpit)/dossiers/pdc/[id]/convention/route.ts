import { moi, peutEcrire } from "@/lib/auth";
import { aujourdhuiParis } from "@/lib/dates";
import { conventionPdc } from "@/lib/pdc/convention";
import { COLONNES_PDC, lireOrganisme, type Demande } from "@/lib/pdc/demande";
import { controlerDemande } from "@/lib/pdc/regles";
import { supabaseServeur } from "@/lib/supabase/server";

const refus = (t: string, status = 400) => new Response(t, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

/** Convention de formation en PDF, avec les informations de la demande. */
export async function GET(_: Request, ctx: RouteContext<"/dossiers/pdc/[id]/convention">) {
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) return refus("Réservé à la direction et à la gestion.", 403);
  const { id } = await ctx.params;
  const { data } = await (await supabaseServeur()).from("demandes_pdc").select(COLONNES_PDC).eq("id", id).maybeSingle();
  if (!data) return refus("Demande introuvable.", 404);
  const x = data as unknown as Demande, { organisme, manques } = lireOrganisme(x.dossiers.organismes);
  const salaries = [...x.salaries_pdc].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const bloquants = controlerDemande(x.donnees, salaries, manques, aujourdhuiParis()).filter((v) => v.pour === "convention" && v.niveau === "bloquant");
  if (bloquants.length) return refus(`La convention ne peut pas encore être créée.\n\n${bloquants.map((v) => `${v.titre} : ${v.detail}`).join("\n")}`);
  const { octets } = await conventionPdc(x.donnees, salaries, organisme, aujourdhuiParis());
  const nom = `Convention ${x.donnees.denomination} ${x.donnees.debut}`.normalize("NFD").replace(/[^\w -]/g, "").replace(/\s+/g, "_");
  return new Response(Buffer.from(octets), { headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${nom}.pdf"`, "cache-control": "private, no-store" } });
}
