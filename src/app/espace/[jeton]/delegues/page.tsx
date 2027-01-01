import Link from "next/link";
import { notFound } from "next/navigation";
import FormEtat from "@/components/FormEtat";
import VoterDelegues from "@/components/VoterDelegues";
import { LES_POSTES, POSTES, REGLES_VOTE, ROLE_DELEGUE } from "@/data/delegues";
import { lireAcces } from "@/lib/acces";
import { phraseResultat, quand } from "@/lib/delegues";
import { candidatsDe, lireElections, tourDuMoment } from "@/lib/deleguesServeur";
import { sessionsDe } from "@/lib/espace";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { sePresenter, seRetirer, voter } from "./actions";

export default async function DeleguesEspace({ params }: PageProps<"/espace/[jeton]/delegues">) {
  const { jeton } = await params, a = await lireAcces(jeton);
  if (a?.type !== "apprenant") notFound();
  const admin = supabaseAdmin(), vues = new Set<string>();
  // la dernière élection de chaque session, sauf si elle est annulée
  const elections = (await lireElections(admin, await sessionsDe(a))).filter((e) => e.statut !== "annulee" && !vues.has(e.session_id) && vues.add(e.session_id));
  const ids = elections.flatMap((e) => tourDuMoment(e)?.id ?? []);
  const [{ data: sessions }, { data: votes }, { data: cles }, { data: pvs }] = await Promise.all([
    admin.from("sessions").select("id, intitule").in("id", elections.map((e) => e.session_id)),
    admin.from("votants_delegues").select("tour_id, vote_le").eq("apprenant_id", a.id).in("tour_id", ids),
    admin.from("tours_delegues").select("id, cle_publique").in("id", ids),
    admin.from("documents_qualiopi").select("id").eq("statut", "archive").in("id", elections.flatMap((e) => e.document_id ?? [])),
  ]);
  const maintenant = new Date().getTime();
  return (
    <>
      <div><div className="surtitre"><Link href={`/espace/${jeton}`}>Mon espace</Link></div><h1>Délégués de classe</h1></div>
      {!elections.length && <p className="message alerte">Aucune élection n&apos;est prévue pour le moment.</p>}
      {elections.map((e) => {
        const t = tourDuMoment(e), ouvertes = e.statut === "candidatures" && !t && new Date(e.candidatures_fin).getTime() > maintenant, moi = candidatsDe(e).find((c) => c.apprenant_id === a.id), v = votes?.find((x) => x.tour_id === t?.id);
        const message = (id: string) => e.candidats_delegues.find((c) => c.apprenant_id === id)?.message ?? null;
        return (
          <section key={e.id} className="panneau" style={{ display: "grid", gap: 16 }}>
            <h2>{sessions?.find((s) => s.id === e.session_id)?.intitule}</h2>
            {["terminee", "carence"].includes(e.statut) ? <><p className="message ok"><b>{phraseResultat(e.resultat)}</b></p>{pvs?.some((p) => p.id === e.document_id) && <p><a className="bouton" href={`/espace/${jeton}/delegues/pv?election=${e.id}`} target="_blank" rel="noreferrer">Lire le procès-verbal</a></p>}</>
              : e.statut === "vote" && t && !t.ferme_le ? v?.vote_le ? <p className="message ok"><b>A voté !</b> Votre vote est enregistré. Votre choix reste secret.</p>
                : !v ? <p className="message alerte">Vous n&apos;êtes pas sur la liste des électeurs. Prévenez votre formateur.</p>
                : <><p>{t.numero === 1 ? "Choisissez une personne pour chaque poste." : "Second tour : la personne qui a le plus de voix est élue."} Votre vote est secret.</p>
                  <VoterDelegues key={t.id} cle={cles?.find((c) => c.id === t.id)?.cle_publique ?? ""} envoyer={voter.bind(null, jeton, e.id, t.id)} postes={LES_POSTES.filter((p) => t.choix[p].length).map((poste) => ({ poste, candidats: t.choix[poste].map((c) => ({ ...c, message: message(c.id) })) }))} /></>
              : ouvertes ? <>
                <p>Candidatures jusqu&apos;au <b>{quand(e.candidatures_fin)}</b>. Vote pendant le cours, le <b>{quand(e.vote_prevu_le)}</b>, sur cette même page.</p>
                <div><h3>À quoi sert un délégué ?</h3><ul>{ROLE_DELEGUE.map((x) => <li key={x}>{x}</li>)}</ul></div>
                {moi && <p className="message ok">Vous êtes candidat(e) : <b>{POSTES[moi.poste].toLowerCase()}</b>.</p>}
                <FormEtat action={sePresenter.bind(null, jeton, e.id)} bouton={moi ? "Changer ma candidature" : "Je me présente"} principal={!moi} version={moi?.depose_le}>
                  <label className="plein">Je veux être *<select name="poste" required defaultValue={moi?.poste ?? ""}><option value="">Choisir</option>{LES_POSTES.map((p) => <option key={p} value={p}>{POSTES[p]}</option>)}</select></label>
                  <label className="plein">Quelques mots à la classe (facultatif, visibles par tous)<textarea name="message" rows={3} maxLength={400} defaultValue={moi?.message ?? ""} /></label>
                </FormEtat>
                {moi && <FormEtat action={seRetirer.bind(null, jeton, e.id)} bouton="Retirer ma candidature" />}
              </> : <p className="message alerte">{e.statut === "candidatures" ? `Les candidatures sont closes. Le vote est prévu le ${quand(e.vote_prevu_le)}, pendant le cours.` : e.statut === "vote" ? "Le vote est fermé. Le résultat arrive bientôt." : "Un second tour va être organisé."}</p>}
            {!["terminee", "carence"].includes(e.statut) && <details><summary>Les règles du vote</summary><ul>{REGLES_VOTE.map((x) => <li key={x}>{x}</li>)}</ul></details>}
          </section>);
      })}
    </>
  );
}
