import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AGENTS_QUOTIDIENS } from "@/data/agents";
import { aujourdhuiParis } from "@/lib/dates";
import { lienSignature } from "@/lib/signature";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { iaDisponible, rediger } from "./claude";
import * as regles from "./regles";

/** Au plus 60 nouveautés par agent et par passage, pour que la liste reste lisible. */
const MAX_NOUVELLES = 60;
/** Au plus 10 mails écrits par Claude par passage ; les autres utilisent le modèle. */
const MAX_REDACTIONS = 10;

type Lecture = PromiseLike<{ data: unknown; error: { message: string } | null }>;
/** Lit toutes les lignes : l'API en renvoie 1 000 au plus par appel. */
async function tout<T>(page: (de: number, a: number) => Lecture): Promise<T[]> {
  const lignes: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await page(de, de + 999);
    if (error) throw new Error(error.message);
    lignes.push(...((data ?? []) as T[]));
    if (((data ?? []) as T[]).length < 1000) return lignes;
  }
}

async function constater(sb: SupabaseClient): Promise<Record<string, regles.Constat[]>> {
  const jour = aujourdhuiParis();
  const [dossiers, signatures, affaires, factures, acces, inscrits, qualiopi, suites] = await Promise.all([
    tout<regles.Dossier>((de, a) => sb.from("dossiers")
      .select("id, reference, numero_financeur, type, statut, financeur, date_depot, date_debut, date_fin, montant_demande, montant_accorde, entreprise_id, organisme_id, responsable, updated_at, entreprises(id, nom, siret, effectif, adresse, opco, compte_opco, idcc, contacts(email, desinscrit)), formations(intitule, duree_heures), factures(date_facture, montant_ht, statut), signatures(statut), dossier_apprenants(apprenants(id, nom, prenom, email, etat_dossier, pieces_manquantes))")
      .not("statut", "in", "(annule,refuse)").order("id").range(de, a)),
    tout<regles.Signature & { jeton: string; groupe: string | null }>((de, a) => sb.from("signatures")
      .select("id, titre, signataire_nom, signataire_email, created_at, expire_le, dossier_id, jeton, groupe").eq("statut", "en_attente").order("id").range(de, a)),
    tout<regles.Affaire>((de, a) => sb.from("affaires")
      .select("id, titre, etape, prochaine_action, prochaine_date, updated_at, responsable, entreprise_id, entreprises(nom, activite, contacts(email, consentement_prospection, desinscrit))")
      .not("etape", "in", "(gagnee,perdue)").order("id").range(de, a)),
    tout<regles.Facture>((de, a) => sb.from("factures")
      .select("id, numero, date_facture, payeur, dossier_id, dossiers(responsable)").eq("statut", "emise").order("id").range(de, a)),
    tout<regles.AccesOpco>((de, a) => sb.from("acces_opco").select("opco, statut, modifie_le").order("opco").range(de, a)),
    tout<{ sessions: { intitule: string; date_debut: string | null; mails: { actif?: boolean; pieces?: boolean } }; apprenants: regles.Apprenant }>((de, a) => sb.from("session_apprenants")
      .select("session_id, sessions!inner(intitule, date_debut, date_fin, mails), apprenants!inner(id, nom, prenom, email, etat_dossier, pieces_manquantes)")
      .or(`date_fin.is.null,date_fin.gte.${jour}`, { referencedTable: "sessions" }).order("session_id").order("apprenant_id").range(de, a)),
    tout<{ groupe: string }>((de, a) => sb.from("documents_qualiopi").select("groupe").eq("statut", "en_signature").not("groupe", "is", null).order("id").range(de, a)),
    tout<{ dossier_id: string }>((de, a) => sb.from("suites").select("dossier_id").eq("actif", true).is("terminee_le", null).order("dossier_id").range(de, a)),
  ]);
  // ces signatures sont déjà rappelées toutes seules : les proposer ferait écrire deux fois
  const groupes = new Set(qualiopi.map((d) => d.groupe)), suivis = new Set(suites.map((s) => s.dossier_id));
  const aRappeler = signatures.filter((s) => !(s.groupe && (groupes.has(s.groupe) || (s.dossier_id && suivis.has(s.dossier_id)))));
  return {
    financement: regles.financement(dossiers, jour),
    opco: regles.comptesOpco(dossiers, acces, jour),
    administratif: regles.administratif(dossiers, aRappeler.map((s) => ({ ...s, lien: lienSignature(s.jeton) })), jour,
      inscrits.map((i) => ({ session: i.sessions.intitule, date_debut: i.sessions.date_debut, automatique: !!i.sessions.mails.actif && !!i.sessions.mails.pieces, apprenant: i.apprenants }))),
    commercial: regles.commercial(affaires, jour),
    facturation: regles.facturation(dossiers, factures, jour),
    qualite: regles.qualite(dossiers, jour),
  };
}

