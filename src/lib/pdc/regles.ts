import { BLOCS_DEMANDE, BLOCS_SALARIE, CENTRE, PORTAILS } from "@/data/pdc";
import type { Donnees } from "@/data/alternance";
import { nombre } from "../alternance/calculs";
import { erreursBlocs, manquesBlocs } from "../alternance/controles";
import type { Verdict } from "../controles";
import { ajouterJours } from "../dates";

export type Salarie = { id: string; donnees: Donnees };
/** `convention` : à régler avant de créer la convention. `depot` : à régler avant de déposer. */
export type Controle = Verdict & { pour: "convention" | "depot" };

/** Champs de la société et de la formation sans lesquels la convention serait fausse. */
const POUR_CONVENTION = new Set(["denomination", "siret", "voie", "cp", "commune", "signataire_nom", "signataire_qualite", "intitule", "objectif", "debut", "fin", "horaires", "heures", "modalite", "distance", "lieu", "lieu_adresse", "type", "certification", "objectif_pro", "objectifs", "moyens_humains", "moyens", "tarif", "dedit", "subrogation", "mention_tva"]);
const NOM = new Set(["nom", "prenom", "sexe"]);
const garder = (blocs: typeof BLOCS_DEMANDE, k: Set<string>, dedans: boolean) => blocs.map((b) => ({ ...b, champs: b.champs.filter((c) => k.has(c.k) === dedans) }));

export const nomSalarie = (s: Donnees) => [s.prenom, s.nom_usage || s.nom].filter(Boolean).join(" ") || "Salarié à préciser";
export const adresseSociete = (d: Donnees) => [d.voie, [d.cp, d.commune].filter(Boolean).join(" ")].filter(Boolean).join(", ");
export const lieu = (d: Donnees) => ({ centre: CENTRE, societe: adresseSociete(d), autre: d.lieu_adresse ?? "", distance: "À distance" })[d.lieu] ?? "";
export const jours = (d: Donnees) => { const h = nombre(d.heures); return h ? Math.ceil(h / 7) : null; };

/** Prix de la demande : forfait saisi, sinon tarif x heures x salariés. */
export function prix(d: Donnees, nb: number) {
  const forfait = nombre(d.forfait), tarif = nombre(d.tarif), heures = nombre(d.heures), frais = nombre(d.frais) ?? 0;
  const pedagogique = forfait || (tarif && heures && nb ? Math.round(tarif * heures * nb * 100) / 100 : null);
  return pedagogique ? { pedagogique, frais, total: pedagogique + frais, forfait: !!forfait } : null;
}

const court = (l: string[]) => l.slice(0, 6).join(", ") + (l.length > 6 ? "…" : "") + ".";

