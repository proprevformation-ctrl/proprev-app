import Link from "next/link";
import { SEUIL_HEURES, VOTE_AVANT } from "@/data/delegues";
import { moi, peutEcrire } from "@/lib/auth";
import { supabaseServeur } from "@/lib/supabase/server";
import { dateFr, dateHeureFr, joursAvant, STATUTS_DOSSIER } from "@/lib/format";
import AlerteEnvois from "@/components/AlerteEnvois";

export default async function TableauDeBord() {
  const m = await moi();
  const sb = await supabaseServeur();
  const aujourdHui = new Date().toISOString().slice(0, 10);
  const [dossiers, taches, mails, signatures, affaires, posts, demandes, propositions, qualiopi, suites, reponses, longues, elections, etapes] = await Promise.all([
    sb.from("dossiers").select("id, statut, date_debut, date_depot"),
    sb.from("taches").select("id, titre, echeance, priorite, statut, responsable").neq("statut", "fait").order("echeance", { nullsFirst: false }),
    sb.from("mails_programmes").select("id, destinataire, sujet, envoyer_le, statut").in("statut", ["programme", "erreur"]).order("envoyer_le").limit(5),
    sb.from("signatures").select("id, titre, signataire_nom, created_at").eq("statut", "en_attente").order("created_at").limit(5),
    sb.from("affaires").select("id, etape, prochaine_date").not("etape", "in", "(gagnee,perdue)"),
    sb.from("publications").select("id", { count: "exact", head: true }).in("statut", ["brouillon", "erreur"]),
    sb.from("candidatures").select("id", { count: "exact", head: true }).eq("statut", "nouveau"),
    sb.from("propositions_ia").select("id", { count: "exact" }).eq("statut", "a_valider").not("type", "in", "(mail,envoi)").limit(1),
    sb.from("documents_qualiopi").select("id", { count: "exact", head: true }).in("statut", ["a_traiter", "brouillon"]),
    sb.from("suites").select("dossier_id", { count: "exact", head: true }).eq("actif", true).is("terminee_le", null),
    sb.from("messages_financeurs").select("id", { count: "exact", head: true }).eq("statut", "a_valider"), // vide pour les autres rôles
    sb.from("heures_sessions").select("session_id, intitule, date_fin, faites").gt("prevues", SEUIL_HEURES),
    sb.from("elections_delegues").select("session_id").neq("statut", "annulee"),
    sb.from("etapes_registre").select("id", { count: "exact", head: true }).is("fait_le", null).lt("echeance", new Date().toISOString()), // chacun ne compte que les fiches qu'il peut voir
  ]);
  const D = dossiers.data ?? [];
  const T = taches.data ?? [];
  const compte = (s: string) => D.filter((d) => d.statut === s).length;
  const enRetard = T.filter((t) => t.echeance && t.echeance < aujourdHui);
  const mesTaches = T.filter((t) => t.responsable === m.id).slice(0, 8);
  // dossier non déposé alors que la formation commence dans moins de 15 jours
  const urgentsDepot = D.filter((d) => d.statut === "a_preparer" && d.date_debut && (joursAvant(d.date_debut) ?? 99) < 15).length;
  // formation de plus de 500 heures : délégués à élire entre la 20e et la 40e heure, on prévient dès la 1re demi-journée
  const sansDelegues = peutEcrire(m.role, "tout") ? (longues.data ?? []).filter((x) => x.faites > 0 && (!x.date_fin || x.date_fin >= aujourdHui) && !elections.data?.some((e) => e.session_id === x.session_id)) : [];
  const affairesSansSuite = (affaires.data ?? []).filter((a) => !a.prochaine_date || a.prochaine_date < aujourdHui).length;

  return (
    <>
      <div className="entete">
        <div>
          <div className="surtitre">{new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div>
          <h1>Bonjour {m.nom.split(" ")[0]}</h1>
        </div>
        <p>Ce qui demande une action aujourd&apos;hui.</p>
      </div>
      <AlerteEnvois />
      <div className="kpis">
        {!!propositions.count && <Link className="kpi warn" href="/equipe-ia"><b>{propositions.count}</b><span>propositions de l&apos;équipe IA à valider</span></Link>}
        <Link className={"kpi " + (urgentsDepot ? "crit" : "ok")} href="/dossiers?statut=a_preparer"><b>{urgentsDepot}</b><span>dossiers à déposer, formation dans moins de 15 jours</span></Link>
        <Link className={"kpi " + (enRetard.length ? "crit" : "ok")} href="/taches"><b>{enRetard.length}</b><span>tâches en retard</span></Link>
        {!!reponses.count && <Link className="kpi warn" href="/financeurs"><b>{reponses.count}</b><span>réponses de financeurs à traiter</span></Link>}
        <Link className="kpi warn" href="/dossiers?statut=en_analyse"><b>{compte("depose") + compte("en_analyse")}</b><span>dossiers en attente du financeur</span></Link>
        <Link className="kpi" href="/dossiers?statut=realise"><b>{compte("realise")}</b><span>formations réalisées à facturer</span></Link>
        {!!suites.count && <Link className="kpi" href="/automatique"><b>{suites.count}</b><span>dossiers automatiques en marche : voir ce qui vous attend</span></Link>}
        {!!qualiopi.count && <Link className="kpi warn" href="/qualiopi"><b>{qualiopi.count}</b><span>documents Qualiopi à terminer</span></Link>}
        {sansDelegues.map((x) => <Link key={x.session_id} className={`kpi ${x.faites > VOTE_AVANT ? "crit" : "warn"}`} href={`/sessions/${x.session_id}/delegues`}><b>{Math.floor(x.faites)} h</b><span>délégués à élire avant la {VOTE_AVANT}e heure : {x.intitule}</span></Link>)}
        {!!etapes.count && <Link className="kpi crit" href="/registres"><b>{etapes.count}</b><span>étapes en retard dans les registres</span></Link>}
        <Link className={"kpi " + (affairesSansSuite ? "warn" : "ok")} href="/affaires"><b>{affairesSansSuite}</b><span>affaires sans prochaine action datée</span></Link>
        <Link className={"kpi " + (demandes.count ? "warn" : "ok")} href="/vivier"><b>{demandes.count ?? 0}</b><span>nouvelles demandes à rappeler (vivier)</span></Link>
        <Link className={"kpi " + (posts.count ? "warn" : "ok")} href="/communication"><b>{posts.count ?? 0}</b><span>posts à relire et valider</span></Link>
      </div>
      <div className="grille2">
        <section className="panneau">
          <h2>Mes tâches</h2>
          {mesTaches.length ? (
            <table><tbody>{mesTaches.map((t) => {
              const j = joursAvant(t.echeance);
              return <tr key={t.id}><td>{t.titre}</td><td className={j !== null && j < 0 ? "retard" : j !== null && j <= 3 ? "bientot" : ""}>{dateFr(t.echeance)}</td></tr>;
            })}</tbody></table>
          ) : <p className="vide">Aucune tâche ouverte.</p>}
          <p style={{ marginTop: 10 }}><Link href="/taches">Toutes les tâches</Link></p>
        </section>
        <section className="panneau">
          <h2>Dossiers par statut</h2>
          <table><tbody>{Object.entries(STATUTS_DOSSIER).map(([k, l]) => (
            <tr key={k}><td><Link href={`/dossiers?statut=${k}`}>{l}</Link></td><td className="n">{compte(k)}</td></tr>
          ))}</tbody></table>
        </section>
        <section className="panneau">
          <h2>Prochains mails programmés</h2>
          {(mails.data ?? []).length ? (
            <table><tbody>{mails.data!.map((x) => (
              <tr key={x.id}><td>{x.sujet}<br /><span className="discret">{x.destinataire}</span></td><td>{x.statut === "erreur" ? <span className="pastille crit">erreur</span> : dateHeureFr(x.envoyer_le)}</td></tr>
            ))}</tbody></table>
          ) : <p className="vide">Aucun mail programmé.</p>}
        </section>
        <section className="panneau">
          <h2>Signatures en attente</h2>
          {(signatures.data ?? []).length ? (
            <table><tbody>{signatures.data!.map((s) => (
              <tr key={s.id}><td>{s.titre}<br /><span className="discret">{s.signataire_nom}</span></td><td>envoyé le {dateFr(s.created_at)}</td></tr>
            ))}</tbody></table>
          ) : <p className="vide">Aucune signature en attente.</p>}
        </section>
      </div>
    </>
  );
}
