import "server-only";
import { garantirAcces, lienEspace, type SeanceDetail } from "./acces";
import { aConfirmer, cleEmargement, emargementsSeance, etatSeance, horaire, maintenantParis, personnesSeance } from "./emargement";
import { dateFr } from "./format";
import { envoyerMail } from "./mail";
import { supabaseAdmin } from "./supabase/admin";

/**
 * Envoie à chaque personne qui n'a pas signé un lien direct pour signer cette demi-journée.
 * Le formateur reçoit aussi de quoi confirmer les présents ; une relance lui revient tant qu'il reste des noms à confirmer.
 * Sans relance, une personne ne reçoit qu'une demande par séance.
 */
export async function demanderSignatures(s: SeanceDetail, relance: boolean) {
  const admin = supabaseAdmin();
  const [{ toutes }, signes] = await Promise.all([personnesSeance(admin, s), emargementsSeance(admin, s.id)]);
  const faits = new Set(signes.map(cleEmargement));
  const reste = toutes.filter((p) => !faits.has(p.cle) || (relance && p.role === "formateur" && signes.some(aConfirmer)));
  const r = { envoyes: 0, erreurs: 0, sansEmail: [] as string[] };
  const traiter = async (p: (typeof reste)[number]) => {
    const { data: fiche } = await admin.from(p.role === "apprenant" ? "apprenants" : "formateurs").select("email").eq("id", p.id).single();
    if (!fiche?.email) { r.sansEmail.push(p.nom); return; }
    const acces = await garantirAcces(admin, p.role, p.id);
    // la ligne réserve l'envoi : deux passages simultanés n'écrivent pas deux fois à la même personne
    const { error } = await admin.from("demandes_signature").insert({ seance_id: s.id, acces_id: acces.id });
    if (error && !relance) return;
    let erreur: string | null = null;
    const espace = lienEspace(acces.jeton), demi = `${s.sessions.intitule}\n${dateFr(s.date)}, ${horaire(s)}`;
    const signer = faits.has(p.cle) ? "" : `Merci de signer votre présence pour cette demi-journée :\n${demi}\n\nOuvrez votre lien personnel et signez avec le doigt ou la souris :\n${espace}/signer/${s.id}\n\nCe lien de signature fonctionne jusqu'à ce soir minuit. Il vous est propre : ne le transférez pas.`;
    const confirmer = p.role === "formateur" ? `${faits.has(p.cle) ? "Confirmez" : "Confirmez ensuite"} les élèves présents dans la salle, nom par nom :\n${espace}/seance/${s.id}\n\nUn élève qui a signé mais que vous ne confirmez pas n'est pas compté présent.${faits.has(p.cle) ? `\n\n${demi}` : ""}` : "";
    try {
      await envoyerMail({
        a: fiche.email,
        sujet: `${faits.has(p.cle) ? "Confirmez les présents" : "Signez votre présence"} : ${s.sessions.intitule}, ${dateFr(s.date)} ${horaire(s)}`,
        texte: `Bonjour ${p.nom},\n\n${[signer, confirmer].filter(Boolean).join("\n\n")}\n\nBien cordialement,\nL\'équipe Proprev Formation`,
      });
      r.envoyes++;
    } catch (e) { erreur = (e as Error).message.slice(0, 300); r.erreurs++; }
    await admin.from("demandes_signature").update({ envoye_le: new Date().toISOString(), erreur }).eq("seance_id", s.id).eq("acces_id", acces.id);
  };
  // quatre envois à la fois, pour rester sous les limites de la boîte mail
  for (let i = 0; i < reste.length; i += 4) await Promise.all(reste.slice(i, i + 4).map(traiter));
  return r;
}

/** Appelé toutes les 5 minutes : demi-journées commencées aujourd'hui, pour les sessions qui ont choisi la demande par mail. */
export async function demanderSignaturesDuMoment() {
  const { jour, minutes } = maintenantParis();
  const { data, error } = await supabaseAdmin().from("seances").select("*, sessions!inner(id, intitule, lieu, distanciel, formateur_id, demande_mail)")
    .eq("date", jour).is("cloturee_le", null).eq("sessions.demande_mail", true);
  if (error) throw new Error(error.message);
  const total = { envoyes: 0, erreurs: 0 };
  for (const s of (data ?? []) as SeanceDetail[]) {
    const enMinutes = (h: string) => { const [a, b] = h.split(":").map(Number); return a * 60 + b; };
    if (etatSeance(s) !== "ouverte" || minutes < enMinutes(s.debut) || minutes > enMinutes(s.fin)) continue;
    const r = await demanderSignatures(s, false);
    total.envoyes += r.envoyes; total.erreurs += r.erreurs;
  }
  return total;
}
