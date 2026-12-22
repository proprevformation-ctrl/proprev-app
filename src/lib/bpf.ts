import { NSF } from "@/data/nsf";

/**
 * Bilan pédagogique et financier (Cerfa 10443, notice 50199).
 * Calcul pur, sans accès à la base : les factures donnent le cadre C, les dossiers donnent les cadres F et G.
 * Les heures sont arrondies dossier par dossier, pour que F-1, F-3 et F-4 aient toujours le même total.
 */

export const LIGNES_C: Record<string, string> = {
  "1": "Entreprises, pour former leurs salariés",
  "2a": "OPCO et fonds : contrats d'apprentissage",
  "2b": "OPCO et fonds : contrats de professionnalisation",
  "2c": "OPCO et fonds : reconversion ou promotion par alternance",
  "2d": "OPCO et fonds : projets de transition professionnelle",
  "2e": "OPCO et fonds : compte personnel de formation (CPF)",
  "2f": "OPCO et fonds : personnes en recherche d'emploi (POE, CSP…)",
  "2g": "OPCO et fonds : travailleurs non salariés (AGEFICE, FAF…)",
  "2h": "OPCO et fonds : plan de développement des compétences, autres",
  "3": "Pouvoirs publics, pour former leurs propres agents",
  "4": "Instances européennes",
  "5": "État",
  "6": "Conseils régionaux",
  "7": "France Travail",
  "8": "Autres ressources publiques",
  "9": "Particuliers qui paient eux-mêmes",
  "10": "Autres organismes de formation (sous-traitance reçue)",
  "11": "Autres produits de la formation",
};

/** Ordre du formulaire (un objet JavaScript range d'abord les clés numériques). */
export const ORDRE_C = ["1", "2a", "2b", "2c", "2d", "2e", "2f", "2g", "2h", "3", "4", "5", "6", "7", "8", "9", "10", "11"];

export const PUBLICS_F1: Record<string, string> = {
  a: "Salariés d'employeurs privés (hors apprentis)",
  b: "Apprentis",
  c: "Personnes en recherche d'emploi",
  d: "Particuliers à leurs frais",
  e: "Autres (dirigeants non salariés, agents publics, bénévoles…)",
};

export const OBJECTIFS_F3: Record<string, string> = {
  a6: "Diplôme ou titre RNCP, niveau 6 à 8",
  a5: "Diplôme ou titre RNCP, niveau 5",
  a4: "Diplôme ou titre RNCP, niveau 4",
  a3: "Diplôme ou titre RNCP, niveau 3",
  a2: "Diplôme ou titre RNCP, niveau 2",
  b: "Certification ou habilitation du Répertoire spécifique (RS)",
  c: "CQP ni au RNCP ni au RS",
  d: "Autre formation professionnelle",
  e: "Bilan de compétences",
  f: "Accompagnement à la VAE",
};

export const SOUS_TRAITANCES: Record<string, string> = {
  non: "Formée par vous",
  confiee: "Confiée à un autre organisme",
  recue: "Reçue d'un autre organisme",
};

export type Exercice = {
  id: string; organisme_id: string; annee: number; debut: string; fin: string;
  ca_total: number | null; charges_total: number | null; salaires_formateurs: number | null; achats_formation: number | null;
  formateurs_internes: number | null; heures_internes: number | null; formateurs_externes: number | null; heures_externes: number | null;
};
export type Saisie = {
  nb_stagiaires: number | null; nb_distance: number | null; heures_stagiaires: number | null; type_stagiaire: string | null;
  objectif: string | null; specialite: string | null; sous_traitance: string;
};
export type Dossier = {
  id: string; reference: string | null; type: string; statut: string; date_debut: string | null; date_fin: string | null;
  organisme_id: string | null; entreprise: string | null; intitule: string | null; duree_heures: number | null; certification: string | null;
  distanciel: boolean; nb_apprenants: number; emargement?: { heures: number; complet: boolean } | null; saisie: Saisie | null;
};
export type Facture = {
  id: string; numero: string; date_facture: string; payeur: string | null; montant_ht: number; canal: string; statut: string;
  saisie: { ligne: string | null; montant_autre: number | null; annee_autre: number | null } | null;
  dossier: { id: string; reference: string | null; type: string; organisme_id: string | null; entreprise: string | null; date_debut: string | null; date_fin: string | null; recue: boolean } | null;
};

