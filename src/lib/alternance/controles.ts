import { BLOCS, PARTIES, type Bloc, type Champ, type Contrat, type Donnees, type Partie } from "@/data/alternance";
import type { Verdict } from "../controles";
import { ajouterJours } from "../dates";
import { age, ajouterMois, limiteDepot, nbJours, niveau6, nombre, periodesRemuneration } from "./calculs";

const chiffres = (t = "") => t.replace(/\D/g, "");
export const nettoyerNir = (t = "") => t.toUpperCase().replace(/[^0-9AB]/g, "").slice(0, 13);

/** Vrai si la clé est écrite (15 caractères) et qu'elle ne correspond pas aux 13 premiers. */
function cleNirFausse(t: string) {
  const n = t.toUpperCase().replace(/[^0-9AB]/g, "");
  if (!/^\d{5}(\d{2}|2[AB])\d{8}$/.test(n)) return false;
  return 97 - (Number(n.slice(0, 13).replace("2A", "19").replace("2B", "18")) % 97) !== Number(n.slice(13));
}

/** Clé de contrôle d'un SIRET (La Poste a sa propre règle). */
export function siretValide(t?: string) {
  const s = chiffres(t);
  if (s.length !== 14) return false;
  const somme = [...s].reverse().reduce((n, c, i) => { const x = Number(c) * (i % 2 ? 2 : 1); return n + (x > 9 ? x - 9 : x); }, 0);
  return somme % 10 === 0 || (s.startsWith("356000000") && [...s].reduce((n, c) => n + Number(c), 0) % 5 === 0);
}

export const estRequis = (c: Champ, d: Donnees) => c.requis === true || (typeof c.requis === "function" && c.requis(d));

/** Champs obligatoires encore vides dans une partie. */
export const manques = (partie: Partie, d: Donnees) => manquesBlocs(BLOCS[partie], d);
export function manquesBlocs(blocs: Bloc[], d: Donnees) {
  return blocs.flatMap((b) => b.champs.filter((c) => estRequis(c, d) && !d[c.k]?.trim()).map((c) => `${c.l}${/^(ma\d|rl|lieu)_/.test(c.k) ? ` (${b.titre.toLowerCase()})` : ""}`));
}

/** Format des réponses : dates, e-mails, nombres, choix, SIRET, codes postaux. */
export const erreursBlocs = (blocs: Bloc[], d: Donnees) => erreursChamps(blocs, d).map((e) => e.t);
/** Les mêmes, avec la case concernée. */
export function erreursChamps(blocs: Bloc[], d: Donnees) {
  const l: { k: string; t: string }[] = [];
  for (const c of blocs.flatMap((b) => b.champs)) {
    const v = d[c.k];
    if (!v) continue;
    const e = (faux: unknown, t: string) => { if (faux) l.push({ k: c.k, t }); };
    e(c.type === "date" && !/^(19|20)\d{2}-\d{2}-\d{2}$/.test(v), `${c.l} : date à corriger.`);
    e(c.type === "heure" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v), `${c.l} : heure à corriger.`);
    e(c.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), `${c.l} : adresse à corriger.`);
    e(c.type === "nombre" && (nombre(v) ?? -1) < 0, `${c.l} : nombre à corriger.`);
    e(c.options && !Object.hasOwn(c.options, v), `${c.l} : choix à refaire.`);
    e(/(^|_)siret$/.test(c.k) && !siretValide(v), `${c.l} : ce SIRET n'est pas valable, vérifiez les 14 chiffres.`);
    e(/(^|_)cp$/.test(c.k) && !/^\d{5}$/.test(v), `${c.l} : 5 chiffres attendus.`);
    e(/uai$/.test(c.k) && !/^\d{7}[A-Z]$/i.test(v), `${c.l} : 7 chiffres et une lettre attendus.`);
    e(c.k === "naf" && !/^\d{4}[A-Z]$/i.test(v.replace(/\W/g, "")), "Code APE : 4 chiffres et une lettre attendus.");
    e(c.k === "idcc" && !/^\d{1,4}$/.test(v), "Code IDCC : 4 chiffres attendus.");
  }
  if (d.nir) {
    const n = nettoyerNir(d.nir), e = (faux: unknown, t: string) => { if (faux) l.push({ k: "nir", t }); };
    e(!/^\d{5}(\d{2}|2[AB])\d{6}$/.test(n), "Numéro de sécurité sociale : 13 caractères attendus, sans la clé.");
    e(/^\d{3}(00|1[3-9])/.test(n), "Le numéro de sécurité sociale contient un mois de naissance impossible.");
    e(cleNirFausse(d.nir), "Numéro de sécurité sociale : la clé (les 2 derniers chiffres) ne correspond pas. Un chiffre est sans doute faux.");
    e(d.sexe && /^[12]/.test(n) && (n[0] === "1") !== (d.sexe === "M"), "Le numéro de sécurité sociale ne correspond pas au sexe indiqué.");
    e(d.naissance && /^[12]/.test(n) && n.slice(1, 3) !== d.naissance.slice(2, 4), "Le numéro de sécurité sociale ne correspond pas à l'année de naissance.");
  }
  return l;
}

