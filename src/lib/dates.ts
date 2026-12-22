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

/** Jours fériés de métropole pour une année, au format AAAA-MM-JJ. */
export function joursFeries(annee: number): string[] {
  // dimanche de Pâques (calendrier grégorien)
  const a = annee % 19, b = Math.floor(annee / 100), c = annee % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  const paques = `${annee}-${String(Math.floor(n / 31)).padStart(2, "0")}-${String((n % 31) + 1).padStart(2, "0")}`;
  return [...["01-01", "05-01", "05-08", "07-14", "08-15", "11-01", "11-11", "12-25"].map((j) => `${annee}-${j}`), ajouterJours(paques, 1), ajouterJours(paques, 39), ajouterJours(paques, 50)];
}
