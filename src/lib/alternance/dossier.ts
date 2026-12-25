import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { BLOCS, CFA_DEFAUT, CHAMPS_CFA, type Bloc, type Contrat, type Donnees, type Partie } from "@/data/alternance";
import { chercherSiret } from "../annuaire";
import { envoyerMail } from "../mail";
import { dateFr } from "../format";

export type Organisme = { id: string; nom: string; siret: string | null; nda: string | null; uai: string | null; adresse: string | null; cfa: Donnees };
export type Echeance = { id: string; type: "opco" | "employeur" | "frais"; libelle: string; montant: number; exigible_le: string; periode_debut: string | null; periode_fin: string | null; facture_id: string | null; factures: { id: string; numero: string; date_facture: string; statut: string } | null };
export type Questionnaire = { id: string; partie: "employeur" | "apprenti"; jeton: string; email: string; envoye_le: string; relances: number; derniere_relance: string | null; erreur: string | null; recu_le: string | null; expire_le: string };
export type Ligne = Contrat & {
  id: string; dossier_id: string; rupture_le: string | null; updated_at: string;
  dossiers: { id: string; reference: string | null; statut: string; financeur: string | null; numero_financeur: string | null; date_depot: string | null; montant_accorde: number | null; entreprise_id: string | null; formation_id: string | null; organismes: Organisme | null; signatures: { titre: string; statut: string; groupe: string | null }[] };
  questionnaires_alternance: Questionnaire[]; echeances_alternance: Echeance[];
};
export const COLONNES = "*, dossiers!inner(id, reference, statut, financeur, numero_financeur, date_depot, montant_accorde, entreprise_id, formation_id, organismes(id, nom, siret, nda, uai, adresse, cfa), signatures(titre, statut, groupe)), questionnaires_alternance(*), echeances_alternance(*, factures(id, numero, date_facture, statut))";

/** Identité du CFA : ce qui est saisi, complété par la fiche de l'organisme. */
export function lireCfa(o: Organisme | null): { cfa: Donnees; manques: string[] } {
  const cfa: Donnees = { ...CFA_DEFAUT, ...(o ? { denomination: o.nom, siret: o.siret ?? "", nda: o.nda ?? "", uai: o.uai ?? "", ...decouperAdresse(o.adresse) } : {}), ...o?.cfa };
  return { cfa, manques: CHAMPS_CFA.flatMap((b) => b.champs).filter((c) => (typeof c.requis === "function" ? c.requis(cfa) : c.requis) && !cfa[c.k]).map((c) => c.l) };
}

/** Lieu de formation habituel du CFA, à reprendre dans un nouveau contrat. */
export const lieuHabituel = (cfa: Donnees) => vider(Object.fromEntries(Object.entries(cfa).filter(([k]) => k.startsWith("lieu_"))));

/** « 12 rue X 75001 Paris » en champs séparés. */
export function decouperAdresse(t?: string | null): Donnees {
  const m = /^\s*(\d+\s?(?:bis|ter|quater|[a-d])?(?=[\s,]))?[\s,]*(.*?)[\s,]+(\d{5})[\s,]+(.+?)\s*$/i.exec(t ?? "");
  return m ? { numero: m[1]?.trim() ?? "", voie: m[2], cp: m[3], commune: m[4] } : {};
}

/** Ce qu'on sait déjà de l'employeur : fiche du Cockpit, puis annuaire officiel des entreprises. */
export async function preremplirEmployeur(e: { nom: string; siret: string | null; effectif: number | null; idcc: string | null; adresse: string | null; dirigeant: string | null }): Promise<Donnees> {
  const siret = e.siret?.replace(/\D/g, "") ?? "";
  const officiel = siret.length === 14 ? await chercherSiret(siret).catch(() => null) : null;
  const idcc = (e.idcc ?? officiel?.idcc ?? "").match(/\d+/g) ?? [];
  return vider({
    secteur: "prive", specifique: "0", denomination: e.nom, siret, effectif: e.effectif == null ? "" : String(e.effectif), idcc: idcc.length === 1 ? idcc[0] : "",
    naf: officiel?.activite?.replace(/\W/g, "") ?? "", signataire_nom: e.dirigeant ?? officiel?.dirigeant ?? "", ...decouperAdresse(officiel?.adresse ?? e.adresse),
  });
}
export const vider = (d: Donnees) => Object.fromEntries(Object.entries(d).filter(([, v]) => v));

