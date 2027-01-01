"use server";
import { revalidatePath } from "next/cache";
import type { Etat } from "@/components/FormEtat";
import { LES_POSTES, type Poste } from "@/data/delegues";
import { moi, peutEcrire } from "@/lib/auth";
import { heureParis } from "@/lib/dates";
import { bilan, depouiller, enCours, heuresFaites, obligation, type Choix, type Resultat } from "@/lib/delegues";
import { candidatsDe, choixInitial, creerUrne, creneauxDe, elevesDe, envoyerAuxEleves, formationDe, lireElection, ouvrirUrne, sessionDe, signerPv, tourDuMoment, toursComptes, type Election } from "@/lib/deleguesServeur";
import { champ, dateHeureFr } from "@/lib/format";
import { journaliser } from "@/lib/journal";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServeur } from "@/lib/supabase/server";

async function gestion() {
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) throw new Error("Réservé à la direction et à la gestion.");
  return { m, sb: await supabaseServeur() };
}
/** Lance une étape, montre l'erreur en clair et remet l'écran à jour. */
async function etape(session: string, f: () => Promise<Etat>): Promise<Etat> {
  try { return await f(); } catch (e) { return { erreur: (e as Error).message }; } finally { revalidatePath(`/sessions/${session}/delegues`); }
}
async function changer(e: Election, de: Election["statut"], v: object) {
  const { data, error } = await supabaseAdmin().from("elections_delegues").update(v).eq("id", e.id).eq("statut", de).select("id");
  if (error) throw new Error(error.message);
  if (!data.length) throw new Error("L'élection a changé entre-temps. Rechargez la page.");
}

/** Ouvre l'appel à candidatures, ou en change les dates tant que le vote n'a pas commencé. */
export async function organiser(session: string, election: string | null, _: Etat, f: FormData): Promise<Etat> {
  return etape(session, async () => {
    const { m, sb } = await gestion(), fin = champ(f, "fin"), vote = champ(f, "vote"), motif_retard = champ(f, "motif_retard");
    if (!fin || !vote) return { erreur: "Indiquez la fin des candidatures et le moment du vote." };
    const finIso = heureParis(fin.slice(0, 16)), voteIso = heureParis(vote.slice(0, 16)), tVote = new Date(voteIso).getTime();
    if (new Date(finIso).getTime() <= Date.now()) return { erreur: "La fin des candidatures doit être dans le futur." };
    if (tVote < new Date(finIso).getTime()) return { erreur: "Le vote doit avoir lieu après la fin des candidatures." };
    const [creneaux, s, eleves] = await Promise.all([creneauxDe(sb, session), sessionDe(sb, session), elevesDe(sb, session)]);
    if (!s) return { erreur: "Session introuvable." };
    if (eleves.length < 2) return { erreur: "Inscrivez d'abord les élèves dans la session." };
    if (!enCours(creneaux, tVote)) return { erreur: "Le vote doit avoir lieu pendant les heures de cours : choisissez un moment qui tombe dans une demi-journée de la session." };
    const o = obligation(creneaux, s.formations?.duree_heures ?? null, tVote);
    if (o.due && o.tot) return { erreur: "C'est trop tôt : le vote a lieu après la 20e heure de formation." };
    if (o.retard && !motif_retard) return { erreur: "Le vote aura lieu après la 40e heure : écrivez pourquoi, le procès-verbal le dira." };
    const v = { candidatures_fin: finIso, vote_prevu_le: voteIso, motif_retard: o.retard ? motif_retard : null }, admin = supabaseAdmin();
    if (election) {
      const e = await lireElection(sb, election);
      if (e.session_id !== session) return { erreur: "Élection introuvable." };
      await changer(e, "candidatures", v);
    } else {
      const { data, error } = await admin.from("elections_delegues").insert({ ...v, session_id: session, created_by: m.id }).select("id").single();
      if (error) return { erreur: error.code === "23505" ? "Une élection est déjà en cours pour cette session." : error.message };
      election = data.id as string;
    }
    await journaliser(sb, m.id, "élection délégués", election, "candidatures", v);
    return { message: "C'est enregistré. Rien n'est encore envoyé aux élèves." };
  });
}

