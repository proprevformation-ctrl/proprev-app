import { gererSeance } from "@/lib/acces";
import { demanderSignatures } from "@/lib/demandes";
import { aConfirmer, creerPasse, emargementsSeance, etatSeance, figerSeance } from "@/lib/emargement";
import { supabaseAdmin } from "@/lib/supabase/admin";

const non = (erreur: string, status = 409) => Response.json({ erreur }, { status });

/** Demander les signatures par mail, confirmer les présents, annuler une signature, clôturer la séance, ou ouvrir la signature sur l'appareil du formateur. */
export async function POST(request: Request, ctx: RouteContext<"/api/seances/[id]/action">) {
  const { id } = await ctx.params;
  const g = await gererSeance(id, request.headers.get("x-jeton"));
  if (!g) return non("Accès refusé.", 403);
  const c = await request.json().catch(() => ({})) as { action?: string; emargement?: string; motif?: string; emargements?: unknown; present?: boolean; nonConfirmes?: unknown };
  const admin = supabaseAdmin();
  const noter = (action: string, details: object) => admin.from("journal").insert({ qui: g.profilId, objet: "seance", objet_id: id, action, details: { par: g.acteur, ...details } });

  if (c.action === "tablette") {
    if (etatSeance(g.seance) !== "ouverte") return non("La signature n'est pas ouverte.");
    return Response.json({ url: `/emarger/${id}?p=${creerPasse(g.seance, "tablette", 60)}` });
  }
  if (c.action === "mail") {
    if (etatSeance(g.seance) !== "ouverte") return non("La signature n'est pas ouverte.");
    const r = await demanderSignatures(g.seance, true);
    await noter("demandes de signature envoyées", r);
    return Response.json(r);
  }
  const liste = (x: unknown) => (Array.isArray(x) ? x.map(String).slice(0, 500) : []);
  if (c.action === "confirmer") {
    // seul le formateur de la séance, par son lien personnel, peut dire qui était là
    if (g.role !== "lien_formateur") return non("Seul le formateur confirme les présents, depuis son lien personnel.", 403);
    const present = c.present !== false, ids = liste(c.emargements);
    const { data, error } = await admin.from("emargements").update(present ? { confirme_le: new Date().toISOString(), confirme_par: g.acteur } : { confirme_le: null, confirme_par: null })
      .in("id", ids).eq("seance_id", id).not("apprenant_id", "is", null).is("annule_le", null).filter("confirme_le", present ? "is" : "not.is", null).select("id");
    if (error) return non("Confirmation impossible : la séance est peut-être clôturée.");
    if (data.length) await noter(present ? "présences confirmées" : "confirmation de présence retirée", { emargements: data.map((x) => x.id) });
    return Response.json({ ok: true, nombre: data.length });
  }
  if (c.action === "annuler") {
    const motif = String(c.motif ?? "").trim().slice(0, 300);
    if (!motif) return non("Indiquez un motif.", 400);
    const { data, error } = await admin.from("emargements").update({ annule_le: new Date().toISOString(), annule_par: g.acteur, annule_motif: motif })
      .eq("id", String(c.emargement)).eq("seance_id", id).is("annule_le", null).select("id");
    if (error || !data?.length) return non("Annulation impossible : la séance est peut-être clôturée.");
    await noter("signature annulée", { emargement: c.emargement, motif });
    return Response.json({ ok: true });
  }
  if (c.action === "cloturer") {
    const etat = etatSeance(g.seance);
    if (etat === "close") return non("La séance est déjà clôturée.");
    if (etat === "a_venir") return non("La séance n'a pas commencé.");
    const signes = await emargementsSeance(admin, id), acceptes = liste(c.nonConfirmes);
    if (!signes.some((e) => e.formateur_id)) return non("Le formateur doit signer avant de clôturer.");
    const restants = signes.filter(aConfirmer);
    if (restants.length && g.role !== "lien_formateur") return non("Le formateur doit d'abord confirmer les présents, depuis son lien personnel.");
    if (restants.some((e) => !acceptes.includes(e.id))) return non("Une signature n'est pas encore confirmée. Vérifiez la liste, puis clôturez.");
    const fige = await figerSeance(admin, id, g.acteur);
    if (!fige) return non("Clôture impossible. Réessayez.");
    await noter("séance clôturée", { ...fige, non_confirmees: restants.length });
    return Response.json({ ok: true });
  }
  return non("Action inconnue.", 400);
}
