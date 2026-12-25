import { BLOCS, type Contrat, type Donnees, type Partie } from "@/data/alternance";
import { dateFr, euros } from "../format";
import { age, nombre, periodesRemuneration, salaireEmbauche } from "./calculs";

export type Rubrique = { titre: string; lignes: [string, string][] };

/** Libellé d'un choix (« 1 » donne « Française ») ou valeur telle quelle. */
const lire = (p: Partie, d: Donnees, k: string) => { const v = d[k] ?? ""; return BLOCS[p].flatMap((b) => b.champs).find((c) => c.k === k)?.options?.[v] ?? v; };
const adresse = (d: Donnees, p = "") => [[d[`${p}numero`], d[`${p}voie`]].filter(Boolean).join(" "), d[`${p}complement`], [d[`${p}cp`], d[`${p}commune`]].filter(Boolean).join(" ")].filter(Boolean).join(", ");
const jour = (v?: string) => (v ? dateFr(v) : "");
const oui = (v?: string) => ({ oui: "Oui", non: "Non" })[v ?? ""] ?? "";
const prix = (v?: string) => { const n = nombre(v); return n == null ? "" : euros(n); };

/** La demande dans l'ordre des écrans de l'OPCO, en huit rubriques. Une valeur vide reste à compléter. */
export function rubriques(x: Contrat, cfa: Donnees, opco: string | null, signee: boolean): Rubrique[] {
  const { employeur: e, apprenti: a, contrat: c, formation: f } = x;
  const periodes = periodesRemuneration(a.naissance, c), salaire = salaireEmbauche(periodes, c, (nombre(e.heures) ?? 0) + (nombre(e.minutes) ?? 0) / 60);
  const maitre = (n: 1 | 2): [string, string][] => [
    ["Nom, prénom", [e[`ma${n}_nom`], e[`ma${n}_prenom`]].filter(Boolean).join(" ")], ["Date de naissance", jour(e[`ma${n}_naissance`])], ["Mail", e[`ma${n}_courriel`] ?? ""], ["Emploi occupé", e[`ma${n}_emploi`] ?? ""],
    ["Diplôme le plus élevé", [e[`ma${n}_diplome`], e[`ma${n}_niveau`] && `niveau ${e[`ma${n}_niveau`]}`].filter(Boolean).join(", ")],
  ];
  return [
    { titre: "1. Introduction", lignes: [["Type de demande", "Contrat d'apprentissage"], ["Société", e.denomination ?? ""], ["OPCO", opco ?? ""]] },
    { titre: "2. Employeur", lignes: [
      ["Dénomination", e.denomination ?? ""], ["SIRET", e.siret ?? ""], ["Adresse", adresse(e)], ["Téléphone", e.telephone ?? ""], ["Mail", e.courriel ?? ""], ["Type d'employeur", lire("employeur", e, "type_employeur")],
      ["Code APE", e.naf ?? ""], ["Effectif", e.effectif ?? ""], ["IDCC (convention collective)", e.idcc ?? ""], ["Caisse de retraite complémentaire", e.retraite ?? ""],
    ] },
    { titre: "3. Apprenti", lignes: [
      ["Nom de naissance", a.nom ?? ""], ...(a.nom_usage ? [["Nom d'usage", a.nom_usage] as [string, string]] : []), ["Prénom", a.prenom ?? ""], ["NIR", a.nir ?? ""],
      ["Date de naissance", a.naissance ? `${dateFr(a.naissance)}${c.debut ? ` (${age(a.naissance, c.debut)} ans au début du contrat)` : ""}` : ""], ["Sexe", lire("apprenti", a, "sexe")],
      ["Lieu de naissance", a.naissance_commune ? `${a.naissance_commune}${a.naissance_dep ? ` (${a.naissance_dep})` : ""}` : ""], ["Nationalité", lire("apprenti", a, "nationalite")], ["Adresse", adresse(a)], ["Téléphone", a.telephone ?? ""], ["Mail", a.courriel ?? ""], ["RQTH", oui(a.rqth)],
      ["Situation avant le contrat", lire("apprenti", a, "situation")], ["Dernier diplôme préparé", [...new Set([a.dernier_intitule, lire("apprenti", a, "dernier_diplome")])].filter(Boolean).join(", ")], ["Dernière classe suivie", lire("apprenti", a, "derniere_classe")], ["Diplôme le plus élevé obtenu", lire("apprenti", a, "diplome_obtenu")],
      ...(a.mineur === "oui" ? [["Représentant légal", [a.rl_nom, adresse(a, "rl_"), a.rl_courriel].filter(Boolean).join(", ")] as [string, string]] : []),
    ] },
    { titre: "4. Maître d'apprentissage", lignes: [...maitre(1), ...(e.ma2_nom ? maitre(2).map(([l, v]): [string, string] => [`Second maître : ${l.toLowerCase()}`, v]) : [])] },
    { titre: "5. Contrat", lignes: [
      ["Type de contrat", lire("contrat", c, "type")], ...(c.type && c.type !== "11" ? [["N° du contrat précédent", c.precedent ?? ""] as [string, string]] : []), ["Date de signature", jour(c.conclusion)], ["Date de début", jour(c.debut)], ["Date de fin", jour(c.fin)],
      ["Durée de travail", e.heures ? `${e.heures} h ${(e.minutes || "0").padStart(2, "0")}` : ""], ["Machines dangereuses", oui(e.machines)],
      ["Rémunération", periodes.map((p) => `${periodes.length > 1 ? `du ${dateFr(p.du)} au ${dateFr(p.au)} : ` : ""}${String(p.taux).replace(".", ",")} % du ${c.base || "SMIC"}`).join(" ; ")], ["Salaire brut à l'embauche", salaire == null ? "" : euros(salaire)],
    ] },
    { titre: "6. Formation", lignes: [
      ["CFA", cfa.denomination ?? ""], ["UAI", cfa.uai ?? ""], ["SIRET", cfa.siret ?? ""], ["Adresse", adresse(cfa)], ...(f.lieu_nom ? [["Lieu de formation", [f.lieu_nom, adresse(f, "lieu_")].filter(Boolean).join(", ")] as [string, string]] : []),
      ["Intitulé", f.intitule ?? ""], ["RNCP", f.rncp ? `RNCP${f.rncp.replace(/\D/g, "")}` : ""], ["Code diplôme", f.code_diplome ?? ""], ["Début de la formation", jour(f.debut)], ["Fin", jour(f.fin)], ["Durée", f.heures ? `${f.heures} h dont ${f.distance || "0"} h à distance` : ""],
    ] },
    { titre: "7. Convention et financement", lignes: [["Coût pédagogique annuel", prix(f.prix)], ["Frais de premier équipement", prix(f.equipement) || "Aucun"], ["Subrogation", "Oui"], ["Pièce jointe", signee ? "Convention signée" : "Convention, encore à signer"]] },
    { titre: "8. Synthèse", lignes: [["Fait à", [e.commune, jour(c.conclusion) && `le ${jour(c.conclusion)}`].filter(Boolean).join(", ")], ["Pour finir", "Vérifier puis transmettre"]] },
  ];
}
