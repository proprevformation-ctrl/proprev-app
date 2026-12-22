type D = {
  type: string; date_debut: string | null; date_fin: string | null; montant_demande: number | null; organisme_id: string | null;
  entreprises: { siret: string | null; effectif: number | null; adresse: string | null } | null;
  formations: { intitule: string } | null; dossier_apprenants: unknown[];
};

/** Ce qui manque pour déposer la demande : à demander au client, ou à compléter par l'équipe. */
export function manquesDepot(d: D) {
  const alternance = d.type === "alternance" || d.type === "contrat_pro";
  const e = d.entreprises;
  const garder = (l: (string | false | null)[]) => l.filter((x): x is string => Boolean(x));
  return {
    client: garder([
      e && !e.siret && "le SIRET de l'entreprise",
      e && !e.adresse && "l'adresse de l'entreprise",
      e && e.effectif == null && "le nombre de salariés",
      !d.dossier_apprenants.length && (alternance ? "le nom et les coordonnées de l'alternant" : "la liste des participants (nom, prénom, e-mail)"),
    ]),
    interne: garder([
      !e && ["pdc", "alternance", "contrat_pro", "poei"].includes(d.type) && "entreprise",
      !d.organisme_id && "organisme qui porte la formation",
      !d.formations && "formation",
      !d.date_debut && "date de début",
      !d.date_fin && "date de fin",
      d.montant_demande == null && "montant demandé",
    ]),
  };
}
