import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { boiteReliee, lireBoite } from "./boite";
import { cleNumero, financeurDe, lireMail, type Lecture, type Nature } from "./lecture";

type Dossier = { id: string; statut: string; numero_financeur: string | null };
type Facture = { id: string; numero: string; statut: string; dossier_id: string | null };

const APRES: Partial<Record<Nature, string[]>> = { accord: ["accorde", "realise", "facture", "paye"], refus: ["refuse"], annule: ["annule"] };
/** Le Cockpit sait déjà ce que dit ce mail : rien à demander. */
export const dejaNote = (nature: Nature, d?: Dossier, f?: Facture) => (nature === "paiement" ? f?.statut === "payee" : !!d && !!APRES[nature]?.includes(d.statut));

/** Retrouve le dossier et la facture par leur numéro exact. Un numéro porté par deux dossiers ne désigne personne. */
export function rapprocher(l: Lecture, dossiers: Dossier[], factures: Facture[]) {
  const facture = l.numero_facture ? factures.find((f) => cleNumero(f.numero) === cleNumero(l.numero_facture)) : undefined;
  const memes = l.numero_dossier ? dossiers.filter((d) => cleNumero(d.numero_financeur) === cleNumero(l.numero_dossier)) : [];
  const dossier = memes.length === 1 ? memes[0] : dossiers.find((d) => d.id === facture?.dossier_id);
  return { dossier, facture };
}

async function toutes<T>(lire: (de: number, a: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>) {
  const l: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await lire(de, de + 999);
    if (error) throw new Error(error.message);
    l.push(...(data as T[]));
    if ((data as T[]).length < 1000) return l;
  }
}

/** Lit les nouveaux mails des financeurs et les range à valider. Aucun dossier n'est modifié ici. */
export async function passageFinanceurs(sb: SupabaseClient, minutes = 14): Promise<{ lus: number; erreur?: string; ignore?: string }> {
  const serveur = boiteReliee();
  if (!serveur) return { lus: 0, ignore: "La boîte mail n'est pas reliée." };
  const { data: libre, error } = await sb.rpc("reserver_lecture_mails", { minutes });
  if (error) throw new Error(error.message);
  if (!libre) return { lus: 0, ignore: "Une lecture vient d'avoir lieu." };
  const debut = new Date();
  try {
    const { data: etat, error: e1 } = await sb.from("lecture_mails").select("lu_jusqu_au").eq("id", 1).single();
    if (e1) throw new Error(e1.message);
    // trois jours de recouvrement : un mail relevé en retard par Gmail n'est pas perdu
    const { mails, reste } = await lireBoite(serveur, new Date(new Date(etat.lu_jusqu_au).getTime() - 3 * 864e5), async (ids) => {
      const vus = new Set<string>();
      for (let i = 0; i < ids.length; i += 200) {
        const { data, error: e } = await sb.from("messages_financeurs").select("mail_id").in("mail_id", ids.slice(i, i + 200));
        if (e) throw new Error(e.message);
        data.forEach((x) => vus.add(x.mail_id));
      }
      return vus;
    });
    if (mails.length) {
      const [dossiers, factures] = await Promise.all([
        toutes<Dossier>((de, a) => sb.from("dossiers").select("id, statut, numero_financeur").order("id").range(de, a)),
        toutes<Facture>((de, a) => sb.from("factures").select("id, numero, statut, dossier_id").order("id").range(de, a)),
      ]);
      for (const m of mails) {
        const lignes = lireMail(m).map((l, rang) => {
          const { dossier, facture } = rapprocher(l, dossiers, factures);
          return { ...l, mail_id: m.id, rang, financeur: financeurDe(m.de)!.nom, expediteur: m.de, recu_le: m.recu_le, sujet: m.sujet.slice(0, 300), suspect: m.suspect, dossier_id: dossier?.id ?? null, facture_id: facture?.id ?? null, statut: !m.suspect && dejaNote(l.nature, dossier, facture) ? "deja" : "a_valider" };
        });
        const { error: e2 } = await sb.from("messages_financeurs").upsert(lignes, { onConflict: "mail_id,rang", ignoreDuplicates: true });
        if (e2) throw new Error(e2.message);
      }
    }
    // on ne garde pas les extraits plus de deux ans après leur traitement
    await sb.from("messages_financeurs").delete().neq("statut", "a_valider").lt("recu_le", new Date(debut.getTime() - 730 * 864e5).toISOString());
    const { error: e3 } = await sb.from("lecture_mails").update({ reussie_le: new Date().toISOString(), erreur: null, lu_jusqu_au: reste ? mails.at(-1)!.recu_le : debut.toISOString() }).eq("id", 1);
    if (e3) throw new Error(e3.message);
    return { lus: mails.length };
  } catch (e) {
    const x = e as Error & { authenticationFailed?: boolean };
    const erreur = x.authenticationFailed ? "Gmail a refusé la connexion : le mot de passe d'application est à refaire." : x.message.slice(0, 300);
    await sb.from("lecture_mails").update({ erreur }).eq("id", 1);
    console.error("Mails des financeurs :", erreur);
    return { lus: 0, erreur };
  }
}
