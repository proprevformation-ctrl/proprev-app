import { BLOCS_DEMANDE, BLOCS_SALARIE, blocsDemande, blocsStagiaire, CENTRE, client, PORTAILS } from "@/data/pdc";
import type { Donnees } from "@/data/alternance";
import { nombre } from "../alternance/calculs";
import { erreursBlocs, manquesBlocs } from "../alternance/controles";
import type { Verdict } from "../controles";
import { ajouterJours, joursFeries } from "../dates";

export type Salarie = { id: string; donnees: Donnees };
/** `convention` : à régler avant de créer la convention. `depot` : à régler avant de déposer. */
export type Controle = Verdict & { pour: "convention" | "depot" };

/** Champs de la société et de la formation sans lesquels la convention serait fausse. */
const POUR_CONVENTION = new Set(["denomination", "siret", "voie", "cp", "commune", "signataire_nom", "signataire_qualite", "intitule", "objectif", "debut", "fin", "matin_debut", "matin_fin", "aprem_debut", "aprem_fin", "heures", "modalite", "distance", "lieu", "lieu_adresse", "type", "certification", "objectif_pro", "objectifs", "domaine", "secteur", "tarif", "dedit", "subrogation", "mention_tva"]);
const NOM = new Set(["nom", "prenom", "sexe"]);
const garder = (blocs: typeof BLOCS_DEMANDE, k: Set<string>, dedans: boolean) => blocs.map((b) => ({ ...b, champs: b.champs.filter((c) => k.has(c.k) === dedans) }));

export const nomSalarie = (s: Donnees) => [s.prenom, s.nom_usage || s.nom].filter(Boolean).join(" ") || "Salarié à préciser";
/** Nom comme dans les modèles : « NOM Prénom ». */
export const nomModele = (s: Donnees) => `${(s.nom_usage || s.nom).toUpperCase()} ${s.prenom}`;
export const civilite = (s: Donnees) => (s.sexe === "F" ? "Madame" : "Monsieur");
export const adresseSociete = (d: Donnees) => [d.voie, [d.cp, d.commune].filter(Boolean).join(" ")].filter(Boolean).join(", ");
export const lieu = (d: Donnees) => ({ centre: CENTRE, societe: adresseSociete(d), autre: d.lieu_adresse ?? "", distance: "À distance" })[d.lieu] ?? "";

// ---------- Jours et demi-journées ----------
export type Demi = { date: string; debut: string; fin: string };
const minutes = (h: string) => { const [a, b] = h.split(":").map(Number); return a * 60 + b; };
const heure = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
/** « 09:00 » devient « 09h », « 13:30 » devient « 13h30 ». */
export const heureFr = (h: string) => h.slice(0, 5).replace(":", "h").replace(/h00$/, "h");
export const dureeMinutes = (s: Pick<Demi, "debut" | "fin">) => minutes(s.fin) - minutes(s.debut);
const demis = (d: Donnees) => [[d.matin_debut, d.matin_fin], [d.aprem_debut, d.aprem_fin]].filter(([a, b]) => a && b && a < b).map(([debut, fin]) => ({ debut, fin }));
/** `long` : « 09h00 » comme sur les conventions acceptées, au lieu de « 09h ». */
export const horaires = (d: Donnees, long = false) => demis(d).map((x) => { const f = (h: string) => (long ? h.replace(":", "h") : heureFr(h)); return `de ${f(x.debut)} à ${f(x.fin)}`; }).join(" et ");
/** Dates écrites en toutes lettres (jj/mm/aaaa), dans l'ordre et sans double. */
const datesEcrites = (t = "") => [...new Set([...t.matchAll(/(\d{1,2})\/(\d{1,2})\/(\d{4})/g)].map(([, j, m, a]) => `${a}-${m.padStart(2, "0")}-${j.padStart(2, "0")}`))].filter((x) => dateValide(x)).sort();
const dateValide = (iso: string) => { const t = Date.parse(iso + "T00:00:00Z"); return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === iso; };
/** Nombre de jours de formation, d'après la durée et les horaires. */
export function jours(d: Donnees) {
  const h = nombre(d.heures), parJour = demis(d).reduce((t, x) => t + dureeMinutes(x), 0) / 60;
  return h ? Math.ceil(h / (parJour || 7)) : null;
}
/** Jours de formation : ceux qui sont écrits, sinon tous les jours de la période, sinon ses jours ouvrés. Null si on ne peut pas trancher. */
export function joursFormation(d: Donnees): string[] | null {
  const n = jours(d);
  if (!n || !d.debut || !d.fin || d.fin < d.debut) return null;
  if (d.dates) { const l = datesEcrites(d.dates); return l.length === n && l[0] === d.debut && l.at(-1) === d.fin ? l : null; }
  const tous: string[] = [];
  for (let j = d.debut; j <= d.fin && tous.length < 400; j = ajouterJours(j, 1)) tous.push(j);
  if (tous.length === n) return tous;
  const ouvres = tous.filter((j) => ![0, 6].includes(new Date(j + "T00:00:00Z").getUTCDay()) && !joursFeries(Number(j.slice(0, 4))).includes(j));
  return ouvres.length === n ? ouvres : null;
}
/** Demi-journées à émarger ; la dernière s'arrête quand la durée prévue est atteinte. */
export function demiJournees(d: Donnees): Demi[] | null {
  const l = joursFormation(d), ds = demis(d);
  if (!l || !ds.length) return null;
  let reste = Math.round(nombre(d.heures)! * 60);
  return l.flatMap((date) => ds.flatMap((x) => {
    const m = Math.min(dureeMinutes(x), reste);
    reste -= m;
    return m > 0 ? [{ date, debut: x.debut, fin: heure(minutes(x.debut) + m) }] : [];
  }));
}

