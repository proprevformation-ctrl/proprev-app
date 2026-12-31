import type { Champ } from "@/data/qualiopi";
import { PUBLIC, REGISTRES, type Registre } from "@/data/registres";
import { ajouterJours, heureParis } from "../dates";
import { controlerReponses, dateValide, lireReponses, type SectionPrete } from "../qualiopi/contenu";
import { defEtape, jourParis } from "./regles";

/** Lecture des formulaires des registres. Fonctions pures. */
export const section = (champs: Champ[]): SectionPrete[] => [{ titre: "", role: "proprev", blocs: champs }];
/** En ligne, on s'adresse à la personne elle-même. */
const VOUS: Record<string, string> = { qui: "Vous êtes", qualite: "Vous êtes", avec: "Avec qui êtes-vous en désaccord ?", lieu: "Où est-ce arrivé ?", nature: "De quoi s'agit-il ?", faits: "Que s'est-il passé ? Dates, paroles, témoins", souhaits: "Que souhaitez-vous ?", demande: "Ce que vous demandez" };
export const champsPublics = (r: keyof typeof PUBLIC) => PUBLIC[r].champs.map((k) => { const c = REGISTRES[r].champs.find((x) => x.k === k)!; return { ...c, l: VOUS[k] ?? c.l }; });
/** Date réelle, quand l'étape n'a pas été notée tout de suite. */
const QUAND: Champ = { k: "quand", l: "Si ce n'est pas aujourd'hui : date réelle", type: "date" };
export const champsEtape = (r: Registre, k: string): Champ[] => { const c = defEtape(r, k)?.champs ?? []; return c.some((x) => x.k === "date") ? c : [...c, QUAND]; };
export function lire(champs: Champ[], f: FormData, jour: string) {
  const s = section(champs), r = lireReponses(s, "proprev", f), e = controlerReponses(s, "proprev", r);
  for (const c of champs) if (c.type === "date" && r[c.k] && r[c.k] > jour) e.push(`${c.l} : cette date est dans le futur.`);
  return { r, e };
}
/** Reçue avant d'être saisie : le délai compte depuis ce jour-là, à midi. */
export function recuLe(v: string | null, maintenant = new Date()): Date | null {
  const jour = jourParis(maintenant);
  if (!v || v === jour) return maintenant;
  return dateValide(v) && v < jour && v > ajouterJours(jour, -366) ? new Date(heureParis(`${v}T12:00`)) : null;
}
/** Réponses en clair, pour l'écran et le PDF. */
export function enClair(champs: Champ[], r: Record<string, string>): [string, string][] {
  const l: [string, string][] = champs.filter((c) => r[c.k]).map((c) => [c.k === "quand" ? "Date réelle déclarée" : c.l.replace(/ \?$/, ""), c.type === "date" ? r[c.k].split("-").reverse().join("/") : c.type === "cases" ? r[c.k].split("\n").join(", ") : r[c.k]]);
  return r.sans_objet ? [["Sans objet", r.sans_objet], ...l] : l;
}
export const MENTION: Champ[] = [{ k: "texte", l: "Votre mention", type: "long", requis: true }];
export const MOTIFS = ["Maladie", "Rendez-vous médical ou administratif", "Transport", "Raison familiale", "Demande de l'employeur", "J'étais présent, c'est une erreur", "Autre"];
export const REPONSE_ABSENCE: Champ[] = [{ k: "motif", l: "Que s'est-il passé ?", type: "choix", options: MOTIFS, requis: true }, { k: "texte", l: "Un mot de plus, si vous voulez", type: "long" }];
