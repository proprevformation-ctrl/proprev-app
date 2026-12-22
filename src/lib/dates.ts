/** Date du jour à Paris, au format AAAA-MM-JJ. */
export function aujourdhuiParis() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
}

/** Ajoute un nombre de jours à une date AAAA-MM-JJ. */
export function ajouterJours(iso: string, jours: number) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + jours);
  return d.toISOString().slice(0, 10);
}
