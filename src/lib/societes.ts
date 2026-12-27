type Rattache = { entreprise_id: string | null; entreprises: { nom: string } | null };

/** Regroupe des apprenants par société, dans l'ordre alphabétique ; ceux qui n'en ont pas viennent en dernier. */
export function parSociete<T extends Rattache>(apprenants: T[]) {
  const groupes = new Map<string | null, { id: string | null; nom: string; apprenants: T[] }>();
  for (const a of apprenants) {
    const g = groupes.get(a.entreprise_id) ?? { id: a.entreprise_id, nom: a.entreprises?.nom ?? "Société", apprenants: [] };
    g.apprenants.push(a);
    groupes.set(a.entreprise_id, g);
  }
  return [...groupes.values()].sort((x, y) => Number(!x.id) - Number(!y.id) || x.nom.localeCompare(y.nom, "fr"));
}