export type LigneDossier = Saisie & { id: string; nom: string; detail: string; confirme: boolean; complet: boolean; surDeuxExercices: boolean; heures_signees: number | null };
export type LigneFacture = { id: string; numero: string; date: string; payeur: string; total: number; montant: number; ligne: string | null; confirme: boolean; dansExercice: boolean; surDeuxExercices: boolean; montant_autre: number | null; annee_autre: number | null };
export type Compte = { stagiaires: number; heures: number };
export type Alerte = { niveau: "bloquant" | "attention"; texte: string; lien?: string };
export type Bilan = {
  c: Record<string, number>; ligne2: number; totalC: number; partCA: number | null;
  d: { total: number; salaires: number; achats: number };
  e: { internes: number; heuresInternes: number; externes: number; heuresExternes: number };
  f1: Record<string, Compte>; f3: Record<string, Compte>; f4: { code: string; nom: string; stagiaires: number; heures: number }[];
  totalF: Compte; distance: number; f2: Compte; g: Compte;
  dossiers: LigneDossier[]; factures: LigneFacture[]; orphelines: { id: string; numero: string; date: string; payeur: string; montant: number }[]; alertes: Alerte[];
};

/** Statuts qui prouvent que la formation a bien lieu ou a eu lieu. */
const REALISES = ["accorde", "realise", "facture", "paye"];

/** Le BPF porte sur le dernier exercice clos et se dépose avant le 30 avril (article R. 6352-23 du Code du travail). */
export function anneeDepot(fin: string) {
  const a = Number(fin.slice(0, 4));
  return fin.slice(5) < "04-30" ? a : a + 1;
}

/** Ligne du cadre C déduite du payeur et du dossier ; null si le Cockpit ne peut pas trancher. */
export function proposerLigne(f: Pick<Facture, "canal" | "dossier">): string | null {
  const d = f.dossier;
  if (d?.recue) return "10";
  if (f.canal === "france_travail") return "7";
  if (f.canal === "cdc") return "2e";
  if (!d || f.canal === "chorus_pro") return null;
  if (f.canal === "entreprise") return d.type === "agefice" || d.type === "faf" ? null : d.entreprise ? "1" : "9";
  const parType: Record<string, string> = { alternance: "2a", contrat_pro: "2b", cpf: "2e", poei: "2f", afpr: "2f", agefice: "2g", faf: "2g", pdc: "2h" };
  if (d.type === "autofinancement") return d.entreprise ? "1" : "9";
  if (d.reference?.startsWith("RECONVERSION-")) return "2c";
  if (d.reference?.startsWith("TRANSITION-PRO-")) return "2d";
  return parType[d.type] ?? null;
}

/** Valeurs proposées pour un dossier pas encore relu : effectif inscrit, heures prévues, public et objectif habituels. */
export function proposerDossier(d: Dossier, ex: Pick<Exercice, "debut" | "fin">): Saisie {
  const entier = !!d.date_debut && !!d.date_fin && d.date_debut >= ex.debut && d.date_fin <= ex.fin;
  const nb = d.nb_apprenants || null;
  const publics: Record<string, string> = { alternance: "b", contrat_pro: "a", pdc: "a", poei: "c", afpr: "c", agefice: "e", faf: "e" };
  const cert = (d.certification ?? "").trim().toUpperCase();
  return {
    nb_stagiaires: nb,
    nb_distance: d.distanciel ? nb : 0,
    // heures signées si toutes les séances sont clôturées ; sinon heures prévues
    heures_stagiaires: d.emargement?.complet && d.emargement.heures > 0 ? d.emargement.heures : entier && nb && d.duree_heures ? nb * d.duree_heures : null,
    type_stagiaire: publics[d.type] ?? (d.type === "autofinancement" ? (d.entreprise ? "a" : "d") : null),
    // un titre RNCP demande son niveau : on laisse la personne choisir
    objectif: /^RS\b/.test(cert) ? "b" : cert.startsWith("RNCP") || d.type === "alternance" || d.type === "contrat_pro" ? null : cert === "" || cert === "AUCUNE" ? "d" : null,
    specialite: null,
    sous_traitance: "non",
  };
}

