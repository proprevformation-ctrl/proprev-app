import type { NextRequest } from "next/server";
import * as XLSX from "xlsx";
import { moi } from "@/lib/auth";
import { agenda, classer, ETAPES, filtrer, NOMS_TYPES, nomOpco, personnes, promotions } from "@/lib/classement";
import { lireDossiers, lireParametres } from "@/lib/dossiersListe";
import { dateFr, STATUTS_DOSSIER } from "@/lib/format";
import { pdfCalendrier } from "@/lib/pdfCalendrier";
import { supabaseServeur } from "@/lib/supabase/server";

const TYPES = { xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", pdf: "application/pdf", ics: "text/calendar; charset=utf-8" };

/** Télécharge ce qui est affiché : la liste classée (Excel), le calendrier (PDF) ou un agenda (.ics). */
export async function GET(req: NextRequest) {
  const m = await moi();
  if (m.role === "formateur") return new Response("Accès refusé", { status: 403 });
  const params = Object.fromEntries(req.nextUrl.searchParams);
  const { f, vue, mois } = lireParametres(params);
  const format = params.format === "pdf" || params.format === "ics" ? params.format : "xlsx";
  const dossiers = filtrer(await lireDossiers(await supabaseServeur()), f);
  const filtres = [f.type ? NOMS_TYPES[f.type] : "Tous les financements", f.statut && f.statut !== "tous" ? ETAPES[f.statut] : "tous les statuts", ...(f.q ? [`recherche « ${f.q} »`] : [])].join(" · ");
  const grandeVue = vue === "annee" ? "annee" : "mois";
  let corps: BodyInit, nom: string;
  if (format === "pdf") {
    corps = new Uint8Array(await pdfCalendrier(promotions(dossiers), grandeVue, mois, filtres));
    nom = `Calendrier_${grandeVue === "mois" ? mois : mois.slice(0, 4)}`;
  } else if (format === "ics") {
    corps = agenda(promotions(dossiers), new Date());
    nom = "Agenda_formations";
  } else {
    const classeur = XLSX.utils.book_new();
    for (const c of classer(dossiers)) {
      const feuille = XLSX.utils.aoa_to_sheet([
        [...(c.parOpco ? ["OPCO", "Session"] : ["Promotion", "OPCO ou financeur"]), "Du", "Au", "Apprenants", "Entreprise", "Référence", "N° financeur", "Statut", "Demandé (€ HT)", "Accordé (€ HT)"],
        ...c.groupes.flatMap((g) => g.promotions.flatMap((p) => p.dossiers.map((d) => [
          ...(c.parOpco ? [g.nom, p.nom] : [p.nom, d.financeur ?? d.entreprises?.opco ? nomOpco(d) : ""]),
          d.date_debut ? dateFr(d.date_debut) : "", d.date_fin ? dateFr(d.date_fin) : "", personnes(d).join(", "), d.entreprises?.nom ?? "", d.reference ?? "", d.numero_financeur ?? "", STATUTS_DOSSIER[d.statut],
          d.montant_demande === null ? null : Number(d.montant_demande), d.montant_accorde === null ? null : Number(d.montant_accorde),
        ]))),
      ]);
      feuille["!cols"] = [38, 38, 11, 11, 40, 28, 26, 18, 12, 15, 15].map((wch) => ({ wch }));
      feuille["!autofilter"] = { ref: feuille["!ref"]! };
      // un nom d'onglet Excel : 31 caractères au plus, sans / ni :
      XLSX.utils.book_append_sheet(classeur, feuille, NOMS_TYPES[c.type].replace(/ \(.*/, "").replace("Contrats de professionnalisation", "Contrats pro").slice(0, 31));
    }
    if (!classeur.SheetNames.length) XLSX.utils.book_append_sheet(classeur, XLSX.utils.aoa_to_sheet([["Aucun dossier avec ces filtres."]]), "Dossiers");
    corps = new Uint8Array(XLSX.write(classeur, { type: "buffer", bookType: "xlsx" }));
    nom = ["Dossiers", f.type, f.statut].filter(Boolean).join("_");
  }
  return new Response(corps, { headers: { "Content-Type": TYPES[format], "Content-Disposition": `attachment; filename="${nom}.${format}"`, "Cache-Control": "no-store" } });
}