export async function envoyer(session: string, election: string): Promise<Etat> {
  return etape(session, async () => {
    const { m, sb } = await gestion(), e = await lireElection(sb, election), s = await sessionDe(sb, e.session_id);
    const r = await envoyerAuxEleves(sb, e, formationDe(s!));
    await journaliser(sb, m.id, "élection délégués", e.id, "mails envoyés", { envoyes: r.envoyes, echecs: r.echecs.length });
    const reste = [r.sans.length ? `Sans adresse e-mail, donnez-leur le lien : ${r.sans.join(", ")}.` : "", r.echecs.length ? `Non parti, réessayez : ${r.echecs.join(", ")}.` : ""].filter(Boolean).join("\n");
    return { message: `${r.envoyes} mail(s) envoyé(s).`, erreur: reste || undefined };
  });
}

export async function ouvrirVote(session: string, election: string, _: Etat, f: FormData): Promise<Etat> {
  return etape(session, async () => {
    const { m, sb } = await gestion(), e = await lireElection(sb, election), admin = supabaseAdmin(), scrutateur = champ(f, "scrutateur"), maintenant = Date.now();
    const codes = ["direction", "scrutateur_code"].map((k) => champ(f, k) ?? ""), confirmes = ["direction2", "scrutateur_code2"].map((k) => champ(f, k) ?? "");
    if (codes.some((c) => c.length < 8)) return { erreur: "Chaque code doit avoir au moins 8 caractères." };
    if (codes.some((c, i) => c !== confirmes[i])) return { erreur: "Un code et sa répétition sont différents. Recommencez : sans ces codes, le vote serait perdu." };
    if (codes[0] === codes[1]) return { erreur: "Les deux codes doivent être différents." };
    const comptes = toursComptes(e), numero = comptes.some((t) => t.numero === 1) ? 2 : 1;
    let choix: Choix = choixInitial(e);
    if (e.statut === "candidatures") {
      if (new Date(e.candidatures_fin).getTime() > maintenant) return { erreur: `Les candidatures sont ouvertes jusqu'au ${dateHeureFr(e.candidatures_fin)}. Le vote ouvre après.` };
      if (!candidatsDe(e).length) return { erreur: "Il n'y a aucun candidat : établissez un procès-verbal de carence." };
    } else if (e.statut === "entre_tours") {
      const premier = comptes.find((t) => t.numero === 1);
      if (premier) { const { ouverts } = bilan(comptes); choix = Object.fromEntries(LES_POSTES.map((p) => [p, ouverts.includes(p) ? premier.choix[p] : []])) as Choix; }
    } else return { erreur: "Le vote est déjà ouvert ou terminé." };
    const eleves = await elevesDe(sb, e.session_id);
    if (!scrutateur || !eleves.some((a) => a.id === scrutateur)) return { erreur: "Choisissez l'élève qui surveille le vote." };
    if (LES_POSTES.some((p) => choix[p].some((c) => c.id === scrutateur))) return { erreur: "Le scrutateur ne peut pas être candidat." };
    const creneaux = await creneauxDe(sb, e.session_id);
    if (!enCours(creneaux, maintenant)) return { erreur: "Le vote s'ouvre seulement pendant les heures de cours." };
    const heures = heuresFaites(creneaux, maintenant), s = await sessionDe(sb, e.session_id), o = obligation(creneaux, s?.formations?.duree_heures ?? null, maintenant);
    if (o.due && o.tot) return { erreur: "C'est trop tôt : le vote a lieu après la 20e heure de formation." };
    if (o.retard && !e.motif_retard) return { erreur: "La 40e heure est passée : écrivez d'abord pourquoi, dans « Changer les dates »." };
    const { data: t, error } = await admin.from("tours_delegues").insert({ election_id: e.id, numero, choix, ...creerUrne(codes as [string, string]), president: m.nom, scrutateur_id: scrutateur, heures: Math.round(heures * 100) / 100 }).select("id").single();
    if (error) return { erreur: error.code === "23505" ? "Ce tour est déjà ouvert." : error.message };
    const { error: e2 } = await admin.from("votants_delegues").insert(eleves.map((a) => ({ tour_id: t.id, apprenant_id: a.id })));
    try { if (e2) throw new Error(e2.message); await changer(e, e.statut, { statut: "vote" }); } catch (x) { await admin.from("tours_delegues").delete().eq("id", t.id); throw x; }
    await journaliser(sb, m.id, "élection délégués", e.id, `tour ${numero} ouvert`, { electeurs: eleves.length, heures });
    return { message: "Le vote est ouvert." };
  });
}