const zero = (): Compte => ({ stagiaires: 0, heures: 0 });
const ajouter = (c: Compte, n: number, h: number) => { c.stagiaires += n; c.heures += h; };
const n0 = (x: number | null | undefined) => Math.round(Number(x ?? 0));

export function calculerBpf(ex: Exercice, dossiers: Dossier[], factures: Facture[]): Bilan {
  const alertes: Alerte[] = [];
  const dansEx = (j: string) => j >= ex.debut && j <= ex.fin;
  const deborde = (deb: string | null, fin: string | null) => !!deb && !!fin && (deb < ex.debut || fin > ex.fin);

  // ---------- Cadre C ----------
  const c: Record<string, number> = Object.fromEntries(Object.keys(LIGNES_C).map((k) => [k, 0]));
  const lf: LigneFacture[] = [];
  const orphelines: Bilan["orphelines"] = [];
  let sansOrganisme = 0;
  for (const f of factures) {
    if (f.statut === "brouillon" || f.statut === "annulee") continue;
    const ici = dansEx(f.date_facture);
    const report = f.saisie?.annee_autre === ex.annee && !ici;
    if (!ici && !report) continue;
    if (!f.dossier?.organisme_id) {
      sansOrganisme++;
      if (!f.dossier) orphelines.push({ id: f.id, numero: f.numero, date: f.date_facture, payeur: f.payeur ?? "", montant: Number(f.montant_ht) });
      alertes.push({ niveau: "bloquant", texte: `Facture ${f.numero} : ${f.dossier ? "le dossier n'indique pas l'organisme" : "aucun dossier relié (étape 1)"}. Elle n'est pas comptée.`, lien: f.dossier ? `/dossiers/${f.dossier.id}` : undefined });
      continue;
    }
    if (f.dossier.organisme_id !== ex.organisme_id) continue;
    const autre = Number(f.saisie?.montant_autre ?? 0);
    const montant = ici ? Number(f.montant_ht) - autre : autre;
    const ligne = f.saisie?.ligne ?? proposerLigne(f);
    if (ligne) c[ligne] += montant;
    lf.push({
      id: f.id, numero: f.numero, date: f.date_facture, payeur: f.payeur ?? f.dossier.entreprise ?? "", total: Number(f.montant_ht), montant, ligne,
      confirme: !!f.saisie?.ligne, dansExercice: ici, surDeuxExercices: ici && deborde(f.dossier.date_debut, f.dossier.date_fin),
      montant_autre: f.saisie?.montant_autre ?? null, annee_autre: f.saisie?.annee_autre ?? null,
    });
  }
  for (const k of Object.keys(c)) c[k] = Math.round(c[k]);
  const ligne2 = Object.entries(c).filter(([k]) => /^2[a-h]$/.test(k)).reduce((s, [, v]) => s + v, 0);
  const totalC = Object.values(c).reduce((s, v) => s + v, 0);
  const ca = Number(ex.ca_total ?? 0);
  const partCA = ca > 0 ? (totalC > 0 ? Math.max(1, Math.round((totalC / ca) * 100)) : 0) : null;

  // ---------- Cadres F et G ----------
  const f1 = Object.fromEntries(Object.keys(PUBLICS_F1).map((k) => [k, zero()]));
  const f3 = Object.fromEntries(Object.keys(OBJECTIFS_F3).map((k) => [k, zero()]));
  const parSpe: Record<string, Compte> = {};
  const totalF = zero(), f2 = zero(), g = zero();
  let distance = 0;
  const ld: LigneDossier[] = [];
  for (const d of dossiers) {
    if (d.statut === "annule" || d.statut === "refuse") continue;
    const nom = d.reference ?? d.entreprise ?? "Dossier sans référence";
    if (!d.date_debut || !d.date_fin) {
      if (d.organisme_id === ex.organisme_id && ["realise", "facture", "paye"].includes(d.statut)) alertes.push({ niveau: "attention", texte: `${nom} : dates de formation manquantes, le dossier n'est pas compté.`, lien: `/dossiers/${d.id}` });
      continue;
    }
    if (d.date_debut > ex.fin || d.date_fin < ex.debut) continue;
    if (d.organisme_id && d.organisme_id !== ex.organisme_id) continue;
    if (!REALISES.includes(d.statut)) {
      alertes.push({ niveau: "attention", texte: `${nom} : les dates tombent dans l'exercice, mais le dossier n'est pas marqué accordé ou réalisé. Il n'est pas compté.`, lien: `/dossiers/${d.id}` });
      continue;
    }
    if (!d.organisme_id) {
      alertes.push({ niveau: "bloquant", texte: `${nom} : l'organisme qui porte la formation n'est pas indiqué. Le dossier n'est pas compté.`, lien: `/dossiers/${d.id}` });
      continue;
    }
    const p = proposerDossier(d, ex);
    const s = d.saisie;
    const v: Saisie = {
      nb_stagiaires: s?.nb_stagiaires ?? p.nb_stagiaires, nb_distance: s?.nb_distance ?? p.nb_distance, heures_stagiaires: s?.heures_stagiaires ?? p.heures_stagiaires,
      type_stagiaire: s?.type_stagiaire ?? p.type_stagiaire, objectif: s?.objectif ?? p.objectif, specialite: s?.specialite ?? p.specialite, sous_traitance: s?.sous_traitance ?? "non",
    };
    // pour une formation reçue en sous-traitance, seul le cadre G compte : ni public, ni objectif, ni spécialité
    const complet = v.nb_stagiaires != null && v.heures_stagiaires != null && (v.sous_traitance === "recue" || !!(v.type_stagiaire && v.objectif && v.specialite));
    ld.push({ ...v, id: d.id, nom, detail: [d.entreprise, d.intitule].filter(Boolean).join(" · "), confirme: !!s, complet, surDeuxExercices: deborde(d.date_debut, d.date_fin), heures_signees: d.emargement?.heures ?? null });
    if (!complet) continue;
    const nb = n0(v.nb_stagiaires), h = n0(v.heures_stagiaires);
    if (v.sous_traitance === "recue") { ajouter(g, nb, h); continue; }
    ajouter(f1[v.type_stagiaire!], nb, h);
    ajouter(f3[v.objectif!], nb, h);
    ajouter((parSpe[v.specialite!] ??= zero()), nb, h);
    ajouter(totalF, nb, h);
    distance += n0(v.nb_distance);
    if (v.sous_traitance === "confiee") ajouter(f2, nb, h);
  }
  const tri = Object.entries(parSpe).sort((x, y) => y[1].heures - x[1].heures || y[1].stagiaires - x[1].stagiaires || x[0].localeCompare(y[0]));
  const f4 = tri.slice(0, 5).map(([code, v]) => ({ code, nom: NSF[code] ?? "", ...v }));
  if (tri.length > 5) {
    const reste = zero();
    tri.slice(5).forEach(([, v]) => ajouter(reste, v.stagiaires, v.heures));
    f4.push({ code: "", nom: "Autres spécialités", ...reste });
  }

  // ---------- Contrôles ----------
  const pluriel = (n: number, un: string, des: string) => `${n} ${n > 1 ? des : un}`;
  const sansLigne = lf.filter((f) => !f.ligne).length, fARelire = lf.filter((f) => f.ligne && !f.confirme).length;
  const incomplets = ld.filter((d) => !d.complet).length, dARelire = ld.filter((d) => d.complet && !d.confirme).length;
  if (sansLigne) alertes.push({ niveau: "bloquant", texte: `${pluriel(sansLigne, "facture à classer", "factures à classer")} (étape 1).` });
  if (fARelire) alertes.push({ niveau: "bloquant", texte: `${pluriel(fARelire, "facture classée par le Cockpit, à relire", "factures classées par le Cockpit, à relire")} puis à enregistrer (étape 1).` });
  if (incomplets) alertes.push({ niveau: "bloquant", texte: `${pluriel(incomplets, "dossier à compléter", "dossiers à compléter")}. Ils ne sont pas encore comptés (étape 2).` });
  if (dARelire) alertes.push({ niveau: "bloquant", texte: `${pluriel(dARelire, "dossier prérempli à relire", "dossiers préremplis à relire")} puis à enregistrer (étape 2).` });
  if (ex.charges_total == null || ex.ca_total == null) alertes.push({ niveau: "bloquant", texte: "Chiffre d'affaires et charges à demander au comptable (étape 3)." });
  if (ex.heures_internes == null && ex.heures_externes == null) alertes.push({ niveau: "bloquant", texte: "Heures des formateurs à saisir (étape 3)." });

  const salaires = n0(ex.salaires_formateurs), achats = n0(ex.achats_formation), charges = n0(ex.charges_total);
  const hInt = n0(ex.heures_internes), hExt = n0(ex.heures_externes);
  if (salaires + achats > charges && ex.charges_total != null) alertes.push({ niveau: "bloquant", texte: "Salaires et achats de formation dépassent le total des charges." });
  if (ca > 0 && totalC > Math.round(ca)) alertes.push({ niveau: "bloquant", texte: "Les produits de formation dépassent le chiffre d'affaires global." });
  if (hExt > 0 && !achats) alertes.push({ niveau: "attention", texte: "Des formateurs externes sont déclarés, mais aucun achat de formation ni honoraires." });
  if (achats > 0 && !hExt) alertes.push({ niveau: "attention", texte: "Des achats de formation sont déclarés, mais aucune heure de formateur externe." });
  if (totalF.heures > 0 && totalF.heures < hInt + hExt && !g.heures) alertes.push({ niveau: "attention", texte: "Les formateurs ont plus d'heures que les stagiaires réunis. Vérifiez : 1 heure devant 12 stagiaires compte 1 heure pour le formateur et 12 pour les stagiaires." });
  if (c["10"] > 0 !== g.stagiaires > 0) alertes.push({ niveau: "attention", texte: "La ligne 10 (sous-traitance reçue) et le cadre G doivent aller ensemble : l'un est rempli, l'autre non." });
  if (f2.stagiaires > 0 && !achats) alertes.push({ niveau: "attention", texte: "Des formations sont confiées à un autre organisme, mais aucun achat de formation n'est déclaré." });
  const aCheval = lf.filter((f) => f.surDeuxExercices && f.annee_autre == null).length;
  if (aCheval) alertes.push({ niveau: "attention", texte: `${pluriel(aCheval, "facture concerne", "factures concernent")} une formation sur deux exercices. Demandez au comptable quelle part revient à l'autre année.` });
  if (!lf.length && !ld.length && !sansOrganisme) alertes.push({ niveau: "attention", texte: "Aucune facture ni formation trouvée pour cet exercice. Même sans activité, le BPF est obligatoire (mention « néant »)." });
  alertes.sort((x, y) => Number(x.niveau === "attention") - Number(y.niveau === "attention"));

  return {
    c, ligne2, totalC, partCA, d: { total: charges, salaires, achats },
    e: { internes: n0(ex.formateurs_internes), heuresInternes: hInt, externes: n0(ex.formateurs_externes), heuresExternes: hExt },
    f1, f3, f4, totalF, distance, f2, g, dossiers: ld, factures: lf, orphelines, alertes,
  };
}