/** Contrôles avant la convention et avant le dépôt, d'après la procédure PDC. */
export function controlerDemande(d: Donnees, salaries: Salarie[], manquesOrganisme: string[], jour: string): Controle[] {
  const v: Controle[] = [];
  const non = (faux: unknown, pour: Controle["pour"], titre: string, detail: string, niveau: Verdict["niveau"] = "bloquant") => { if (faux) v.push({ pour, niveau, titre, detail }); };
  const m1 = manquesBlocs(garder(BLOCS_DEMANDE, POUR_CONVENTION, true), d), m2 = manquesBlocs(garder(BLOCS_DEMANDE, POUR_CONVENTION, false), d);
  non(m1.length, "convention", "Société et formation à compléter", court(m1));
  non(m2.length, "depot", "Société et formation à compléter", court(m2));
  for (const t of erreursBlocs(BLOCS_DEMANDE, d)) non(true, "convention", "Société et formation", t);
  non(manquesOrganisme.length, "convention", "Fiche de l'organisme à compléter", court(manquesOrganisme));

  non(!salaries.length, "convention", "Aucun salarié", "Ajoutez au moins un salarié à former.");
  const nirs = new Map<string, string>();
  for (const { donnees } of salaries) {
    const s = { ...donnees, opco: d.opco ?? "" }, nom = nomSalarie(s);
    const n1 = manquesBlocs(garder(BLOCS_SALARIE, NOM, true), s), n2 = manquesBlocs(garder(BLOCS_SALARIE, NOM, false), s);
    non(n1.length, "convention", nom, `À compléter : ${court(n1)}`);
    non(n2.length, "depot", nom, `À compléter : ${court(n2)}`);
    for (const t of erreursBlocs(BLOCS_SALARIE, s)) non(true, "depot", nom, t);
    const nir = donnees.nir?.replace(/\W/g, "").slice(0, 13);
    if (nir) { non(nirs.has(nir), "depot", nom, `Même numéro de sécurité sociale que ${nirs.get(nir)}.`); nirs.set(nir, nom); }
    non(donnees.contrat === "cdd" && donnees.fin_contrat && d.fin && donnees.fin_contrat < d.fin, "depot", nom, "Son CDD se termine avant la fin de la formation.");
    non(donnees.entree && d.debut && donnees.entree > d.debut, "depot", nom, "Sa date d'entrée est après le début de la formation.");
  }

  const effectif = nombre(d.effectif), heures = nombre(d.heures), p = prix(d, salaries.length), portail = PORTAILS[d.opco], n = jours(d);
  non(effectif != null && salaries.length > effectif, "depot", "Plus de stagiaires que de salariés", "Vérifiez l'effectif de la société.");
  non(effectif != null && effectif >= 50, "depot", "Société de 50 salariés ou plus", "Les fonds du PDC sont réservés aux sociétés de moins de 50 salariés. Vérifiez avec l'OPCO ce qui peut être financé.", "attention");
  if (d.debut && d.fin) {
    non(d.fin < d.debut, "convention", "Dates de la formation", "Le dernier jour doit être après le premier.");
    const calendaires = Math.round((Date.parse(d.fin) - Date.parse(d.debut)) / 864e5) + 1;
    non(n && d.fin >= d.debut && n > calendaires, "convention", "Durée et dates ne vont pas ensemble", `${d.heures} h font ${n} jours de 7 h, mais les dates n'en couvrent que ${calendaires}.`);
    if (n) non(calendaires > n && !d.dates, "convention", "Dates à préciser", `La période dure ${calendaires} jours pour ${n} jour${n > 1 ? "s" : ""} de formation. Si les jours ne se suivent pas, écrivez les dates exactes.`, "attention");
    non(d.debut <= jour, "depot", "Formation déjà commencée", "La demande doit être déposée avant le premier jour. Choisissez d'autres dates.");
    const delai = portail?.delai ?? 15;
    non(d.debut > jour && ajouterJours(jour, delai) > d.debut, "depot", "Dates trop proches", `Déposez au moins ${delai} jours avant le début. ${portail?.delaiNote ?? ""}`.trim(), "attention");
  }
  non((nombre(d.distance) ?? 0) > (heures ?? Infinity), "convention", "Heures à distance", "Elles dépassent la durée totale.");
  non((d.modalite === "presentiel" && nombre(d.distance)) || (d.modalite === "presentiel" && d.lieu === "distance") || (d.modalite === "distance" && d.lieu && d.lieu !== "distance"), "convention", "Modalité et lieu ne vont pas ensemble", "Vérifiez la modalité, le lieu et les heures à distance.");

  if (p) {
    const budget = nombre(d.budget), acompte = nombre(d.acompte) ?? 0;
    non(budget != null && p.total > budget, "depot", "Prix au-dessus du budget restant", "Réduisez le prix ou le nombre de salariés, ou prévoyez un reste à payer par la société.");
    non(acompte > p.total, "convention", "Acompte", "Il dépasse le prix total.");
    if (d.opco === "Constructys" && heures && n) {
      const horaire = p.pedagogique / heures / Math.max(salaries.length, 1);
      non(horaire > 24, "depot", "Tarif au-dessus du plafond Constructys", "Bâtiment, règle 2026 : 24 € HT de l'heure par salarié.", "attention");
      non(d.type === "intra" && p.pedagogique / n > 840, "depot", "Prix par jour au-dessus du plafond Constructys", "Bâtiment, règle 2026 : 840 € HT par jour maximum pour un groupe en intra.", "attention");
    }
  }
  non(d.compte_ouvert === "non", "depot", "Compte OPCO à ouvrir", "Sans compte ouvert, rien ne peut être déposé. C'est la société qui ouvre son compte.");
  non(d.branche_ok === "non", "depot", "Formation ou branche non financée", "L'OPCO refusera la demande.");
  non(d.en_poste === "non", "depot", "Salarié qui ne sera plus en poste", "Retirez-le de la demande.");
  if (d.opco === "AKTO") {
    non(/\bEPI\b|extincteur|incendie/i.test(d.intitule ?? ""), "depot", "Sujet refusé par AKTO", "EPI et extincteurs : la sécurité est à la charge de l'employeur.", "attention");
    non(d.debut >= "2027" && (effectif ?? 0) < 50, "depot", "AKTO : branches suspendues en 2027", "AKTO refuse les demandes 2027 des sociétés de moins de 50 salariés dans plusieurs branches. Vérifiez la branche sur akto.fr avant de préparer la suite.", "attention");
  }
  if (d.subrogation === "oui") {
    non(portail?.subrogation50 && effectif != null && effectif >= 50, "depot", "Subrogation à vérifier", `${d.opco} la réserve aux sociétés de moins de 50 salariés.`, "attention");
    non(["AKTO", "OPCO EP"].includes(d.opco) && nombre(d.budget) == null, "depot", "Subrogation à vérifier", `${d.opco} l'accepte seulement si le PDC paie 100 % du prix. Indiquez le budget restant pour le vérifier.`, "attention");
    non(d.opco === "Constructys", "depot", "Subrogation à vérifier", jour <= "2026-12-31" ? "Constructys l'a suspendue jusqu'au 31/12/2026 : la société paie, puis se fait rembourser." : "Constructys l'avait suspendue fin 2026 : lisez la règle sur son portail.", "attention");
  }
  return v;
}
