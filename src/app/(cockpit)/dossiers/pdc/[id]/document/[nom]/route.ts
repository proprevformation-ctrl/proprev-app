import { zipSync } from "fflate";
import { moi, peutEcrire } from "@/lib/auth";
import { client } from "@/data/pdc";
import { aujourdhuiParis } from "@/lib/dates";
import { COLONNES_PDC, lireOrganisme, parOrdre, stagiairesFormes, type Demande } from "@/lib/pdc/demande";
import { lireSession, seancesFeuille } from "@/lib/pdc/emargement";
import { attestationsPdc, certificatsPdc, feuillePdc } from "@/lib/pdc/fin";
import { facturePdf } from "@/lib/pdc/facturer";
import { documentClient } from "@/lib/pdc/operations";
import { controlerDemande, demiJournees } from "@/lib/pdc/regles";
import { aFacturer, facturesFaites, finSignee } from "@/lib/suite/etapes";
import { justificatifs, lireFaits } from "@/lib/suite/moteur";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServeur } from "@/lib/supabase/server";

const NOMS: Record<string, string> = { convention: "Convention", emargement: "Emargement", certificats: "Certificats de realisation", attestations: "Attestations de formation", facture: "Facture", justificatifs: "Justificatifs" };
const refus = (t: string, status = 400) => new Response(t, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

/** Documents d'une demande PDC en PDF, sur les modèles PROPREV : convention, émargement, certificats de réalisation, attestations. */
export async function GET(req: Request, ctx: RouteContext<"/dossiers/pdc/[id]/document/[nom]">) {
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) return refus("Réservé à la direction et à la gestion.", 403);
  const { id, nom } = await ctx.params, sb = await supabaseServeur();
  const { data } = Object.hasOwn(NOMS, nom) ? await sb.from("demandes_pdc").select(COLONNES_PDC).eq("id", id).maybeSingle() : { data: null };
  if (!data) return refus("Document introuvable.", 404);
  const x = data as unknown as Demande, d = x.donnees, { organisme, manques } = lireOrganisme(x.dossiers.organismes), salaries = parOrdre(x.salaries_pdc);
  const bloquants = controlerDemande(d, salaries, manques, aujourdhuiParis(), !!x.dossiers.formations?.programme, x.dossiers.statut !== "a_preparer").filter((v) => v.pour === "convention" && v.niveau === "bloquant");
  if (bloquants.length) return refus(`Ce document ne peut pas encore être créé.\n\n${bloquants.map((v) => `${v.titre} : ${v.detail}`).join("\n")}`);
  let octets: Uint8Array;
  if (nom === "facture" || nom === "justificatifs") return financier(sb, x, nom, new URL(req.url).searchParams);
  if (nom === "convention") octets = (await documentClient(x, aujourdhuiParis())).octets;
  else if (nom === "emargement") {
    const session = await lireSession(sb, x.dossiers.session_id);
    octets = await feuillePdc(d, salaries, organisme, session?.seances.length ? await seancesFeuille(session) : demiJournees(d)!);
  } else {
    const formes = stagiairesFormes(salaries);
    if (!formes.length) return refus("Enregistrez d'abord les heures suivies et les résultats, en fin de formation.");
    octets = (await (nom === "certificats" ? certificatsPdc : attestationsPdc)(d, formes, organisme)).octets;
  }
  const fichier = `${nom === "convention" && client(d) === "particulier" ? "Contrat" : NOMS[nom]} ${d.denomination} ${d.debut}`.normalize("NFD").replace(/[^\w -]/g, "").replace(/\s+/g, "_");
  return new Response(Buffer.from(octets), { headers: { "content-type": "application/pdf", "content-disposition": `${new URL(req.url).searchParams.has("telecharger") ? "attachment" : "inline"}; filename="${fichier}.pdf"`, "cache-control": "private, no-store" } });
}

/** Facture (projet à relire, ou version définitive), et fichiers à déposer sur le portail du financeur. */
async function financier(sb: Awaited<ReturnType<typeof supabaseServeur>>, x: Demande, nom: string, q: URLSearchParams) {
  const f = await lireFaits(sb, x.dossier_id), admin = supabaseAdmin();
  if (!f) return refus("Document introuvable.", 404);
  const lire = async (chemin: string) => { const { data } = await admin.storage.from("documents").download(chemin); return data ? new Uint8Array(await data.arrayBuffer()) : null; };
  const reponse = (o: Uint8Array, type: string, titre: string, mode = "inline") => new Response(Buffer.from(o), { headers: { "content-type": type, "content-disposition": `${mode}; filename="${titre.normalize("NFD").replace(/[^\w. -]/g, "")}"`, "cache-control": "private, no-store" } });
  if (nom === "facture") {
    const faite = facturesFaites(f).find((y) => y.id === q.get("id")), projet = aFacturer(f).find((p) => p.cle === q.get("cle"));
    const o = faite?.fichier ? await lire(faite.fichier) : projet ? await facturePdf(x, projet, "PROJET", aujourdhuiParis()) : null;
    return o ? reponse(o, "application/pdf", `Facture ${faite?.numero ?? "projet"}.pdf`) : refus("Facture introuvable.", 404);
  }
  if (!finSignee(f)) return refus("Les certificats ne sont pas encore signés.");
  const j = await justificatifs(admin, f), opco = facturesFaites(f).find((y) => y.cle === "opco"), facture = opco?.fichier ? await lire(opco.fichier) : null;
  return reponse(zipSync({ "Certificats de realisation.pdf": j.certificats, ...(j.emargement ? { "Feuille d'emargement.pdf": j.emargement } : {}), ...(facture ? { [`Facture ${opco!.numero}.pdf`]: facture } : {}) }, { level: 0 }), "application/zip", `Justificatifs ${x.donnees.denomination}.zip`, "attachment");
}
