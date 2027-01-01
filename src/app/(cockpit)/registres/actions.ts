"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { Etat } from "@/components/FormEtat";
import { estRegistre, REGISTRES, ROLES_REGISTRE } from "@/data/registres";
import { moi, peutEcrire } from "@/lib/auth";
import { ajouterJours, aujourdhuiParis } from "@/lib/dates";
import { nomComplet } from "@/lib/emargement";
import { champ, dateFr } from "@/lib/format";
import { journaliser } from "@/lib/journal";
import { emailValide } from "@/lib/qualiopi/contenu";
import { champsEtape, lire, MENTION, recuLe } from "@/lib/registres/lecture";
import { envoyer, fermer, lireFiche, messagesAbsence, monterNiveau, ouvrirFiche, poserEtapes, texteReponse, accuser } from "@/lib/registres/moteur";
import { defEtape, etapesSuivantes, nomPeriode } from "@/lib/registres/regles";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServeur } from "@/lib/supabase/server";

const UUID = /^[0-9a-f-]{36}$/i;
async function gestion() {
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) throw new Error("Réservé à la direction et à la gestion.");
  return { m, sb: await supabaseServeur() };
}
async function essayer(f: () => Promise<Etat>): Promise<Etat> {
  try { return await f(); } catch (e) {
    if ((e as { digest?: string }).digest?.startsWith("NEXT_")) throw e; // redirection
    console.error("Registres :", (e as Error).message);
    return { erreur: (e as Error).message };
  }
}
const rafraichir = () => revalidatePath("/registres", "layout");
/** Le journal est lu par toute l'équipe : rien n'y est écrit sur un signalement ou une médiation. */
const noter = (sb: Awaited<ReturnType<typeof supabaseServeur>>, qui: string, f: { id: string; registre: keyof typeof REGISTRES }, action: string) => (REGISTRES[f.registre].confidentiel ? null : journaliser(sb, qui, `registre ${f.registre}`, f.id, action));
/** Fiche que la personne connectée a le droit de voir : la base décide. */
async function ouverte(id: string) {
  const g = await gestion(), f = await lireFiche(g.sb, id);
  if (!f) throw new Error("Fiche introuvable.");
  return { ...g, f };
}

export async function creerFiche(registre: string, _: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { m, sb } = await gestion();
    if (!estRegistre(registre)) return { erreur: "Registre inconnu." };
    const d = REGISTRES[registre], jour = aujourdhuiParis(), { r, e } = lire(d.champs, f, jour), recu = recuLe(champ(f, "recu_le")), email = champ(f, "email");
    if (!recu) e.push("Reçue le : date à vérifier.");
    if (email && !emailValide(email)) e.push("E-mail : adresse à vérifier.");
    const aid = champ(f, "apprenant_id"), sid = champ(f, "session_id"), niveau = Math.min(4, Math.max(1, Number(champ(f, "niveau")) || 1));
    const { data: a } = aid && UUID.test(aid) ? await sb.from("apprenants").select("id, nom, prenom, email, entreprise_id").eq("id", aid).maybeSingle() : { data: null };
    if (registre === "absence" && !a) e.push("Choisissez la personne.");
    if (registre === "reclamation" && !a && !champ(f, "nom")) e.push("Indiquez le nom de la personne qui réclame.");
    if (e.length) return { erreur: e.join("\n") };
    const absence = registre === "absence" && /Absence/.test(r.signal);
    const cle = absence && sid && UUID.test(sid) ? `${sid}:${a!.id}:${r.date}` : undefined;
    let id: string;
    try {
      ({ id } = await ouvrirFiche(sb, { registre, source: "equipe", recu: recu!, cle, session: sid && UUID.test(sid) ? sid : null, apprenant: a?.id, nom: a ? nomComplet(a) : champ(f, "nom"), email: a?.email ?? email, donnees: r, niveau, employeur: !!a?.entreprise_id, ecarte: d.confidentiel && f.get("ecarte") === "on" ? await autreRole(sb, m.id, registre) : null }));
    } catch (x) {
      if ((x as { code?: string }).code === "23505") return { erreur: "Une fiche existe déjà pour cette personne et ce jour : complétez-la." };
      if ((x as { code?: string }).code === "42501") return { erreur: "Vous n'avez pas accès à ce registre." };
      throw x;
    }
    await noter(sb, m.id, { id, registre }, "ouverture");
    rafraichir();
    redirect(`/registres/${id}`);
  });
}
/** L'autre responsable du registre, celui qui ne doit pas voir la fiche. */
async function autreRole(sb: Awaited<ReturnType<typeof supabaseServeur>>, moiId: string, registre: string) {
  const { data } = await sb.from("responsables_registre").select("role").eq("profil_id", moiId).in("role", [registre, `${registre}_suppleant`]);
  if (data?.length !== 1) throw new Error("Choisissez d'abord deux responsables différents dans les réglages.");
  return data[0].role === registre ? "suppleant" as const : "titulaire" as const;
}