/** Prix de la demande : forfait saisi, sinon tarif x heures x salariés. */
export function prix(d: Donnees, nb: number) {
  const forfait = nombre(d.forfait), tarif = nombre(d.tarif), heures = nombre(d.heures), frais = nombre(d.frais) ?? 0;
  const pedagogique = forfait || (tarif && heures && nb ? Math.round(tarif * heures * nb * 100) / 100 : null);
  return pedagogique ? { pedagogique, frais, total: pedagogique + frais, forfait: !!forfait } : null;
}

const liste = (l: string[]) => l.join(", ") + ".";

/** Contrôles avant la convention et avant le dépôt, d'après la procédure PDC. `accepte` : document déjà signé, la formation peut avoir commencé. */
export function controlerDemande(d: Donnees, salaries: Salarie[], manquesOrganisme: string[], jour: string, programme: boolean, accepte = false): Controle[] {
  const v: Controle[] = [];
  const non = (faux: unknown, pour: Controle["pour"], titre: string, detail: string, niveau: Verdict["niveau"] = "bloquant") => { if (faux) v.push({ pour, niveau, titre, detail }); };
  const qui = client(d), direct = qui !== "opco", quoi = qui === "particulier" ? "Personne et formation" : "Société et formation", blocs = blocsDemande(d);
  // sans OPCO il n'y a pas de dépôt : tout se règle avant la signature
  const tout = direct ? new Set(blocs.flatMap((b) => b.champs.map((c) => c.k))) : POUR_CONVENTION;
  const m1 = manquesBlocs(garder(blocs, tout, true), d), m2 = manquesBlocs(garder(blocs, tout, false), d);
  non(m1.length, "convention", `${quoi} à compléter`, liste(m1));
  non(m2.length, "depot", `${quoi} à compléter`, liste(m2));
  for (const t of erreursBlocs(blocs, d)) non(true, "convention", quoi, t);
  non(manquesOrganisme.length, "convention", "Fiche de l'organisme à compléter", liste(manquesOrganisme));

  non(!salaries.length, "convention", "Aucun salarié", "Ajoutez au moins un salarié à former.");
  const nirs = new Map<string, string>();
  if (qui === "entreprise") for (const { donnees } of salaries) {
    const nom = nomSalarie(donnees), n = manquesBlocs(blocsStagiaire(d), donnees);
    non(n.length, "convention", nom, `À compléter : ${liste(n)}`);
    for (const t of erreursBlocs(blocsStagiaire(d), donnees)) non(true, "convention", nom, t);
    non(!donnees.courriel, "convention", nom, "Sans e-mail, il ne recevra ni convocation ni attestation : la société les reçoit, et il signe sur l'appareil du formateur.", "attention");
  }
  if (!direct) for (const { donnees } of salaries) {
    const s = { ...donnees, opco: d.opco ?? "" }, nom = nomSalarie(s);
    const n1 = manquesBlocs(garder(BLOCS_SALARIE, NOM, true), s), n2 = manquesBlocs(garder(BLOCS_SALARIE, NOM, false), s);
    non(n1.length, "convention", nom, `À compléter : ${liste(n1)}`);
    non(n2.length, "depot", nom, `À compléter : ${liste(n2)}`);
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
    if (n && d.fin >= d.debut) {
      if (n > calendaires) non(true, "convention", "Durée et dates ne vont pas ensemble", `${d.heures} h font ${n} jours avec ces horaires, mais les dates n'en couvrent que ${calendaires}.`);
      else non(!joursFormation(d), "convention", "Dates exactes à écrire", `${d.heures} h font ${n} jour${n > 1 ? "s" : ""} avec ces horaires. Écrivez les ${n} dates dans « Dates exactes » : la première et la dernière doivent être celles de la période.`);
    }
    non(!(direct && accepte) && d.debut <= jour, direct ? "convention" : "depot", "Formation déjà commencée", direct ? "Le document doit être signé avant le premier jour. Choisissez d'autres dates." : "La demande doit être déposée avant le premier jour. Choisissez d'autres dates.");
    if (qui === "particulier") non(d.debut > jour && ajouterJours(jour, 15) > d.debut, "convention", "Délai de rétractation de 14 jours", "La personne pourra encore se rétracter après le début de la formation. Aucun paiement ne peut être demandé avant la fin de ce délai.", "attention");
    const delai = portail?.delai ?? 15;
    non(!direct && d.debut > jour && ajouterJours(jour, delai) > d.debut, "depot", "Dates trop proches", `Déposez au moins ${delai} jours avant le début. ${portail?.delaiNote ?? ""}`.trim(), "attention");
  }
  for (const [a, b, t] of [[d.matin_debut, d.matin_fin, "matin"], [d.aprem_debut, d.aprem_fin, "après-midi"]]) non(a && b && b <= a, "convention", "Horaires", `La fin doit être après le début (${t}).`);
  non(d.matin_fin && d.aprem_debut && d.aprem_debut < d.matin_fin, "convention", "Horaires", "L'après-midi commence avant la fin du matin.");
  non(!direct && !programme && !d.contenu, "convention", "Programme de la formation manquant", "La convention l'annonce en annexe 1. Ajoutez le PDF ci-dessous : il servira aussi pour les prochaines demandes.", "attention");
  non(!programme && !d.contenu, direct ? "convention" : "depot", "Programme de la formation manquant", direct ? "Il doit être joint au document à signer." : "Chaque OPCO le demande avec la convention.");
  non((nombre(d.distance) ?? 0) > (heures ?? Infinity), "convention", "Heures à distance", "Elles dépassent la durée totale.");
  non((d.modalite === "presentiel" && nombre(d.distance)) || (d.modalite === "presentiel" && d.lieu === "distance") || (d.modalite === "distance" && d.lieu && d.lieu !== "distance"), "convention", "Modalité et lieu ne vont pas ensemble", "Vérifiez la modalité, le lieu et les heures à distance.");

  if (p) {
    const budget = nombre(d.budget), acompte = nombre(d.acompte) ?? 0;
    non(budget != null && p.total > budget, "depot", "Prix au-dessus du budget restant", "Réduisez le prix ou le nombre de salariés, ou prévoyez un reste à payer par la société.");
    non(acompte > p.total, "convention", "Acompte", "Il dépasse le prix total.");
    non(qui === "particulier" && acompte > Math.round(p.total * 30) / 100, "convention", "Premier paiement trop élevé", "Un particulier ne peut pas payer plus de 30 % du prix avant la formation (article L.6353-6 du code du travail).");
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
