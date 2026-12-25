import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { client, COORDONNEES, MENTIONS_TVA } from "@/data/pdc";
import { nombre } from "../alternance/calculs";
import { ajouterJours, aujourdhuiParis } from "../dates";
import { dateFr } from "../format";
import { supabaseAdmin } from "../supabase/admin";
import { euros, nb, periode } from "./convention";
import { lireOrganisme, parOrdre, stagiairesFormes, type Demande } from "./demande";
import { nouveauPapier } from "./papier";
import { lieu, nomModele, nomSalarie, prix } from "./regles";

/** Une facture à faire : au client, à l'OPCO en subrogation, ou le reste à la société quand l'OPCO ne paie pas tout. */
export type Proposition = { cle: "client" | "opco" | "solde"; payeur: string; adresse: string[]; canal: "opco" | "entreprise"; montant: number; acompte: number; email: string | null };
export type FactureDossier = { id: string; numero: string; cle: string | null; payeur: string | null; montant_ht: number; statut: string; date_facture: string; fichier: string | null; envoyee_le: string | null };

const centimes = (n: number) => Math.round(n * 100) / 100;

/** Factures du dossier, avec ce qui manque pour les créer et ce qu'une personne doit vérifier. */
export function proposerFactures(x: Demande): { liste: Proposition[]; manques: string[]; alertes: string[] } {
  const d = x.donnees, p = prix(d, x.salaries_pdc.length), { organisme: o } = lireOrganisme(x.dossiers.organismes), manques: string[] = [], alertes: string[] = [];
  if (!o.iban) manques.push("l'IBAN de l'organisme");
  if (!o.forme) manques.push("la forme juridique, le capital et le RCS de l'organisme");
  if (!p) return { liste: [], manques: [...manques, "le prix de la formation"], alertes };
  const type = client(d), prevues = nombre(d.heures) ?? 0, acompte = nombre(d.acompte) ?? 0;
  const absents = parOrdre(x.salaries_pdc).filter((s) => s.fin && s.fin.heures < prevues);
  if (absents.length) alertes.push(`${absents.map((s) => `${nomSalarie(s.donnees)} : ${nb(s.fin!.heures)} h suivies sur ${nb(prevues)}`).join(" ; ")}. ${type === "particulier" ? "Le montant est calculé au prorata, comme le prévoit le contrat." : d.forfait || type === "entreprise" ? "Vérifiez le montant à facturer." : "L'OPCO ne paie que les heures suivies : vérifiez les montants."}`);
  // le contrat ou la convention prévoit ce paiement, mais personne n'a encore dit qu'il est arrivé
  if (acompte) alertes.push(`Avez-vous bien reçu l'acompte de ${euros(acompte)} € ? Sinon, écrivez 0 dans « Déjà payé ».`);
  const base = { adresse: [d.voie ?? "", `${d.cp ?? ""} ${d.commune ?? ""}`.trim(), ...(d.siret ? [`SIRET ${d.siret.replace(/\s/g, "")}`] : [])], payeur: d.denomination ?? "", canal: "entreprise" as const, email: d.signataire_email || d.courriel || null };
  if (type === "particulier") {
    const suivies = x.salaries_pdc[0]?.fin?.heures ?? prevues, du = suivies < prevues && prevues ? centimes((p.pedagogique * suivies) / prevues + p.frais) : p.total;
    if (acompte > du) alertes.push(`Déjà payé : ${euros(acompte)} €, plus que le montant dû. Il faut rembourser la différence.`);
    return { liste: [{ ...base, cle: "client", montant: du, acompte: Math.min(acompte, du) }], manques, alertes };
  }
  if (type === "entreprise" || d.subrogation !== "oui") return { liste: [{ ...base, cle: "client", montant: p.total, acompte }], manques, alertes };
  const accord = x.dossiers.montant_accorde == null ? null : Number(x.dossiers.montant_accorde);
  if (accord == null) manques.push("le montant accordé par l'OPCO");
  if (!x.dossiers.numero_financeur) manques.push("le numéro de dossier de l'OPCO");
  // tarif à l'heure : les heures d'absence ne se facturent pas à l'OPCO ; un forfait de groupe reste entier, une personne vérifie
  const dues = prevues * x.salaries_pdc.length, suivies = absents.length && !p.forfait && dues ? x.salaries_pdc.reduce((t, s) => t + (s.fin?.heures ?? prevues), 0) / dues : 1;
  const accorde = Math.min(accord ?? 0, p.total), part = centimes(accorde * suivies), reste = centimes(p.total - accorde);
  return { liste: [
    ...(part > 0 ? [{ cle: "opco" as const, payeur: d.opco, adresse: [`Dossier n° ${x.dossiers.numero_financeur ?? ""}`, `Pour le compte de ${d.denomination}, SIRET ${d.siret?.replace(/\s/g, "")}`], canal: "opco" as const, montant: part, acompte: 0, email: null }] : []),
    ...(reste > 0 ? [{ ...base, cle: "solde" as const, montant: reste, acompte: Math.min(acompte, reste) }] : []),
  ], manques, alertes };
}