export async function fermerVote(session: string, election: string): Promise<Etat> {
  return etape(session, async () => {
    const { m, sb } = await gestion(), e = await lireElection(sb, election), t = tourDuMoment(e);
    if (e.statut !== "vote" || !t || t.ferme_le) return { erreur: "Aucun vote n'est ouvert." };
    const { error } = await supabaseAdmin().from("tours_delegues").update({ ferme_le: new Date().toISOString() }).eq("id", t.id).is("ferme_le", null);
    if (error) throw new Error(error.message);
    await journaliser(sb, m.id, "élection délégués", e.id, `tour ${t.numero} fermé`);
    return { message: "Le vote est fermé. Vous pouvez compter les voix." };
  });
}

/** Fin de l'élection : le résultat est écrit une fois, puis figé par la base. */
async function conclure(e: Election, de: Election["statut"], resultat: Resultat) {
  await changer(e, de, { statut: LES_POSTES.some((p) => resultat[p].id) ? "terminee" : "carence", resultat, terminee_le: new Date().toISOString() });
}

export async function compter(session: string, election: string, _: Etat, f: FormData): Promise<Etat> {
  return etape(session, async () => {
    const { m, sb } = await gestion(), e = await lireElection(sb, election), t = tourDuMoment(e), admin = supabaseAdmin();
    if (e.statut !== "vote" || !t?.ferme_le) return { erreur: "Fermez d'abord le vote." };
    let resultats = t.resultats;
    if (!resultats) {
      const { data, error } = await admin.from("tours_delegues").select("cle_privee, urne").eq("id", t.id).single();
      if (error) throw new Error(error.message);
      const bulletins = ouvrirUrne(data.cle_privee, [champ(f, "direction") ?? "", champ(f, "scrutateur_code") ?? ""], data.urne);
      if (!bulletins) return { erreur: "Un des deux codes est faux. Vérifiez les majuscules et l'ordre des deux codes." };
      resultats = depouiller(t.numero, t.choix, bulletins);
      const { error: e1 } = await admin.from("tours_delegues").update({ resultats, depouille_le: new Date().toISOString() }).eq("id", t.id).is("depouille_le", null);
      if (e1) throw new Error(e1.message);
      await journaliser(sb, m.id, "élection délégués", e.id, `tour ${t.numero} dépouillé`);
    }
    const b = bilan([...toursComptes(e).filter((x) => x.numero !== t.numero), { numero: t.numero, choix: t.choix, resultats }]);
    if (b.ouverts.length || b.egalites.length) await changer(e, "vote", { statut: "entre_tours" });
    else await conclure(e, "vote", b.issues);
    return { message: b.ouverts.length ? "Un second tour est nécessaire." : b.egalites.length ? "Il y a une égalité à départager." : "Les voix sont comptées." };
  });
}

