import { moi, peutEcrire } from "@/lib/auth";
import { aujourdhuiParis } from "@/lib/dates";
import { conventionPdc } from "@/lib/pdc/convention";
import { COLONNES_PDC, lireOrganisme, lireProgramme, parOrdre, stagiairesFormes, type Demande } from "@/lib/pdc/demande";
import { lireSession, seancesFeuille } from "@/lib/pdc/emargement";
import { attestationsPdc, certificatsPdc, feuillePdc } from "@/lib/pdc/fin";
import { controlerDemande, demiJournees } from "@/lib/pdc/regles";
import { supabaseServeur } from "@/lib/supabase/server";

const NOMS: Record<string, string> = { convention: "Convention", emargement: "Emargement", certificats: "Certificats de realisation", attestations: "Attestations de formation" };
const refus = (t: string, status = 400) => new Response(t, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

/** Documents d'une demande PDC en PDF, sur les modèles PROPREV : convention, émargement, certificats de réalisation, attestations. */
export async function GET(req: Request, ctx: RouteContext<"/dossiers/pdc/[id]/document/[nom]">) {
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) return refus("Réservé à la direction et à la gestion.", 403);
  const { id, nom } = await ctx.params, sb = await supabaseServeur();
  const { data } = Object.hasOwn(NOMS, nom) ? await sb.from("demandes_pdc").select(COLONNES_PDC).eq("id", id).maybeSingle() : { data: null };
  if (!data) return refus("Document introuvable.", 404);
  const x = data as unknown as Demande, d = x.donnees, { organisme, manques } = lireOrganisme(x.dossiers.organismes), salaries = parOrdre(x.salaries_pdc);
  const bloquants = controlerDemande(d, salaries, manques, aujourdhuiParis(), !!x.dossiers.formations?.programme).filter((v) => v.pour === "convention" && v.niveau === "bloquant");
  if (bloquants.length) return refus(`Ce document ne peut pas encore être créé.\n\n${bloquants.map((v) => `${v.titre} : ${v.detail}`).join("\n")}`);
  let octets: Uint8Array;
  if (nom === "convention") octets = (await conventionPdc(d, salaries, organisme, aujourdhuiParis(), await lireProgramme(x))).octets;
  else if (nom === "emargement") {
    const session = await lireSession(sb, x.dossiers.session_id);
    octets = await feuillePdc(d, salaries, organisme, session?.seances.length ? await seancesFeuille(session) : demiJournees(d)!);
  } else {
    const formes = stagiairesFormes(salaries);
    if (!formes.length) return refus("Enregistrez d'abord les heures suivies et les résultats, en fin de formation.");
    octets = (await (nom === "certificats" ? certificatsPdc : attestationsPdc)(d, formes, organisme)).octets;
  }
  const fichier = `${NOMS[nom]} ${d.denomination} ${d.debut}`.normalize("NFD").replace(/[^\w -]/g, "").replace(/\s+/g, "_");
  return new Response(Buffer.from(octets), { headers: { "content-type": "application/pdf", "content-disposition": `${new URL(req.url).searchParams.has("telecharger") ? "attachment" : "inline"}; filename="${fichier}.pdf"`, "cache-control": "private, no-store" } });
}
