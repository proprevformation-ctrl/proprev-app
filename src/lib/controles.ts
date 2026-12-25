import { joursAvant } from "./format";

export type Verdict = { niveau: "bloquant" | "attention"; titre: string; detail: string };

type Dossier = {
  type: string; statut: string; date_depot: string | null; date_debut: string | null; date_fin: string | null;
  montant_accorde: number | string | null;
};

/**
 * Contrôles avant dépôt et avant facture.
 * Chaque règle vient d'une erreur déjà constatée sur un portail (repris du détecteur de pièges du Cockpit).
 */
export function controlerDossier(d: Dossier, opts: { nbApprenants: number; effectif: number | null; factures: { date_facture: string; montant_ht: number | string }[] }) {
  const v: Verdict[] = [];
  const opcoPlan = d.type === "pdc";
  if (d.date_depot && d.date_debut) {
    const ecart = Math.round((new Date(d.date_debut).getTime() - new Date(d.date_depot).getTime()) / 864e5);
    if (opcoPlan && ecart < 0) v.push({ niveau: "bloquant", titre: "Dépôt après le début de la formation", detail: "Le dossier doit être déposé avant le premier jour, sinon l'OPCO refuse." });
    else if (d.type === "agefice" && ecart < 15) v.push({ niveau: "bloquant", titre: "Dépôt AGEFICE trop tardif", detail: "La demande doit partir au moins 15 jours calendaires avant le début." });
    else if (opcoPlan && ecart < 15) v.push({ niveau: "attention", titre: "Dépôt tardif", detail: "Moins de 15 jours avant le début : l'accord risque d'arriver trop tard." });
  }
  if (!d.date_depot && d.statut === "a_preparer" && d.date_debut) {
    const j = joursAvant(d.date_debut);
    if (["alternance", "contrat_pro"].includes(d.type)) {
      if (j !== null && j < 15) v.push({ niveau: "attention", titre: j < 0 ? "Contrat commencé, pas encore déposé" : `Contrat dans ${j} jours`, detail: "Le contrat doit être transmis à l'OPCO au plus tard 5 jours ouvrables après son début." });
    } else if (j !== null && j < 0) v.push({ niveau: "bloquant", titre: "Formation commencée sans dépôt", detail: "La formation a commencé et le dossier n'est pas déposé." });
    else if (j !== null && j < 15) v.push({ niveau: "attention", titre: `Formation dans ${j} jours`, detail: "Déposez le dossier maintenant." });
  }
  if (opts.effectif != null && opts.nbApprenants > opts.effectif) v.push({ niveau: "bloquant", titre: "Plus de stagiaires que de salariés", detail: "Les stagiaires doivent être salariés de l'entreprise aux dates de formation." });
  // l'alternance se facture par échéances, pendant le contrat
  const parEcheances = ["alternance", "contrat_pro"].includes(d.type);
  for (const f of opts.factures) {
    if (!parEcheances && d.date_fin && f.date_facture < d.date_fin) v.push({ niveau: "bloquant", titre: "Facture datée avant la fin de la formation", detail: "La facture se date le dernier jour de formation ou après." });
    if (d.montant_accorde != null && Number(f.montant_ht) > Number(d.montant_accorde)) v.push({ niveau: "bloquant", titre: "Montant facturé supérieur à l'accord", detail: "Facturez le montant accordé, pas le devis." });
  }
  if (d.statut === "realise" && d.date_fin && (joursAvant(d.date_fin) ?? 0) < -15 && !opts.factures.length) v.push({ niveau: "attention", titre: "Formation terminée depuis plus de 15 jours sans facture", detail: "Facturez maintenant." });
  return v;
}
