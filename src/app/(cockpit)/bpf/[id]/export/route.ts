import * as XLSX from "xlsx";
import { moi, peutEcrire } from "@/lib/auth";
import { lignesCerfa, LIGNES_C, OBJECTIFS_F3, PUBLICS_F1, SOUS_TRAITANCES } from "@/lib/bpf";
import { lireBpf } from "@/lib/bpfDonnees";
import { dateFr } from "@/lib/format";
import { supabaseServeur } from "@/lib/supabase/server";

/** Classeur Excel : le bilan, puis le détail ligne à ligne qui le justifie (sans nom de stagiaire). */
export async function GET(_: Request, { params }: RouteContext<"/bpf/[id]/export">) {
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) return new Response("Accès refusé", { status: 403 });
  const { id } = await params;
  const lu = await lireBpf(await supabaseServeur(), id);
  if (!lu) return new Response("Bilan introuvable", { status: 404 });
  const { ex, bilan: b } = lu;
  const etat = ex.depose_le ? `Déposé le ${dateFr(ex.depose_le)}` : "Brouillon, non déposé";
  const feuille = (lignes: (string | number | null)[][], largeurs: number[]) => {
    const f = XLSX.utils.aoa_to_sheet(lignes);
    f["!cols"] = largeurs.map((wch) => ({ wch }));
    return f;
  };
  const classeur = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(classeur, feuille([
    [`Bilan pédagogique et financier ${ex.annee}`, ex.organismes?.nom ?? ""],
    ["N° de déclaration d'activité", ex.organismes?.nda ?? "à compléter"], ["SIRET", ex.organismes?.siret ?? "à compléter"],
    ["Exercice", `${dateFr(ex.debut)} au ${dateFr(ex.fin)}`], ["État", etat], [],
    ...lignesCerfa(b).flatMap((c) => [[c.cadre, "", ...c.colonnes], ...c.lignes.map((l) => [l.ligne, l.libelle, ...l.valeurs]), []]),
  ], [46, 62, 14, 14]), "Bilan");
  XLSX.utils.book_append_sheet(classeur, feuille([
    ["Facture", "Date", "Payeur", "Montant HT", "Compté dans cet exercice", "Ligne", "Libellé", "Relu"],
    ...b.factures.map((f) => [f.numero, dateFr(f.date), f.payeur, f.total, f.montant, f.ligne, f.ligne && LIGNES_C[f.ligne], f.confirme ? "oui" : "non"]),
  ], [16, 12, 32, 14, 22, 8, 56, 8]), "Factures");
  XLSX.utils.book_append_sheet(classeur, feuille([
    ["Dossier", "Client et formation", "Stagiaires", "Heures suivies", "À distance", "Public", "Objectif", "Spécialité", "Sous-traitance", "Relu"],
    ...b.dossiers.map((d) => [d.nom, d.detail, d.nb_stagiaires, d.heures_stagiaires, d.nb_distance, d.type_stagiaire && PUBLICS_F1[d.type_stagiaire], d.objectif && OBJECTIFS_F3[d.objectif], d.specialite, SOUS_TRAITANCES[d.sous_traitance], d.confirme ? "oui" : "non"]),
  ], [26, 48, 12, 16, 12, 40, 48, 12, 28, 8]), "Dossiers");
  const corps = new Uint8Array(XLSX.write(classeur, { type: "buffer", bookType: "xlsx" }));
  const nom = `BPF_${ex.annee}_${(ex.organismes?.nom ?? "organisme").normalize("NFD").replace(/[^a-zA-Z0-9]+/g, "_")}.xlsx`;
  return new Response(corps, { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${nom}"`, "Cache-Control": "no-store" } });
}
