import { PDFDocument } from "pdf-lib";
import { gererSeance } from "@/lib/acces";
import { cleEmargement, emargementsSeance, etatSeance, horaire, personnesSeance } from "@/lib/emargement";
import { dateFr } from "@/lib/format";
import { empreinte } from "@/lib/signature";
import { supabaseAdmin } from "@/lib/supabase/admin";

const non = (erreur: string, status = 400) => Response.json({ erreur }, { status });

/** Feuille papier scannée : photos ou PDF réunis en un seul PDF, et présents relevés sur la feuille. */
export async function POST(request: Request, ctx: RouteContext<"/api/seances/[id]/papier">) {
  const { id } = await ctx.params;
  const g = await gererSeance(id, request.headers.get("x-jeton"));
  if (!g) return non("Accès refusé.", 403);
  if (g.seance.cloturee_le) return non("Cette séance est clôturée.", 409);
  if (etatSeance(g.seance) === "a_venir") return non("Cette séance n'a pas commencé.", 409);
  const f = await request.formData().catch(() => null);
  const pages = (f?.getAll("pages") ?? []).filter((x): x is File => x instanceof File && x.size > 0);
  if (!f || !pages.length) return non("Ajoutez au moins une photo ou un PDF.");

  const pdf = await PDFDocument.create();
  try {
    for (const p of pages) {
      const octets = new Uint8Array(await p.arrayBuffer());
      if (p.type === "application/pdf") {
        const src = await PDFDocument.load(octets);
        (await pdf.copyPages(src, src.getPageIndices())).forEach((x) => pdf.addPage(x));
      } else {
        const img = p.type === "image/png" ? await pdf.embedPng(octets) : await pdf.embedJpg(octets);
        const paysage = img.width > img.height;
        const page = pdf.addPage(paysage ? [841.89, 595.28] : [595.28, 841.89]);
        const t = img.scaleToFit(page.getWidth() - 20, page.getHeight() - 20);
        page.drawImage(img, { x: (page.getWidth() - t.width) / 2, y: (page.getHeight() - t.height) / 2, ...t });
      }
    }
  } catch {
    return non("Fichier illisible. Utilisez une photo JPEG ou PNG, ou un PDF sans mot de passe.");
  }
  const octets = await pdf.save();
  const admin = supabaseAdmin();
  const { toutes } = await personnesSeance(admin, g.seance);
  const faits = new Set((await emargementsSeance(admin, id)).map(cleEmargement));
  const presents = f.getAll("presents").map(String);
  const aAjouter = toutes.filter((p) => presents.includes(p.cle) && !faits.has(p.cle));

  const chemin = `feuilles/${id}/${crypto.randomUUID()}.pdf`;
  const { error: e1 } = await admin.storage.from("documents").upload(chemin, octets, { contentType: "application/pdf" });
  if (e1) return non("Enregistrement impossible. Réessayez.", 500);
  const { data: doc, error: e2 } = await admin.from("documents_session").insert({
    session_id: g.seance.session_id, seance_id: id, type: "feuille_papier", titre: `Feuille papier du ${dateFr(g.seance.date)}, ${horaire(g.seance)}`,
    fichier: chemin, empreinte: empreinte(octets), depose_par: g.acteur,
  }).select("id").single();
  if (e2) return non("Enregistrement impossible. Réessayez.", 500);
  if (aAjouter.length) {
    const { error } = await admin.from("emargements").insert(aAjouter.map((p) => ({
      seance_id: id, apprenant_id: p.role === "apprenant" ? p.id : null, formateur_id: p.role === "formateur" ? p.id : null, mode: "papier", document_id: doc.id,
    })));
    if (error) return non("La feuille est enregistrée, mais pas les présences. Rechargez la page et réessayez.", 409);
  }
  await admin.from("journal").insert({ qui: g.profilId, objet: "seance", objet_id: id, action: "feuille papier scannée", details: { par: g.acteur, document: doc.id, presents: aAjouter.length } });
  return Response.json({ ok: true, presents: aAjouter.length });
}