export async function faireEtape(id: string, etapeId: string, _: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { m, sb, f: fiche } = await ouverte(id), e = fiche.etapes_registre.find((x) => x.id === etapeId), d = e && defEtape(fiche.registre, e.etape);
    if (!e || !d || e.fait_le || fiche.clos_le) return { erreur: "Cette étape est déjà enregistrée." };
    if (fiche.a_verifier) return { erreur: "Dites d'abord si c'est bien une absence." };
    const sansObjet = f.get("mode") === "sans_objet";
    if (sansObjet && (d.cloture || d.envoie)) return { erreur: "Cette étape est obligatoire." };
    const motif = champ(f, "sans_objet"), { r, e: erreurs } = sansObjet ? { r: { sans_objet: motif?.slice(0, 1000) ?? "" }, e: motif ? [] : ["Écrivez pourquoi : la trace est gardée."] } : lire(champsEtape(fiche.registre, e.etape), f, aujourdhuiParis());
    if (erreurs.length) return { erreur: erreurs.join("\n") };
    const reste = fiche.etapes_registre.filter((x) => !x.fait_le && x.id !== e.id);
    if (d.cloture && reste.length) return { erreur: `Il reste à faire : ${reste.map((x) => defEtape(fiche.registre, x.etape)?.l).join(", ")}.` };
    if (d.cloture && fiche.registre === "reclamation" && r.satisfait === "Non") return { erreur: "La procédure demande l'accord de la personne pour clôturer. Cherchez une autre solution avec elle et notez vos échanges en mention, ou orientez-la vers la direction." };
    let info = "";
    if (d.envoie) {
      if (!emailValide(fiche.email)) info = " Pas d'adresse e-mail : remettez la réponse par écrit vous-même.";
      else {
        const t = texteReponse(fiche, r[d.envoie]), echec = await envoyer(supabaseAdmin(), fiche.id, d.k, { nom: fiche.nom, email: fiche.email }, t.sujet, t.texte);
        if (echec) return { erreur: echec }; // rien n'est noté comme fait si la réponse n'est pas partie
        info = " La réponse est partie par mail.";
      }
    }
    const { data, error } = await sb.from("etapes_registre").update({ reponses: r, fait_le: new Date().toISOString() }).eq("id", e.id).is("fait_le", null).select("id");
    if (error) throw new Error(error.message);
    if (!data.length) return { erreur: "Cette étape vient d'être enregistrée par une autre personne." };
    if (!sansObjet) await poserEtapes(sb, fiche.id, etapesSuivantes(fiche.registre, e, r, new Date()));
    if (d.cloture) await fermer(sb, fiche.id);
    // le plan d'amélioration est commun à l'équipe : jamais depuis un registre confidentiel
    if (r.amelioration === "Oui" && r.action && !REGISTRES[fiche.registre].confidentiel) await sb.from("taches").insert({ titre: `Plan d'amélioration (${fiche.reference}) : ${r.action.slice(0, 300)}`, echeance: ajouterJours(aujourdhuiParis(), 30), responsable: m.id, created_by: m.id });
    await noter(sb, m.id, fiche, `étape ${e.etape}${sansObjet ? " sans objet" : ""}`);
    rafraichir();
    return { message: `${d.cloture ? "Fiche clôturée." : "Enregistré."}${info}` };
  });
}
export async function ajouterMention(id: string, _: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { m, sb, f: fiche } = await ouverte(id), { r, e } = lire(MENTION, f, aujourdhuiParis());
    if (e.length) return { erreur: "Écrivez votre mention." };
    const rang = Math.max(0, ...fiche.etapes_registre.filter((x) => x.etape === "mention").map((x) => x.rang)) + 1;
    const { error } = await sb.from("etapes_registre").insert({ fiche_id: id, etape: "mention", rang, reponses: r, fait_le: new Date().toISOString() });
    if (error) throw new Error(error.code === "23505" ? "Une autre mention vient d'arriver. Réessayez." : error.message);
    await noter(sb, m.id, fiche, "mention");
    rafraichir();
    return { message: "Mention ajoutée." };
  });
}
export async function envoyerMessages(id: string, quoi: "relance" | "employeur" | "accuse", _e: Etat, _f: FormData): Promise<Etat> { // eslint-disable-line @typescript-eslint/no-unused-vars
  return essayer(async () => {
    const { m, sb, f } = await ouverte(id);
    if (f.clos_le || f.a_verifier) return { erreur: "Aucun message ne peut partir de cette fiche." };
    if (quoi === "accuse" ? !["reclamation", "mediation"].includes(f.registre) : f.registre !== "absence") return { erreur: "Message inconnu." };
    const echec = quoi === "accuse" ? await accuser(supabaseAdmin(), f) : (await messagesAbsence(supabaseAdmin(), f, [quoi])).join("\n");
    if (echec) return { erreur: echec };
    await noter(sb, m.id, f, `message ${quoi}`);
    rafraichir();
    return { message: "Message envoyé." };
  });
}
/** Signature non confirmée par le formateur : une personne tranche avant tout message. */
export async function verifierAbsence(id: string, absent: boolean) {
  const { m, sb, f } = await ouverte(id);
  if (!f.a_verifier || f.clos_le) return;
  const { error } = await sb.from("fiches_registre").update({ a_verifier: false }).eq("id", id);
  if (error) throw new Error(error.message);
  if (!absent) {
    const motif = "La personne était présente : signature non confirmée par le formateur.";
    const { error: e1 } = await sb.from("etapes_registre").update({ fait_le: new Date().toISOString(), reponses: { sans_objet: motif } }).eq("fiche_id", id).neq("etape", "conclusion").is("fait_le", null);
    const { error: e2 } = await sb.from("etapes_registre").update({ fait_le: new Date().toISOString(), reponses: { resultat: "Erreur : la personne était présente", suite: motif } }).eq("fiche_id", id).eq("etape", "conclusion").is("fait_le", null);
    if (e1 || e2) throw new Error((e1 ?? e2)!.message);
    await fermer(sb, id);
  }
  await noter(sb, m.id, f, absent ? "absence confirmée" : "personne présente");
  rafraichir();
}
export async function changerNiveau(id: string, _: Etat, fd: FormData): Promise<Etat> {
  return essayer(async () => {
    const { m, sb, f } = await ouverte(id), niveau = Number(fd.get("niveau"));
    if (f.registre !== "absence" || f.clos_le || ![2, 3, 4].includes(niveau) || niveau <= f.niveau) return { erreur: "Choisissez un niveau plus élevé." };
    await monterNiveau(sb, f, niveau);
    await noter(sb, m.id, f, `niveau ${niveau}`);
    rafraichir();
    return { message: "Les étapes de ce niveau sont ajoutées, avec leurs dates limites." };
  });
}

