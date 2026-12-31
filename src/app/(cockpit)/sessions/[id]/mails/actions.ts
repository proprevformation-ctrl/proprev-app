"use server";
import { revalidatePath } from "next/cache";
import type { Etat } from "@/components/FormEtat";
import { moi, peutEcrire } from "@/lib/auth";
import { aujourdhuiParis } from "@/lib/dates";
import { champ, dateFr } from "@/lib/format";
import { journaliser } from "@/lib/journal";
import { SORTES, type ReglagesMails, type SorteJoint } from "@/lib/qualiopi/calendrier";
import { avancerCandidats, inscrireCandidat, lireCandidats, lireSessionQ, noterRecus } from "@/lib/qualiopi/candidats";
import { emailValide, lireBlocs } from "@/lib/qualiopi/contenu";
import { infosSession, nomApprenant } from "@/lib/qualiopi/suivi";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServeur } from "@/lib/supabase/server";

const UUID = /^[0-9a-f-]{36}$/i, DATE = /^\d{4}-\d{2}-\d{2}$/;
async function gestion() {
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) throw new Error("Réservé à la direction et à la gestion.");
  return { m, sb: await supabaseServeur() };
}
async function essayer(f: () => Promise<Etat>): Promise<Etat> {
  try { return await f(); } catch (e) { console.error("Mails aux candidats :", e); return { erreur: (e as Error).message }; }
}
const DEPART = "Ce qui est prêt part dans les minutes qui viennent, entre 8 h et 19 h.";

/** Enregistre les réglages. Avec « lancer », les envois commencent. */
export async function reglerMails(id: string, _: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { m, sb } = await gestion(), s = await lireSessionQ(sb, id);
    if (!s) return { erreur: "Session introuvable." };
    if (!s.date_debut || !s.date_fin) return { erreur: "Ajoutez d'abord les dates de la session." };
    const i = infosSession(s), date = (k: string) => { const v = champ(f, k); return v && DATE.test(v) ? v : undefined; };
    const joints = Object.fromEntries(Object.keys(SORTES).flatMap((k) => { const v = champ(f, `joint_${k}`); return v && UUID.test(v) ? [[k, v]] : []; })) as Partial<Record<SorteJoint, string>>;
    const fins = lireBlocs(i.blocs, i.rncp).map((_, n) => date(`fin_${n}`) ?? "");
    const mails: ReglagesMails = { ...(s.mails.navette ? { navette: s.mails.navette } : {}), actif: s.mails.actif || f.get("intention") !== "brouillon", candidature: f.get("candidature") === "on", pieces: f.get("pieces") === "on", joints, fins, examen_date: date("examen_date"), examen_heure: champ(f, "examen_heure") ?? undefined, examen_lieu: champ(f, "examen_lieu") ?? undefined };
    if (mails.examen_date && mails.examen_date <= s.date_debut) return { erreur: "L'examen doit être après le début de la formation." };
    const horsSession = fins.find((d) => d && (d < s.date_debut! || d > s.date_fin!));
    if (horsSession) return { erreur: `La fin d'un bloc (${dateFr(horsSession)}) est en dehors des dates de la session.` };
    if (mails.actif && !joints.reglement && !(joints.accueil && (await lireCandidats(sb, s)).every((c) => c.type !== "autre"))) return { erreur: "Choisissez le règlement intérieur : il part à tous les candidats. S'il n'est pas dans la liste, déposez-le d'abord dans les archives Qualiopi." };
    const { error } = await sb.from("sessions").update({ mails }).eq("id", id);
    if (error) throw new Error(error.message);
    await journaliser(sb, m.id, "session", id, s.mails.actif ? "mails aux candidats : réglages" : mails.actif ? "mails aux candidats : lancés" : "mails aux candidats : préparés");
    const n = mails.actif ? await avancerCandidats(supabaseAdmin(), id) : 0;
    revalidatePath(`/sessions/${id}/mails`);
    return { message: mails.actif ? `C'est en route${n ? ` : ${n} envoi(s) préparé(s)` : ""}. ${DEPART}` : "Enregistré. Rien ne part tant que vous n'avez pas lancé les mails." };
  });
}

/** Candidatures et tests déjà rendus sur papier, par mail ou rangés dans le Drive : on ne les redemande pas. */
export async function reglerRecus(id: string, _: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { m, sb } = await gestion(), s = await lireSessionQ(sb, id);
    if (!s) return { erreur: "Session introuvable." };
    const ids = (k: string) => f.getAll(k).map(String).filter((v) => UUID.test(v)), n = await noterRecus(sb, m.id, s, { candidature: ids("recu_candidature"), test: ids("recu_test") });
    if (n.notes || n.retires) await journaliser(sb, m.id, "session", id, "documents déjà reçus", n);
    revalidatePath(`/sessions/${id}/mails`);
    return { message: `Enregistré. ${n.notes} document(s) noté(s) comme déjà reçus${n.retires ? `, ${n.retires} décoché(s)` : ""}. Ce qui est coché ne sera pas redemandé.` };
  });
}

/** Arrête la suite. Ce qui est déjà programmé est retiré, ce qui est parti reste. */
export async function arreterMails(id: string, _e: Etat, _f: FormData): Promise<Etat> { // eslint-disable-line @typescript-eslint/no-unused-vars
  return essayer(async () => {
    const { m, sb } = await gestion(), s = await lireSessionQ(sb, id);
    if (!s) return { erreur: "Session introuvable." };
    const { error } = await sb.from("sessions").update({ mails: { ...s.mails, actif: false } }).eq("id", id);
    if (error) throw new Error(error.message);
    const { data, error: e2 } = await sb.from("documents_qualiopi").delete().eq("session_id", id).eq("statut", "programme").is("donnees->>suite", null).select("id");
    if (e2) throw new Error(e2.message);
    await journaliser(sb, m.id, "session", id, "mails aux candidats : arrêtés", { retires: data.length });
    revalidatePath(`/sessions/${id}/mails`);
    return { message: `Arrêté. ${data.length} envoi(s) à venir retiré(s). Relancez quand vous voulez : ils seront recréés.` };
  });
}

/** Contrat signé hors du Cockpit, ou financement sans dossier : l'équipe dit que la personne est acceptée. */
export async function envoyerInscription(id: string, apprenant: string | null, _e: Etat, _f: FormData): Promise<Etat> { // eslint-disable-line @typescript-eslint/no-unused-vars
  return essayer(async () => {
    const { m, sb } = await gestion(), s = await lireSessionQ(sb, id);
    if (!s?.mails.actif) return { erreur: "Lancez d'abord les mails de cette session." };
    if (!s.date_debut || s.date_debut <= aujourdhuiParis()) return { erreur: "La formation a commencé : ces documents se donnent avant." };
    if (!s.formations?.programme) return { erreur: "Le programme manque : déposez-le dans Formations et programmes. Il doit partir avec le contrat." };
    const l = (await lireCandidats(sb, s)).filter((f) => f.a.id === apprenant && !f.inscription && !f.dossier);
    if (!l.length) return { erreur: "Cette personne a déjà reçu ses documents d'inscription." };
    const f = l[0];
    if (!emailValide(f.a.email)) return { erreur: "Ajoutez d'abord son adresse e-mail." };
    await inscrireCandidat(sb, m.id, s, f);
    await journaliser(sb, m.id, "session", id, "documents d'inscription envoyés", { apprenant: f.a.id });
    await avancerCandidats(supabaseAdmin(), id);
    revalidatePath(`/sessions/${id}/mails`);
    return { message: `${nomApprenant(f.a)} : programme et documents d'inscription prêts. ${DEPART}` };
  });
}
