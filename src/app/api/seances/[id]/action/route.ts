import { gererSeance } from "@/lib/acces";
import { demanderSignatures } from "@/lib/demandes";
import { creerPasse, emargementsSeance, empreinteListe, etatSeance } from "@/lib/emargement";
import { supabaseAdmin } from "@/lib/supabase/admin";

const non = (erreur: string, status = 409) => Response.json({ erreur }, { status });

/** Demander les signatures par mail, annuler une signature, clôturer la séance, ou ouvrir la signature sur l'appareil du formateur. */
export async function POST(request: Request, ctx: RouteContext<"/api/seances/[id]/action">) {
  const { id } = await ctx.params;
  const g = await gererSeance(id, request.headers.get("x-jeton"));
  if (!g) return non("Accès refusé.", 403);
  const c = await request.json().catch(() => ({})) as { action?: string; emargement?: string; motif?: string };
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
    const liste = await emargementsSeance(admin, id);
    if (!liste.some((e) => e.formateur_id)) return non("Le formateur doit signer avant de clôturer.");
    const { data, error } = await admin.from("seances").update({ cloturee_le: new Date().toISOString(), cloturee_par: g.acteur, empreinte_cloture: empreinteListe(liste) })
      .eq("id", id).is("cloturee_le", null).select("id");
    if (error || !data?.length) return non("Clôture impossible. Réessayez.");
    // une signature arrivée au même instant doit entrer dans l'empreinte ; après la clôture, la base n'en accepte plus
    const finale = empreinteListe(await emargementsSeance(admin, id));
    if (finale !== empreinteListe(liste)) await admin.from("seances").update({ empreinte_cloture: finale }).eq("id", id);
    await noter("séance clôturée", { signatures: liste.length });
    return Response.json({ ok: true });
  }
  return non("Action inconnue.", 400);
}