export async function confirmerPeriode(registre: string, periode: string, _e: Etat, _f: FormData): Promise<Etat> { // eslint-disable-line @typescript-eslint/no-unused-vars
  return essayer(async () => {
    const { m, sb } = await gestion();
    const { error } = await sb.from("verifications_registre").insert({ registre, periode, profil_id: m.id, nom: m.nom, nombre: 0 }); // le nombre et le nom sont recalculés par la base
    if (error) return { erreur: error.code === "23505" ? "Vous l'avez déjà confirmé." : error.code === "42501" ? "Seul le responsable de ce registre peut confirmer." : error.message };
    rafraichir();
    return { message: `Registre vérifié : ${nomPeriode(periode)}.` };
  });
}

// ---------- Réglages ----------
export async function choisirResponsables(_: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { m, sb } = await gestion();
    if (m.role !== "direction") return { erreur: "Réservé à la direction." };
    const v = Object.fromEntries(ROLES_REGISTRE.map((r) => [r.k, champ(f, r.k)]));
    for (const r of ["signalement", "mediation"]) if (v[r] && v[r] === v[`${r}_suppleant`]) return { erreur: "Le responsable et son suppléant doivent être deux personnes différentes." };
    for (const r of ["signalement", "mediation"]) if (!v[r] && v[`${r}_suppleant`]) return { erreur: "Choisissez le responsable avant son suppléant." };
    const { data: avant, error: e0 } = await sb.from("responsables_registre").select("role, profil_id");
    if (e0) throw new Error(e0.message);
    for (const [role, profil_id] of Object.entries(v)) {
      const a = avant.find((x) => x.role === role)?.profil_id ?? null;
      if (a === profil_id) continue;
      const { error } = profil_id ? await sb.from("responsables_registre").upsert({ role, profil_id, modifie_le: new Date().toISOString() }) : await sb.from("responsables_registre").delete().eq("role", role);
      if (error) throw new Error(error.message);
    }
    rafraichir();
    return { message: "Enregistré." };
  });
}
export async function lancerAbsences(sessionId: string, actif: boolean, _: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { m, sb } = await gestion(), depuis = actif ? champ(f, "depuis") : null, jour = aujourdhuiParis();
    if (actif && (!depuis || depuis < jour)) return { erreur: "Choisissez aujourd'hui ou une date à venir : les absences passées ne déclenchent rien." };
    const { error } = await sb.from("sessions").update({ absences_depuis: depuis }).eq("id", sessionId);
    if (error) throw new Error(error.message);
    await journaliser(sb, m.id, "session", sessionId, actif ? "suivi des absences lancé" : "suivi des absences arrêté", { depuis });
    rafraichir();
    return { message: actif ? `Suivi lancé à partir du ${dateFr(depuis)}.` : "Suivi arrêté : plus aucun message automatique." };
  });
}
