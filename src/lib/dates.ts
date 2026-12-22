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

/** Une date et heure saisie à l'heure de Paris (AAAA-MM-JJTHH:MM), convertie en instant UTC. */
export function heureParis(local: string) {
  const essai = new Date(local + ":00Z");
  const decalage = new Date(essai.toLocaleString("en-US", { timeZone: "Europe/Paris" })).getTime() - new Date(essai.toLocaleString("en-US", { timeZone: "UTC" })).getTime();
  return new Date(essai.getTime() - decalage).toISOString();
}