/** Lit une partie envoyée par formulaire : seulement les champs connus, en texte. */
export function lirePartie(partie: Partie, f: FormData): Donnees {
  return lireChamps(BLOCS[partie], f);
}
export function lireChamps(blocs: Bloc[], f: FormData): Donnees {
  const d: Donnees = {};
  for (const { k, type } of blocs.flatMap((b) => b.champs)) {
    const v = f.get(k);
    if (typeof v === "string" && v.trim()) d[k] = v.trim().slice(0, type === "long" ? 8000 : 500);
  }
  return d;
}

/** Ce que l'employeur atteste contrat par contrat : jamais recopié d'un contrat à l'autre. */
export const sansAttestation = (d: Donnees) => Object.fromEntries(Object.entries(d).filter(([k]) => !k.startsWith("attestation_")));
/** Contrat encore modifiable : pas déposé, aucun document signé ou en signature. */
export const modifiable = (c: { dossiers: Pick<Ligne["dossiers"], "statut" | "signatures"> }) => c.dossiers.statut === "a_preparer" && !circuits(c.dossiers.signatures, "cerfa") && !circuits(c.dossiers.signatures, "convention");

export const nomApprenti = (a: Donnees) => [a.prenom, a.nom].filter(Boolean).join(" ") || "Apprenti à préciser";

// ---------- Signatures ----------
export const TITRES = { cerfa: "Contrat d'apprentissage", convention: "Convention de formation", certificats: "Certificats de réalisation", attestations: "Attestations de formation", contrat: "Contrat de formation professionnelle" } as const;
/** Demandes de signature encore valables pour un document (aucune annulée). */
export function circuits<S extends { titre: string; statut: string; groupe: string | null }>(signatures: S[], doc: keyof typeof TITRES) {
  const g = new Map<string, S[]>();
  for (const s of signatures) if (s.groupe && s.titre.startsWith(TITRES[doc])) g.set(s.groupe, [...(g.get(s.groupe) ?? []), s]);
  return [...g.values()].find((l) => l.every((s) => s.statut !== "annule")) ?? null;
}
/** Convention avec une société, ou contrat avec un particulier : le document qui engage le client. */
export const circuitAccord = <S extends { titre: string; statut: string; groupe: string | null }>(l: S[]) => circuits(l, "convention") ?? circuits(l, "contrat");
export const signe = (l: { statut: string }[] | null) => !!l && l.every((s) => s.statut === "signe");

/** Où en est le contrat, et ce qu'il faut faire maintenant. */
export function etape(c: Ligne, jour: string, limite: string | null, pret: boolean): { n: number; nom: string; action: string; urgent: boolean } {
  const d = c.dossiers, q = c.questionnaires_alternance.filter((x) => !x.recu_le);
  if (d.statut === "annule" || d.statut === "refuse") return { n: 9, nom: d.statut === "refuse" ? "Refusé" : "Annulé", action: d.statut === "refuse" ? "Voir le motif avec l'OPCO" : "Rien à faire", urgent: d.statut === "refuse" };
  if (d.statut === "a_preparer") {
    const urgent = !!limite && jour >= limite;
    const avant = limite ? `Dépôt au plus tard le ${dateFr(limite)}` : "Dates à préciser";
    if (!pret) return { n: 1, nom: "Informations", action: q.length ? `En attente : ${q.map((x) => x.partie === "employeur" ? "employeur" : "apprenti").join(" et ")}` : `Compléter les informations. ${avant}`, urgent };
    if (!(signe(circuits(d.signatures, "cerfa")) && signe(circuits(d.signatures, "convention")))) return { n: 2, nom: "Signatures", action: `Faire signer. ${avant}`, urgent };
    return { n: 3, nom: "Dépôt", action: avant, urgent };
  }
  if (["depose", "en_analyse"].includes(d.statut)) return { n: 4, nom: "Chez l'OPCO", action: "Noter l'accord et le numéro de dossier", urgent: false };
  const reste = c.echeances_alternance.filter((e) => !e.facture_id).sort((a, b) => a.exigible_le.localeCompare(b.exigible_le));
  if (!c.echeances_alternance.length) return { n: 5, nom: "Facturation", action: "Créer l'échéancier", urgent: false };
  if (reste.length) return { n: 5, nom: "Facturation", action: reste[0].exigible_le <= jour ? `À facturer : ${reste[0].libelle}` : `Prochaine facture le ${dateFr(reste[0].exigible_le)}`, urgent: reste[0].exigible_le <= jour };
  return c.echeances_alternance.every((e) => e.factures?.statut === "payee") ? { n: 6, nom: "Terminé", action: "Tout est payé", urgent: false } : { n: 5, nom: "Facturation", action: "Paiements attendus", urgent: false };
}

