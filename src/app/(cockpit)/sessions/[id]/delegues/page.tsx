import Link from "next/link";
import { notFound } from "next/navigation";
import CopierLien from "@/components/CopierLien";
import FormEtat from "@/components/FormEtat";
import { LES_POSTES, MAILS, POSTES, REGLES_VOTE, SEUIL_HEURES } from "@/data/delegues";
import { garantirAcces } from "@/lib/acces";
import { enCours, h, obligation, phraseResultat, quand, type Creneau } from "@/lib/delegues";
import { bilan, candidatsDe, creneauxDe, ecrireMail, elevesDe, formationDe, lienVote, lireElections, mailDuMoment, sessionDe, tourDuMoment, toursComptes, type Election } from "@/lib/deleguesServeur";
import { nomComplet } from "@/lib/emargement";
import { dateHeureFr } from "@/lib/format";
import { emailValide } from "@/lib/qualiopi/contenu";
import { garde } from "../../../qualiopi/garde";
import { annulerElection, annulerTour, compter, constaterCarence, departager, envoyer, faireSigner, fermerVote, organiser, ouvrirVote } from "./actions";

const ETATS: Record<Election["statut"], [string, string]> = { candidatures: ["candidatures", "info"], vote: ["vote en cours", "warn"], entre_tours: ["entre deux tours", "warn"], terminee: ["terminée", "ok"], carence: ["carence", "warn"], annulee: ["annulée", ""] };
const instant = (n: number | null) => n ? dateHeureFr(new Date(n).toISOString()) : "—";
/** Valeur d'un champ date et heure, à l'heure de Paris. */
const local = (iso?: string) => iso ? new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" }).format(new Date(iso)).replace(" ", "T") : undefined;

function Dates({ id, e, creneaux, duree, maintenant }: { id: string; e: Election | null; creneaux: Creneau[]; duree: number | null; maintenant: number }) {
  const o = obligation(creneaux, duree, maintenant), jours = [...new Set(creneaux.map((c) => c.date))].filter((d) => new Date(d + "T23:00:00Z").getTime() > maintenant).slice(0, 4);
  return (
    <FormEtat action={organiser.bind(null, id, e?.id ?? null)} bouton={e ? "Enregistrer les dates" : "Préparer l'élection"} principal={!e} garder>
      <label>Fin des candidatures *<input name="fin" type="datetime-local" required defaultValue={local(e?.candidatures_fin)} /></label>
      <label>Vote, pendant un cours *<input name="vote" type="datetime-local" required defaultValue={local(e?.vote_prevu_le)} /></label>
      {jours.length > 0 && <p className="plein discret">Prochains jours de cours : {jours.map((d) => d.split("-").reverse().join("/")).join(", ")}.</p>}
      {(o.due || e?.motif_retard) && <label className="plein">Si le vote a lieu après la 40e heure : pourquoi ? (écrit au procès-verbal)<textarea name="motif_retard" rows={2} maxLength={500} defaultValue={e?.motif_retard ?? ""} /></label>}
    </FormEtat>
  );
}
const Codes = ({ deuxFois }: { deuxFois?: boolean }) => <>
  <label>Code de la direction *<input name="direction" type="password" minLength={8} required autoComplete="off" /></label>
  {deuxFois && <label>Répétez ce code *<input name="direction2" type="password" minLength={8} required autoComplete="off" /></label>}
  <label>Code du scrutateur, tapé par l&apos;élève *<input name="scrutateur_code" type="password" minLength={8} required autoComplete="off" /></label>
  {deuxFois && <label>Répétez ce code *<input name="scrutateur_code2" type="password" minLength={8} required autoComplete="off" /></label>}
</>;