export async function departager(session: string, election: string, _: Etat, f: FormData): Promise<Etat> {
  return etape(session, async () => {
    const { m, sb } = await gestion(), e = await lireElection(sb, election), { issues, egalites, ouverts } = bilan(toursComptes(e));
    if (e.statut !== "entre_tours" || !egalites.length || ouverts.length) return { erreur: "Il n'y a pas d'égalité à départager." };
    for (const { poste, entre } of egalites) {
      const c = entre.find((x) => x.id === champ(f, poste));
      if (!c) return { erreur: "Choisissez la personne la plus âgée." };
      issues[poste as Poste] = { ...c, tour: 2, note: "à égalité de voix, au bénéfice de l'âge" };
    }
    await conclure(e, "entre_tours", issues);
    await journaliser(sb, m.id, "élection délégués", e.id, "égalité départagée par l'âge");
    return { message: "Le résultat est enregistré." };
  });
}

export async function constaterCarence(session: string, election: string): Promise<Etat> {
  return etape(session, async () => {
    const { m, sb } = await gestion(), e = await lireElection(sb, election);
    if (e.statut !== "candidatures" || candidatsDe(e).length || new Date(e.candidatures_fin).getTime() > Date.now()) return { erreur: "La carence se constate après la fin des candidatures, s'il n'y a aucun candidat." };
    await conclure(e, "candidatures", bilan([]).issues);
    await journaliser(sb, m.id, "élection délégués", e.id, "carence constatée");
    return { message: "La carence est constatée." };
  });
}

/** Tour perdu (code oublié, incident) : il reste au procès-verbal avec son motif, et le vote recommence. */
export async function annulerTour(session: string, election: string, _: Etat, f: FormData): Promise<Etat> {
  return etape(session, async () => {
    const { m, sb } = await gestion(), e = await lireElection(sb, election), t = tourDuMoment(e), motif = champ(f, "motif");
    if (e.statut !== "vote" || !t || t.depouille_le) return { erreur: "Ce tour ne peut plus être annulé." };
    if (!motif) return { erreur: "Écrivez pourquoi : le procès-verbal le dira." };
    const { data, error } = await supabaseAdmin().from("tours_delegues").update({ annule_le: new Date().toISOString(), annule_motif: motif }).eq("id", t.id).is("depouille_le", null).select("id");
    if (error || !data.length) return { erreur: error?.message ?? "Ce tour ne peut plus être annulé." };
    await supabaseAdmin().from("mails_delegues").delete().eq("election_id", e.id).eq("type", `vote${t.numero}`); // le mail pourra repartir
    await changer(e, "vote", { statut: t.numero === 1 ? "candidatures" : "entre_tours" });
    await journaliser(sb, m.id, "élection délégués", e.id, `tour ${t.numero} annulé`, { motif });
    return { message: "Le tour est annulé. Vous pouvez rouvrir le vote." };
  });
}

export async function annulerElection(session: string, election: string, _: Etat, f: FormData): Promise<Etat> {
  return etape(session, async () => {
    const { m, sb } = await gestion(), e = await lireElection(sb, election), motif = champ(f, "motif");
    if (!["candidatures", "entre_tours"].includes(e.statut)) return { erreur: "Annulez d'abord le tour en cours." };
    if (!motif) return { erreur: "Écrivez pourquoi l'élection est annulée." };
    await changer(e, e.statut, { statut: "annulee", motif, terminee_le: new Date().toISOString() });
    await journaliser(sb, m.id, "élection délégués", e.id, "annulée", { motif });
    return { message: "L'élection est annulée." };
  });
}

export async function faireSigner(session: string, election: string): Promise<Etat> {
  return etape(session, async () => {
    const { m, sb } = await gestion(), e = await lireElection(sb, election), r = await signerPv(sb, e, m.id);
    await journaliser(sb, m.id, "élection délégués", e.id, "procès-verbal créé", { document: r.id });
    return { message: "Le procès-verbal est parti à signer.", erreur: r.echec ?? undefined };
  });
}