/** Erreurs de saisie qu'on peut montrer tout de suite à la personne qui remplit. */
export function erreurs(partie: Partie, d: Donnees): string[] {
  const l = erreursBlocs(BLOCS[partie], d);
  const e = (faux: unknown, t: string) => { if (faux) l.push(t); };
  if (partie === "employeur") {
    e(d.attestation_maitre === "non" || d.attestation_pieces === "non", "Les deux attestations de l'employeur sont nécessaires pour déposer le contrat.");
    e(d.ma1_courriel && d.ma1_courriel === d.ma2_courriel, "Les deux maîtres d'apprentissage ont le même e-mail.");
  }
  return l;
}

const cle = (e: Donnees) => `${e.ma1_nom} ${e.ma1_prenom} ${e.ma1_naissance}`.toLowerCase().trim();

/** Tout ce qu'un OPCO vérifie et qu'on peut contrôler avant le dépôt. `autres` : les autres contrats de la même entreprise. */
export function controlerContrat(x: Contrat, cfa: Donnees, manquesCfa: string[], jour: string, depose: boolean, autres: Contrat[] = []): Verdict[] {
  const v: Verdict[] = [];
  const non = (faux: unknown, titre: string, detail: string, niveau: Verdict["niveau"] = "bloquant") => { if (faux) v.push({ niveau, titre, detail }); };
  const { employeur: e, apprenti: a, contrat: c, formation: f } = x;
  for (const p of Object.keys(PARTIES) as Partie[]) {
    const m = manques(p, x[p]);
    non(m.length, `${PARTIES[p]} : ${m.length} information${m.length > 1 ? "s" : ""} à compléter`, m.slice(0, 6).join(", ") + (m.length > 6 ? "…" : "") + ".");
    for (const t of erreurs(p, x[p])) non(true, PARTIES[p], t);
  }
  non(manquesCfa.length, "Identité du CFA à compléter", manquesCfa.join(", ") + ".");
  if (c.debut && c.fin) {
    non(c.fin <= c.debut, "Dates du contrat", "La fin doit être après le début.");
    non(c.conclusion > c.debut, "Contrat signé après son début", "La date de conclusion doit être au plus tard le premier jour du contrat.");
    non(c.debut_pratique && (c.debut_pratique < c.debut || c.debut_pratique > c.fin), "Premier jour chez l'employeur", "Il doit tomber pendant le contrat.");
    const mois = c.fin > c.debut && c.fin < ajouterJours(ajouterMois(c.debut, 6), -1);
    non(mois && !c.derogation, "Contrat de moins de 6 mois", "La durée minimale est de 6 mois, sauf dérogation à indiquer.");
    non(c.fin >= ajouterMois(c.debut, a.rqth === "oui" ? 48 : 36), "Contrat trop long", "La durée maximale est de 3 ans, 4 ans pour un travailleur handicapé.");
    if (f.debut) {
      non(f.debut > ajouterMois(c.debut, 3), "Formation trop tardive", "La formation au CFA doit commencer au plus tard 3 mois après le début du contrat.");
      non(f.debut < ajouterMois(c.debut, -3), "Formation commencée trop tôt", "Un apprenti peut commencer au CFA au plus 3 mois avant son contrat.");
    }
    non(f.fin && f.fin > c.fin, "Examen après la fin du contrat", "La fin du contrat doit couvrir les épreuves.", "attention");
    const h = nombre(f.heures);
    if (h) {
      const minimum = Math.round((0.25 * 1607 * nbJours(c.debut, c.fin)) / 365);
      non(h < minimum, "Durée de formation faible", `Environ ${minimum} heures sont attendues : la formation doit représenter au moins 25 % de la durée du contrat.`, "attention");
      non((nombre(f.distance) ?? 0) > h, "Heures à distance", "Elles dépassent la durée totale.");
      non((nombre(f.distance) ?? 0) / h >= 0.8, "Formation presque toute à distance", "À partir de 80 % à distance, la prise en charge baisse de 20 %, sauf certifications exemptées. C'est déjà compté dans l'échéancier.", "attention");
    }
    if (!depose) {
      const l = limiteDepot(c.debut);
      non(jour > l, "Délai de dépôt dépassé", "Le contrat devait partir à l'OPCO au plus tard 5 jours ouvrables après son début. Déposez-le sans attendre.", "attention");
    }
    if (a.naissance) {
      const ans = age(a.naissance, c.debut);
      non(ans < 15, "Âge de l'apprenti", "Il doit avoir au moins 15 ans.");
      non(ans === 15 && !c.derogation, "Apprenti de 15 ans", "Indiquez la dérogation « moins de 16 ans » : elle demande d'avoir terminé le collège.");
      non(ans >= 30 && !c.derogation && a.rqth !== "oui" && a.sportif !== "oui", "Apprenti de 30 ans ou plus", "L'apprentissage s'arrête à 29 ans, sauf cas prévus par la loi : indiquez la dérogation.");
      non((ans < 18) !== (a.mineur === "oui") && !!a.mineur && ans < 18, "Apprenti mineur", "Le représentant légal doit être renseigné et signer, sauf émancipation.", "attention");
      const p = periodesRemuneration(a.naissance, c), taux = nombre(c.taux);
      non(taux && p.some((y) => taux < y.minimum), "Pourcentage de salaire trop bas", "Le pourcentage saisi est sous le minimum légal pour une partie du contrat. Le minimum sera appliqué.", "attention");
    }
  }
  if (e.ma1_naissance && c.debut) non(age(e.ma1_naissance, c.debut) < 18, "Maître d'apprentissage", "Il doit être majeur.");
  // code du travail, R6223-6 (deux apprentis, plus un en prolongation après échec) et R6223-22 (compétence)
  const suivis = e.ma1_nom && e.ma1_naissance ? autres.filter((o) => cle(o.employeur) === cle(e) && o.contrat.debut <= c.fin && o.contrat.fin >= c.debut).length : 0;
  non(suivis >= 2, "Trop d'apprentis pour ce maître d'apprentissage", `Il en suivrait ${suivis + 1} en même temps. La limite est de 2, plus un apprenti en prolongation après un échec à l'examen.`, "attention");
  non(e.ma1_niveau && f.diplome && Number(e.ma1_niveau) < Number(f.diplome[0]), "Maître d'apprentissage : expérience à prouver", "Son diplôme est d'un niveau inférieur à la formation. Il lui faut 2 ans d'expérience en rapport avec le métier : gardez une preuve.", "attention");
  const cp = e.cp ?? "";
  non(cp && !/^\d{5}$/.test(cp), "Employeur", "Code postal à corriger.");
  non(e.siret && cfa.siret && chiffres(e.siret) === chiffres(cfa.siret), "L'employeur est aussi le CFA", "Vérifiez que l'embauche est réelle et cochez CFA d'entreprise si c'est le cas.", "attention");
  non((nombre(f.prix) ?? 0) < (nombre(f.npec) ?? 0), "Prix inférieur au niveau de prise en charge", "L'OPCO ne paie jamais plus que le prix de la convention.", "attention");
  non(niveau6(f.diplome), "Participation de l'employeur", "Titre de niveau 6 ou plus : l'employeur paie 750 € (200 € après certaines ruptures). C'est déjà dans la convention et l'échéancier.", "attention");
  return v;
}
