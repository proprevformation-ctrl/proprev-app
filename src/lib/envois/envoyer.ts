import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Mail } from "../agents/regles";
import { aujourdhuiParis } from "../dates";
import { journaliser } from "../journal";
import { envoyerMail } from "../mail";
import { lireCandidats, lireSessionQ } from "../qualiopi/candidats";
import { emailValide } from "../qualiopi/contenu";
import { creerUn, signataireDe } from "../qualiopi/parcours";
import { dusDe, type Lot } from "./preparer";
import { repartir } from "./dus";

type Retour = { message?: string; erreur?: string };
const DEJA = "Ce mail a déjà été traité. Rechargez la page.";

/** Réserve la proposition : un double clic ou deux personnes ne l'envoient pas deux fois. */
async function reserver(sb: SupabaseClient, id: string, qui: string, valeurs: Record<string, unknown>) {
  const { data, error } = await sb.from("propositions_ia").update({ statut: "validee", ...valeurs, traite_par: qui, traite_le: new Date().toISOString() }).eq("id", id).eq("statut", "a_valider").select("id");
  if (error) throw new Error(error.message);
  return !!data.length;
}

/** Envoie tout de suite un mail préparé, tel que la personne l'a laissé. La trace reste dans « Mails programmés ». */
export async function envoyerProposition(sb: SupabaseClient, qui: string, id: string, mail: Mail): Promise<Retour> {
  if (!mail.destinataire || !mail.sujet || !mail.corps) return { erreur: "Destinataire, objet et message sont obligatoires." };
  const faux = mail.destinataire.split(/[;,]/).map((x) => x.trim()).filter(Boolean).find((x) => !emailValide(x));
  if (faux) return { erreur: `Adresse e-mail à vérifier : ${faux}` };
  if (/\[à compléter\]/i.test(mail.sujet + mail.corps)) return { erreur: "Remplacez d'abord les passages [à compléter]." };
  const { data: p } = await sb.from("propositions_ia").select("agent, contenu, dossier_id, entreprise_id").eq("id", id).eq("type", "mail").maybeSingle();
  if (!p) return { erreur: DEJA };
  const avant = p.contenu as Mail, modifiee = (["destinataire", "sujet", "corps"] as const).some((k) => avant[k] !== mail[k]);
  if (!(await reserver(sb, id, qui, { contenu: mail, modifiee }))) return { erreur: DEJA };
  const { data: m, error } = await sb.from("mails_programmes").insert({ ...mail, envoyer_le: new Date().toISOString(), statut: "envoi", dossier_id: p.dossier_id, entreprise_id: p.entreprise_id, created_by: qui }).select("id").single();
  if (error) {
    await sb.from("propositions_ia").update({ statut: "a_valider", contenu: avant, modifiee: null, traite_par: null, traite_le: null }).eq("id", id);
    return { erreur: error.message };
  }
  await journaliser(sb, qui, "proposition_ia", id, "validation", { agent: p.agent, type: "mail", modifiee });
  try { await envoyerMail({ a: mail.destinataire, sujet: mail.sujet, texte: mail.corps }); } catch (e) {
    const erreur = (e as Error).message.slice(0, 500);
    await sb.from("mails_programmes").update({ statut: "erreur", erreur }).eq("id", m.id);
    return { erreur: `Le mail n'est pas parti (${erreur}). Il est gardé dans « Pas partis », où vous pouvez réessayer.` };
  }
  await sb.from("mails_programmes").update({ statut: "envoye", envoye_le: new Date().toISOString() }).eq("id", m.id);
  return { message: `Envoyé à ${mail.destinataire}.` };
}

/** Prépare le document pour chaque personne cochée. Il part par le circuit Qualiopi, qui garde la preuve d'envoi et fait les rappels. */
export async function envoyerLot(sb: SupabaseClient, qui: string, id: string, choisis: string[]): Promise<Retour> {
  if (!choisis.length) return { erreur: "Cochez au moins une personne." };
  const { data: p } = await sb.from("propositions_ia").select("contenu").eq("id", id).eq("type", "envoi").eq("statut", "a_valider").maybeSingle();
  if (!p) return { erreur: DEJA };
  const lot = p.contenu as Lot, s = await lireSessionQ(sb, lot.session), du = s && dusDe(s).find((d) => d.modele === lot.modele && d.bloc === lot.bloc);
  if (!du) return { erreur: "Cet envoi n'est plus à faire : la session ou sa date a changé." };
  // relu maintenant : quelqu'un a pu l'envoyer autrement depuis ce matin
  const pour = repartir(du, await lireCandidats(sb, s)).pour.filter((f) => choisis.includes(f.a.id));
  if (!pour.length) return { erreur: "Ces personnes l'ont déjà reçu, ou ne sont plus concernées." };
  if (!(await reserver(sb, id, qui, { contenu: { ...lot, apprenants: pour.map((f) => f.a.id) }, modifiee: pour.length !== lot.apprenants.length }))) return { erreur: DEJA };
  const signataire = await signataireDe(sb, s);
  let n = 0;
  try {
    for (const f of pour) { await creerUn(sb, qui, du.modele, { session: s, cible: { apprenant: f.a }, bloc: du.bloc, envoyerLe: aujourdhuiParis(), signataire }); n++; }
  } catch (e) {
    // ce qui reste est proposé de nouveau ; ce qui est créé ne repart pas
    await sb.from("propositions_ia").update({ statut: "a_valider", traite_par: null, traite_le: null }).eq("id", id);
    return { erreur: `${n} sur ${pour.length} préparés, puis une panne : ${(e as Error).message}. Cliquez encore pour finir.` };
  }
  await journaliser(sb, qui, "proposition_ia", id, "validation", { agent: "envois", type: "envoi", modele: du.modele, personnes: n });
  return { message: `C'est validé pour ${n} personne${n > 1 ? "s" : ""}. Les mails partent dans les minutes qui viennent, entre 8 h et 19 h.` };
}