/** Le bilan dans l'ordre du formulaire : sert à l'écran et à l'export Excel. */
export function lignesCerfa(b: Bilan): { cadre: string; colonnes: string[]; lignes: { ligne: string; libelle: string; valeurs: number[]; total?: boolean }[] }[] {
  const cpt = (o: Record<string, Compte>, libelles: Record<string, string>) => Object.entries(libelles).map(([k, l]) => ({ ligne: k, libelle: l, valeurs: [o[k].stagiaires, o[k].heures] }));
  const total = (libelle: string) => ({ ligne: "", libelle, valeurs: [b.totalF.stagiaires, b.totalF.heures], total: true });
  const rncp = Object.keys(OBJECTIFS_F3).filter((k) => k.startsWith("a"));
  const f3 = cpt(b.f3, OBJECTIFS_F3);
  const col = ["Stagiaires", "Heures"];
  return [
    { cadre: "C. Produits de la formation, hors taxes", colonnes: ["Euros"], lignes: [
      ...ORDRE_C.flatMap((k) => [
        { ligne: k.replace(/^2(?=[a-h])/, ""), libelle: LIGNES_C[k], valeurs: [b.c[k]] },
        ...(k === "2h" ? [{ ligne: "2", libelle: "Total OPCO et fonds (a à h)", valeurs: [b.ligne2], total: true }] : []),
      ]),
      { ligne: "", libelle: "Total des produits (1 à 11)", valeurs: [b.totalC], total: true },
      ...(b.partCA == null ? [] : [{ ligne: "%", libelle: "Part du chiffre d'affaires global, en %", valeurs: [b.partCA] }]),
    ] },
    { cadre: "D. Charges de la formation, hors taxes", colonnes: ["Euros"], lignes: [
      { ligne: "", libelle: "Total des charges liées à la formation", valeurs: [b.d.total], total: true },
      { ligne: "", libelle: "dont salaires des formateurs", valeurs: [b.d.salaires] },
      { ligne: "", libelle: "dont achats de formation et honoraires", valeurs: [b.d.achats] },
    ] },
    { cadre: "E. Formateurs", colonnes: ["Personnes", "Heures"], lignes: [
      { ligne: "", libelle: "Formateurs de votre organisme", valeurs: [b.e.internes, b.e.heuresInternes] },
      { ligne: "", libelle: "Formateurs extérieurs", valeurs: [b.e.externes, b.e.heuresExternes] },
    ] },
    { cadre: "F-1. Type de stagiaires", colonnes: col, lignes: [...cpt(b.f1, PUBLICS_F1), total("Total (1)"), { ligne: "", libelle: "dont formés en tout ou partie à distance", valeurs: [b.distance] }] },
    { cadre: "F-2. Dont activité confiée à un autre organisme", colonnes: col, lignes: [{ ligne: "", libelle: "Total (2)", valeurs: [b.f2.stagiaires, b.f2.heures], total: true }] },
    { cadre: "F-3. Objectif des formations", colonnes: col, lignes: [
      { ligne: "a", libelle: "Diplômes et titres RNCP, total", valeurs: [rncp.reduce((s, k) => s + b.f3[k].stagiaires, 0), rncp.reduce((s, k) => s + b.f3[k].heures, 0)], total: true },
      ...f3.map((l) => (l.ligne.startsWith("a") ? { ...l, ligne: "", libelle: l.libelle.replace("Diplôme ou titre RNCP,", "dont") } : l)),
      total("Total (3)"),
    ] },
    { cadre: "F-4. Spécialités de formation", colonnes: col, lignes: [...b.f4.map((s) => ({ ligne: s.code, libelle: s.nom, valeurs: [s.stagiaires, s.heures] })), total("Total (4)")] },
    { cadre: "G. Stagiaires confiés par un autre organisme", colonnes: col, lignes: [{ ligne: "", libelle: "Total (5)", valeurs: [b.g.stagiaires, b.g.heures], total: true }] },
  ];
}
