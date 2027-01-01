"use server";
import { revalidatePath } from "next/cache";
import type { Etat } from "@/components/FormEtat";
import { moi, peutEcrire } from "@/lib/auth";
import { aujourdhuiParis } from "@/lib/dates";
import { champ } from "@/lib/format";
import { journaliser } from "@/lib/journal";
import { lireSessionQ } from "@/lib/qualiopi/candidats";
import { emailValide, lireBlocs } from "@/lib/qualiopi/contenu";
import { RYTHME_DEFAUT, RYTHMES, type ReglagesNavette, type Rythme } from "@/lib/qualiopi/navette";
import { complet, lireAlternants } from "@/lib/qualiopi/navetteMoteur";
import { infosSession, nomApprenant } from "@/lib/qualiopi/suivi";
import { supabaseServeur } from "@/lib/supabase/server";

async function essayer(id: string, f: (sb: Awaited<ReturnType<typeof supabaseServeur>>, par: string) => Promise<Etat>): Promise<Etat> {
  try {
    const m = await moi();
    if (!peutEcrire(m.role, "tout")) return { erreur: "Réservé à la direction et à la gestion." };
    const r = await f(await supabaseServeur(), m.id);
    revalidatePath(`/sessions/${id}/navette`);
    return r;
  } catch (e) { console.error("Fiche navette :", e); return { erreur: (e as Error).message }; }
}

/** Enregistre les maîtres d'apprentissage et le rythme. Avec « lancer », les envois commencent à la prochaine date. */
export async function reglerNavette(id: string, _: Etat, f: FormData): Promise<Etat> {
  return essayer(id, async (sb, par) => {
    const s = await lireSessionQ(sb, id);
    if (!s) return { erreur: "Session introuvable." };
    const lancer = f.get("intention") !== "brouillon", avant = s.mails.navette, r = champ(f, "rythme") ?? "", actif = !!avant?.actif || lancer;
    if (actif && !s.date_debut) return { erreur: "Ajoutez d'abord la date de début de la session." };
    // sans saisie de l'équipe : ce que disent le contrat et la fiche de la société. On ne le recopie pas, pour suivre leurs changements.
    const alternants = await lireAlternants(sb, { ...s, mails: { ...s.mails, navette: undefined } }), tuteurs = { ...avant?.tuteurs }, faux: string[] = [];
    for (const { a, tuteur } of alternants) {
      const nom = champ(f, `nom.${a.id}`)?.slice(0, 120), email = champ(f, `email.${a.id}`)?.slice(0, 200);
      if ((!nom && !email) || ((nom ?? "") === (tuteur.nom ?? "") && (email ?? "") === (tuteur.email ?? ""))) { delete tuteurs[a.id]; continue; }
      if (email && !emailValide(email)) faux.push(`${nomApprenant(a)} : adresse à vérifier.`);
      else if (email && email.toLowerCase() === a.email?.toLowerCase()) faux.push(`${nomApprenant(a)} : c'est sa propre adresse, il faut celle de son maître d'apprentissage.`);
      tuteurs[a.id] = { nom: nom ?? "", email: email ?? "" };
    }
    if (faux.length) return { erreur: faux.join("\n") };
    const i = infosSession(s), rythme = Object.hasOwn(RYTHMES, r) ? r as Rythme : RYTHME_DEFAUT, fins = lireBlocs(i.blocs, i.rncp).map((_, n) => champ(f, `fin_${n}`)?.match(/^\d{4}-\d\d-\d\d$/)?.[0] ?? ""), dates = fins.filter(Boolean);
    if (dates.some((d) => (s.date_debut && d < s.date_debut) || (s.date_fin && d > s.date_fin))) return { erreur: "Une fin de bloc tombe en dehors des dates de la session." };
    if (dates.some((d, n) => n > 0 && d <= dates[n - 1])) return { erreur: "Les fins de bloc doivent se suivre, du premier bloc au dernier." };
    if (actif && rythme === "bloc" && !dates.length) return { erreur: "Ajoutez la date de fin des blocs : c'est elle qui déclenche l'envoi." };
    const navette: ReglagesNavette = { actif, rythme, depuis: avant?.actif ? avant.depuis : aujourdhuiParis(), tuteurs };
    const { error } = await sb.from("sessions").update({ mails: { ...s.mails, fins, navette } }).eq("id", id);
    if (error) throw new Error(error.message);
    await journaliser(sb, par, "session", id, `fiche navette : ${avant?.actif || !actif ? "réglages" : "lancée"}`);
    if (!actif) return { message: "Enregistré. Rien ne part tant que vous n'avez pas lancé l'envoi." };
    const manque = (await lireAlternants(sb, { ...s, mails: { ...s.mails, navette } })).filter((x) => !complet(x)).length;
    return { message: `C'est en route.${manque ? ` ${manque} personne(s) ne recevront rien tant que les adresses manquent.` : ""}` };
  });
}
export async function arreterNavette(id: string, _e: Etat, _f: FormData): Promise<Etat> { // eslint-disable-line @typescript-eslint/no-unused-vars
  return essayer(id, async (sb, par) => {
    const s = await lireSessionQ(sb, id);
    if (!s?.mails.navette) return { erreur: "La fiche navette n'est pas lancée." };
    const { error } = await sb.from("sessions").update({ mails: { ...s.mails, navette: { ...s.mails.navette, actif: false } } }).eq("id", id);
    if (error) throw new Error(error.message);
    await journaliser(sb, par, "session", id, "fiche navette : arrêtée");
    return { message: "Arrêté. Les fiches déjà envoyées restent ouvertes." };
  });
}