/**
 * Fait passer les agents quotidiens actifs. Ils n'envoient et ne modifient rien : ils ajoutent des propositions
 * à valider et retirent celles qui n'ont plus lieu d'être.
 */
export async function fairePasserAgents(sb: SupabaseClient) {
  const { data: reglages, error } = await sb.from("agents_ia").select("code, actif");
  if (error) throw new Error(error.message);
  const eteints = new Set((reglages ?? []).filter((a) => !a.actif).map((a) => a.code));
  const constats = await constater(sb);
  let redactions = (await iaDisponible()) ? MAX_REDACTIONS : 0;
  let nouvelles = 0;
  const erreurs: string[] = [];

  for (const code of AGENTS_QUOTIDIENS) {
    if (eteints.has(code)) continue;
    let ajoutees = 0;
    let erreur: string | null = null;
    try {
      const liste = constats[code];
      const cles = new Set(liste.map((c) => c.cle));
      const existantes = await tout<{ id: string; cle: string; statut: string }>((de, a) =>
        sb.from("propositions_ia").select("id, cle, statut").eq("agent", code).order("id").range(de, a));
      const connues = new Set(existantes.map((p) => p.cle));

      const perimees = existantes.filter((p) => p.statut === "a_valider" && !cles.has(p.cle)).map((p) => p.id);
      for (let i = 0; i < perimees.length; i += 100) {
        const { error: e } = await sb.from("propositions_ia").update({ statut: "perimee", traite_le: new Date().toISOString() })
          .in("id", perimees.slice(i, i + 100)).eq("statut", "a_valider");
        if (e) throw new Error(e.message);
      }

      const aCreer = liste.filter((c) => !connues.has(c.cle)).sort((x, y) => x.priorite - y.priorite).slice(0, MAX_NOUVELLES);
      const lignes = [];
      for (const { consigne, ...c } of aCreer) {
        let contenu: regles.Mail | regles.Tache = c.contenu;
        let redige_par = "regles";
        if (consigne && c.type === "mail" && redactions > 0) {
          redactions--;
          try {
            contenu = { destinataire: c.contenu.destinataire, ...(await rediger(code, consigne)) };
            redige_par = "claude";
          } catch (e) {
            // le modèle prend le relais, et on n'insiste pas pendant ce passage
            erreur = `Rédaction : ${(e as Error).message}`.slice(0, 500);
            redactions = 0;
          }
        }
        lignes.push({ ...c, agent: code, contenu, redige_par, consigne: consigne ?? null, dossier_id: c.dossier_id ?? null, entreprise_id: c.entreprise_id ?? null });
      }
      if (lignes.length) {
        const { data, error: e } = await sb.from("propositions_ia").upsert(lignes, { onConflict: "cle", ignoreDuplicates: true }).select("id");
        if (e) throw new Error(e.message);
        ajoutees = data?.length ?? 0;
      }
    } catch (e) {
      erreur = String((e as Error).message).slice(0, 500);
    }
    if (erreur) erreurs.push(`${code} : ${erreur}`);
    nouvelles += ajoutees;
    await supabaseAdmin().from("executions_ia").insert({ agent: code, propositions: ajoutees, erreur });
  }
  return { nouvelles, erreurs };
}