// ---------- Questionnaires ----------
export const lienQuestionnaire = (jeton: string) => `${(process.env.APP_URL ?? "").replace(/\/$/, "")}/questionnaire/${jeton}`;
export const RELANCES_MAX = 5;

export async function mailQuestionnaire(q: { partie: string; jeton: string; email: string }, o: { apprenti: string; entreprise: string; relance: boolean }) {
  const employeur = q.partie === "employeur";
  await envoyerMail({
    a: q.email,
    sujet: `${o.relance ? "Rappel : v" : "V"}os informations pour le contrat d'apprentissage${employeur ? ` de ${o.apprenti}` : ""}`,
    texte: `Bonjour,\n\n${o.relance ? "Il nous manque encore vos informations pour préparer" : "Nous préparons"} le contrat d'apprentissage ${employeur ? `de ${o.apprenti} dans votre entreprise` : `qui vous lie à ${o.entreprise}`}.\n\nRemplissez votre partie en ligne (${employeur ? "SIRET, convention collective, maître d'apprentissage" : "carte Vitale et dernier diplôme à portée de main"}) :\n${lienQuestionnaire(q.jeton)}\n\nVous pouvez enregistrer et revenir plus tard avec le même lien. Il vous est propre : ne le transférez pas.\n\nBien cordialement,\nL'équipe Proprev Formation`,
  });
}

/** Rappel toutes les 48 heures, cinq fois au plus, en journée et hors week-end. Appelé avec les mails programmés. */
export async function relancerQuestionnaires(sb: SupabaseClient, maintenant = new Date()) {
  const heure = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", hourCycle: "h23" }).format(maintenant));
  const jour = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Paris", weekday: "short" }).format(maintenant);
  if (heure < 9 || heure >= 18 || jour === "Sat" || jour === "Sun") return { relances: 0 };
  const seuil = new Date(maintenant.getTime() - 48 * 36e5).toISOString();
  const { data, error } = await sb.from("questionnaires_alternance")
    .select("id, partie, jeton, email, relances, contrats_alternance!inner(apprenti, employeur, dossiers!inner(statut))")
    .is("recu_le", null).lt("relances", RELANCES_MAX).lt("envoye_le", seuil).gt("expire_le", maintenant.toISOString())
    .or(`derniere_relance.is.null,derniere_relance.lt.${seuil}`).eq("contrats_alternance.dossiers.statut", "a_preparer").limit(20);
  if (error) throw new Error(error.message);
  let relances = 0;
  for (const q of data ?? []) {
    const c = q.contrats_alternance as unknown as { apprenti: Donnees; employeur: Donnees };
    // on réserve la relance pour ne pas l'envoyer deux fois si deux passages se croisent
    const { data: pris } = await sb.from("questionnaires_alternance").update({ relances: q.relances + 1, derniere_relance: maintenant.toISOString() }).eq("id", q.id).eq("relances", q.relances).is("recu_le", null).select("id");
    if (!pris?.length) continue;
    let erreur: string | null = null;
    try { await mailQuestionnaire(q, { apprenti: nomApprenti(c.apprenti), entreprise: c.employeur.denomination ?? "votre employeur", relance: true }); relances++; } catch (e) { erreur = (e as Error).message.slice(0, 300); }
    await sb.from("questionnaires_alternance").update({ erreur }).eq("id", q.id);
  }
  return { relances };
}