export default async function Delegues({ params }: PageProps<"/sessions/[id]/delegues">) {
  const { id } = await params, sb = await garde(), s = /^[0-9a-f-]{36}$/i.test(id) ? await sessionDe(sb, id) : null;
  if (!s) notFound();
  const [elections, creneaux, eleves] = await Promise.all([lireElections(sb, [id]), creneauxDe(sb, id), elevesDe(sb, id)]);
  const maintenant = new Date().getTime(), duree = s.formations?.duree_heures ?? null, o = obligation(creneaux, duree, maintenant), formation = formationDe(s);
  const e = elections.find((x) => x.statut !== "annulee") ?? null, passees = elections.filter((x) => x !== e), t = e && tourDuMoment(e), finie = !!e && ["terminee", "carence"].includes(e.statut);
  const candidats = e ? candidatsDe(e) : [], closes = !!e && new Date(e.candidatures_fin).getTime() <= maintenant, suite = e?.statut === "entre_tours" ? bilan(toursComptes(e)) : null;
  const type = e && mailDuMoment(e, maintenant), recus = new Set(e?.mails_delegues.filter((m) => m.type === type).map((m) => m.apprenant_id)), aEcrire = eleves.filter((a) => !recus.has(a.id)), sans = eleves.filter((a) => !emailValide(a.email));
  const [{ data: votants }, liens, { data: pv }] = await Promise.all([
    t ? sb.from("votants_delegues").select("apprenant_id, vote_le").eq("tour_id", t.id) : Promise.resolve({ data: [] as { apprenant_id: string; vote_le: string | null }[] }),
    e && !finie ? Promise.all(eleves.map(async (a) => ({ a, url: lienVote((await garantirAcces(sb, "apprenant", a.id)).jeton) }))) : Promise.resolve([]),
    e?.document_id ? sb.from("documents_qualiopi").select("id, statut").eq("id", e.document_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const ontVote = (votants ?? []).filter((v) => v.vote_le).length, apercu = type && e ? ecrireMail(type, e, formation, "[prénom et nom]", "[lien personnel de l'élève]") : null;
  const peutOuvrir = !!e && ((e.statut === "candidatures" && closes && candidats.length > 0) || (e.statut === "entre_tours" && !suite?.egalites.length)), secondTour = !!suite?.ouverts.length;
  const pasCandidats = eleves.filter((a) => !candidats.some((c) => c.apprenant_id === a.id));
  return (
    <>
      <div className="entete"><div><div className="surtitre"><Link href={`/sessions/${id}`}>{s.intitule}</Link></div><h1>Délégués de classe</h1><p>Candidatures, vote secret et procès-verbal, sans papier.</p></div></div>

      {!finie && (!creneaux.length ? <p className="message alerte">Cette session n&apos;a pas encore de demi-journées : créez-les d&apos;abord, le vote a lieu pendant un cours.</p>
        : !o.due ? <p className="message ok">Cette formation dure {h(o.total)} : l&apos;élection n&apos;est obligatoire qu&apos;au-delà de {SEUIL_HEURES} heures. Vous pouvez quand même l&apos;organiser.</p>
        : <p className={`message ${o.retard ? "erreur" : "alerte"}`}><b>{o.retard ? "La date limite est passée." : "Élection obligatoire."}</b> Formation de {h(o.total)}. Le vote devait avoir lieu entre le {instant(o.des)} (20e heure) et le {instant(o.avant)} (40e heure). {h(o.faites)} sont déjà passées au planning.{o.retard && " Organisez le vote au prochain cours : le procès-verbal dira la vraie date et pourquoi elle est tardive."}</p>)}

      {!e && <section className="panneau"><h2>Préparer l&apos;élection</h2>
        <ul className="discret" style={{ margin: "8px 0 14px", paddingLeft: 20 }}>{REGLES_VOTE.map((r) => <li key={r}>{r}</li>)}</ul>
        {creneaux.length > 0 && <Dates id={id} e={null} creneaux={creneaux} duree={duree} maintenant={maintenant} />}</section>}

      {e && <section className="panneau" style={{ display: "grid", gap: 14 }}>
        <div className="barre" style={{ justifyContent: "space-between" }}><h2>L&apos;élection</h2><span className={`pastille ${ETATS[e.statut][1]}`}>{e.statut === "candidatures" && closes ? "candidatures closes" : ETATS[e.statut][0]}</span></div>
        {!finie && <p>Candidatures jusqu&apos;au <b>{quand(e.candidatures_fin)}</b>. Vote prévu le <b>{quand(e.vote_prevu_le)}</b>.</p>}
        {finie && <p className={`message ${e.statut === "carence" ? "alerte" : "ok"}`}><b>{phraseResultat(e.resultat)}</b></p>}
        <div><h3>Candidats ({candidats.length})</h3>
          {candidats.length ? <table><tbody>{candidats.map((c) => <tr key={c.apprenant_id}><td><b>{nomComplet(c.apprenants)}</b>{c.message && <><br /><span className="discret">{c.message}</span></>}</td><td>{POSTES[c.poste]}</td></tr>)}</tbody></table> : <p className="vide">Personne pour le moment. Les élèves se présentent depuis leur lien personnel.</p>}
          {!finie && candidats.length > 0 && LES_POSTES.filter((p) => !candidats.some((c) => c.poste === p)).map((p) => <p key={p} className="discret">Aucun candidat au poste de {POSTES[p].toLowerCase()}.</p>)}</div>
        {e.statut === "candidatures" && !t && <details><summary>Changer les dates</summary><div style={{ marginTop: 10 }}><Dates id={id} e={e} creneaux={creneaux} duree={duree} maintenant={maintenant} /></div></details>}
        {e.statut === "candidatures" && closes && !candidats.length && <><p className="message alerte">Personne ne s&apos;est présenté. Vous pouvez laisser plus de temps en changeant les dates, ou constater la carence.</p><FormEtat action={constaterCarence.bind(null, id, e.id)} bouton="Constater la carence" /></>}
      </section>}

      {e && peutOuvrir && <section className="panneau" style={{ display: "grid", gap: 12 }}>
        <h2>Ouvrir le {secondTour ? "second tour" : "vote"}</h2>
        {!enCours(creneaux, maintenant) && <p className="message alerte">Le vote s&apos;ouvre seulement pendant une demi-journée de cours.</p>}
        <p className="discret">Un élève non candidat, le scrutateur, surveille le vote. Vous choisissez chacun un code d&apos;au moins 8 caractères. Il faudra les deux pour compter les voix : personne ne peut donc regarder les votes seul. Notez-les, ils ne sont gardés nulle part.</p>
        <FormEtat action={ouvrirVote.bind(null, id, e.id)} bouton={secondTour ? "Ouvrir le second tour" : "Ouvrir le vote"} principal garder>
          <label className="plein">Scrutateur *<select name="scrutateur" required defaultValue=""><option value="">Choisir un élève présent</option>{pasCandidats.map((a) => <option key={a.id} value={a.id}>{nomComplet(a)}</option>)}</select></label>
          <Codes deuxFois />
        </FormEtat></section>}

      {e?.statut === "vote" && t && <section className="panneau" style={{ display: "grid", gap: 12 }}>
        <h2>{t.numero === 1 ? "Premier tour" : "Second tour"} : {ontVote} vote{ontVote > 1 ? "s" : ""} sur {votants?.length ?? 0} élèves</h2>
        <p className="discret">Ouvert le {dateHeureFr(t.ouvert_le)}{t.ferme_le && `, fermé le ${dateHeureFr(t.ferme_le)}`}. Vous voyez qui a voté, jamais pour qui.</p>
        {!t.ferme_le ? <>
          <p>Pas encore voté : {eleves.filter((a) => votants?.some((v) => v.apprenant_id === a.id && !v.vote_le)).map(nomComplet).join(", ") || "personne, tout le monde a voté"}.</p>
          {ontVote > 0 && ontVote < 3 && <p className="message alerte">Avec moins de trois votes, le résultat laisse deviner les choix. Attendez d&apos;autres votes si vous le pouvez.</p>}
          <FormEtat action={fermerVote.bind(null, id, e.id)} bouton="Fermer le vote" principal={ontVote > 0} />
        </> : <><h3>Compter les voix</h3><FormEtat action={compter.bind(null, id, e.id)} bouton="Compter les voix" principal garder>{!t.resultats && <Codes />}</FormEtat></>}
        <details><summary>Un problème pendant le vote ?</summary><div style={{ marginTop: 10 }}><FormEtat action={annulerTour.bind(null, id, e.id)} bouton="Annuler ce tour et revoter" danger><label className="plein">Pourquoi ? (écrit au procès-verbal)<input name="motif" required maxLength={300} /></label></FormEtat></div></details>
      </section>}

      {e && suite && suite.egalites.length > 0 && <section className="panneau"><h2>Égalité au second tour</h2><p className="discret" style={{ margin: "6px 0 12px" }}>La personne la plus âgée est élue. Vérifiez les dates de naissance avant de choisir.</p>
        <FormEtat action={departager.bind(null, id, e.id)} bouton="Enregistrer le résultat" principal>{suite.egalites.map((g) => <label key={g.poste} className="plein">{POSTES[g.poste]} : la personne la plus âgée<select name={g.poste} required defaultValue=""><option value="">Choisir</option>{g.entre.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}</select></label>)}</FormEtat></section>}

      {e && e.tours_delegues.some((x) => x.resultats) && <section className="panneau" style={{ display: "grid", gap: 12 }}><h2>Les voix</h2>
        {e.tours_delegues.filter((x) => x.resultats).map((x) => LES_POSTES.filter((p) => x.resultats![p]).map((p) => { const r = x.resultats![p]!; return (
          <div key={x.id + p}><h3>{POSTES[p]}, {x.numero === 1 ? "premier" : "second"} tour</h3>
            <table><tbody>{r.voix.map((v) => <tr key={v.id}><td>{v.nom}{r.elu?.id === v.id && <> <span className="pastille ok">élu(e)</span></>}</td><td className="n">{v.voix}</td></tr>)}<tr><td className="discret">Blancs et nuls</td><td className="n">{r.blancs + r.nuls}</td></tr></tbody></table></div>); }))}</section>}

      {e && finie && <section className="panneau" style={{ display: "grid", gap: 12 }}><h2>Procès-verbal</h2>
        {pv && pv.statut !== "annule" ? <p><Link className="bouton" href={`/qualiopi/${pv.id}`}>Voir le procès-verbal</Link> <span className={`pastille ${pv.statut === "archive" ? "ok" : "info"}`}>{pv.statut === "archive" ? "signé et archivé" : "en signature"}</span></p> : <>
          <p>Relisez-le, puis faites-le signer en ligne{e.statut === "terminee" ? " par le scrutateur et par la direction" : " par la direction"}. Il se range ensuite tout seul dans Documents Qualiopi et s&apos;affiche dans l&apos;espace de chaque élève.</p>
          <p><a className="bouton" href={`/sessions/${id}/delegues/pv?election=${e.id}`} target="_blank">Lire le projet</a></p>
          <FormEtat action={faireSigner.bind(null, id, e.id)} bouton="Envoyer à signer" principal /></>}</section>}

      {e && type && apercu && <section className="panneau" style={{ display: "grid", gap: 12 }}><h2>Message aux élèves : {MAILS[type].nom.toLowerCase()}</h2>
        <details><summary>Lire le message avant l&apos;envoi</summary><p style={{ margin: "10px 0 6px" }}><b>{apercu.sujet}</b></p><p style={{ whiteSpace: "pre-line" }}>{apercu.texte}</p></details>
        <p className="discret">{recus.size} envoyé(s), {aEcrire.length - aEcrire.filter((a) => sans.includes(a)).length} à envoyer{sans.length > 0 && `. Sans adresse e-mail : ${sans.map(nomComplet).join(", ")}`}.</p>
        {aEcrire.some((a) => !sans.includes(a)) && <FormEtat action={envoyer.bind(null, id, e.id)} bouton="Envoyer ce message aux élèves" principal={type !== "resultat"} />}</section>}

      {e && !finie && <details className="panneau"><summary><b>Lien personnel de chaque élève</b></summary><p className="discret" style={{ margin: "10px 0" }}>Pour un élève sans e-mail. Donnez à chacun seulement le sien : c&apos;est lui qui permet de voter.</p>
        <table><tbody>{liens.map(({ a, url }) => <tr key={a.id}><td>{nomComplet(a)}</td><td><CopierLien url={url} nom={nomComplet(a)} /></td></tr>)}</tbody></table></details>}

      {e && ["candidatures", "entre_tours"].includes(e.statut) && <details className="panneau"><summary>Annuler cette élection</summary><div style={{ marginTop: 10 }}><FormEtat action={annulerElection.bind(null, id, e.id)} bouton="Annuler l'élection" danger><label className="plein">Pourquoi ?<input name="motif" required maxLength={300} /></label></FormEtat></div></details>}
      {finie && creneaux.length > 0 && <details className="panneau"><summary>Refaire une élection</summary><p className="discret" style={{ margin: "10px 0" }}>Seulement si le titulaire et le suppléant ont tous les deux quitté la formation, ou après une carence.</p><Dates id={id} e={null} creneaux={creneaux} duree={duree} maintenant={maintenant} /></details>}
      {passees.length > 0 && <section className="panneau"><h2>Élections précédentes</h2><table><tbody>{passees.map((x) => <tr key={x.id}><td>{dateHeureFr(x.created_at)}</td><td>{ETATS[x.statut][0]}{x.motif && ` : ${x.motif}`}{x.resultat && `. ${phraseResultat(x.resultat)}`}</td><td>{x.document_id && <Link href={`/qualiopi/${x.document_id}`}>Procès-verbal</Link>}</td></tr>)}</tbody></table></section>}
    </>
  );
}