/** Facture sur le papier à en-tête, avec les mentions obligatoires (code de commerce L.441-9, code général des impôts annexe II 242 nonies A). */
export async function facturePdf(x: Demande, p: Proposition, numero: string, date: string) {
  const d = x.donnees, { organisme: o } = lireOrganisme(x.dossiers.organismes), total = prix(d, x.salaries_pdc.length), formes = stagiairesFormes(parOrdre(x.salaries_pdc)), particulier = client(d) === "particulier";
  const pdf = await nouveauPapier(`Facture ${numero}`, o), { texte } = pdf;
  pdf.grandTitre(`FACTURE N° ${numero}`, "");
  texte([["Date : "], dateFr(date), "   ", ["À payer avant le : "], dateFr(ajouterJours(date, 30))], { apres: 14 });
  texte([[o.denomination]], { apres: 1 });
  texte(`${o.forme ?? ""}${o.forme ? ", " : ""}Siret ${o.siret}, ${COORDONNEES.adresse}`, { apres: 12 });
  texte([["Client : "], [p.payeur]], { apres: 1 });
  p.adresse.filter(Boolean).forEach((l) => texte(l, { apres: 1 }));
  pdf.espace(14);
  const forfait = p.cle !== "client" || p.montant !== total?.total || total.forfait || !!total.frais, quantite = nb((nombre(d.heures) ?? 0) * x.salaries_pdc.length);
  pdf.tableau(["Désignation", "Quantité", "Prix unitaire HT", "Montant HT"], [[
    { t: `Action de formation : ${d.intitule}${p.cle === "opco" ? "\nPart prise en charge par l'OPCO" : p.cle === "solde" ? "\nPart restant à la charge de la société" : ""}` },
    { t: forfait ? "1" : `${quantite} heures` }, { t: `${euros(forfait ? p.montant : nombre(d.tarif) ?? 0)} €` }, { t: `${euros(p.montant)} €`, gras: true },
  ]], [250, 80, 85, 80], 40);
  texte(["Formation réalisée ", ...periode(d), `, ${nb(nombre(d.heures) ?? 0)} heures, ${lieu(d)}`], { apres: 3 });
  texte(["Stagiaires : ", formes.map((s) => `${nomModele(s.donnees)} (${nb(s.fin.heures)} h)`).join(", ")], { apres: 3 });
  if (!particulier && x.dossiers.numero_financeur && p.cle !== "opco") texte(`Dossier ${d.opco ?? "OPCO"} n° ${x.dossiers.numero_financeur}`, { apres: 3 });
  texte("Nature de l'opération : prestation de services", { apres: 12 });
  texte(["Total HT : ", [`${euros(p.montant)} €`]], { droite: true, apres: 1 });
  texte(`T.V.A. : ${MENTIONS_TVA[d.mention_tva] ?? MENTIONS_TVA["261"]}`, { droite: true, apres: 1 });
  if (p.acompte) texte(["Déjà payé : ", [`${euros(p.acompte)} €`]], { droite: true, apres: 1 });
  texte([[`NET À PAYER : ${euros(p.montant - p.acompte)} €`]], { droite: true, taille: 12, apres: 14 });
  texte(["Paiement par virement. IBAN : ", [o.iban ?? ""], ...(o.bic ? [" BIC : ", [o.bic] as [string]] : []), `. Référence à indiquer : ${numero}`]);
  texte(`Pas d'escompte pour paiement anticipé.${particulier ? "" : " En cas de retard : pénalités au taux de trois fois l'intérêt légal et indemnité forfaitaire de 40 € pour frais de recouvrement (articles L.441-10 et D.441-5 du code de commerce)."}`, { taille: 8 });
  return pdf.doc.save();
}

/** Prend le prochain numéro, crée le PDF et le range. Une seule facture par client et par dossier, même en cas de double clic. */
export async function emettreFacture(sb: SupabaseClient, x: Demande, p: Proposition): Promise<FactureDossier> {
  const jour = aujourdhuiParis(), admin = supabaseAdmin();
  for (let essai = 0; ; essai++) {
    const { data: numero, error: e1 } = await sb.rpc("prochain_numero_facture");
    if (e1) throw new Error(e1.message);
    const octets = await facturePdf(x, p, numero, jour);
    const { data: f, error } = await sb.from("factures").insert({ numero, dossier_id: x.dossier_id, cle: p.cle, date_facture: jour, echeance: ajouterJours(jour, 30), payeur: p.payeur, montant_ht: p.montant, canal: p.canal, statut: "emise" }).select("id").single();
    if (error?.code === "23505") {
      const { data: deja } = await sb.from("factures").select("id").eq("dossier_id", x.dossier_id).eq("cle", p.cle).neq("statut", "annulee").maybeSingle();
      if (!deja && essai < 4) continue; // numéro pris au même instant par une autre facture
      throw new Error(deja ? "Cette facture vient d'être créée. Rechargez la page." : "Aucun numéro libre. Recommencez.");
    }
    if (error) throw new Error(error.message);
    const fichier = `factures/${f.id}.pdf`, { error: e2 } = await admin.storage.from("documents").upload(fichier, octets, { contentType: "application/pdf" });
    const { data: finie, error: e3 } = e2 ? { data: null, error: e2 } : await sb.from("factures").update({ fichier }).eq("id", f.id).select("*").single();
    if (e3 || !finie) { await sb.from("factures").delete().eq("id", f.id); throw new Error(`La facture n'a pas pu être rangée (${e3?.message}). Recommencez.`); } // pas de facture sans document
    return finie as FactureDossier;
  }
}

