import Link from "next/link";
import { notFound } from "next/navigation";
import ChampsQualiopi from "@/components/ChampsQualiopi";
import FormEtat from "@/components/FormEtat";
import { MODELES, type Role } from "@/data/qualiopi";
import { aujourdhuiParis } from "@/lib/dates";
import { dateFr } from "@/lib/format";
import { lireCandidats, lireSessionQ } from "@/lib/qualiopi/candidats";
import { developper, emailValide, lireBlocs } from "@/lib/qualiopi/contenu";
import { aSignaler, moisFr, RYTHME_DEFAUT, RYTHMES, texteLiaison, texteNavette } from "@/lib/qualiopi/navette";
import { complet, concerne, fiche, lireAlternants, prevues } from "@/lib/qualiopi/navetteMoteur";
import { infosSession, nomApprenant, organismeDe, reglages } from "@/lib/qualiopi/suivi";
import { garde } from "../../../qualiopi/garde";
import { arreterNavette, reglerNavette } from "./actions";

const pastille = (t: string, c = "") => <span className={`pastille ${c}`}>{t}</span>;

export default async function FicheNavette({ params }: PageProps<"/sessions/[id]/navette">) {
  const { id } = await params, sb = await garde(), s = /^[0-9a-f-]{36}$/i.test(id) ? await lireSessionQ(sb, id) : null;
  if (!s) notFound();
  const [alternants, organisme, tous] = await Promise.all([lireAlternants(sb, s), organismeDe(sb, s), lireCandidats(sb, s)]), sansSociete = tous.filter((f) => f.type !== "autre" && !f.rompu && !concerne(f));
  const { data: societes } = await sb.from("entreprises").select("id, nom").in("id", [...new Set(alternants.flatMap((f) => (f.a.entreprise_id ? [f.a.entreprise_id] : [])))]);
  const n = s.mails.navette, jour = aujourdhuiParis(), dates = prevues(s), aVenir = dates.filter((e) => e.le >= jour), sans = alternants.filter((f) => !complet(f));
  // les deux dernières échéances déjà parties
  const parties = dates.filter((e) => alternants.some((f) => fiche(f, e))).slice(-2);
  const societe = (f: (typeof alternants)[number]) => societes?.find((x) => x.id === f.a.entreprise_id)?.nom;
  const i = infosSession(s), blocs = lireBlocs(i.blocs, i.rncp), sansDate = !blocs.length || !(s.mails.fins ?? []).some(Boolean);
  const exemple = (bloc: boolean) => developper(MODELES[bloc ? "bilan_bloc" : "navette"], { periode: moisFr(jour), bloc: blocs[0]?.titre ?? "", apprenant: "Prénom Nom", entreprise: "Nom de l'entreprise", tuteur: "Prénom Nom", formation: i.formation, ref_peda: reglages(organisme).infos.ref_peda ?? "" }, blocs, bloc ? 1 : null).sections;
  const exemples = [...(blocs.length ? [true] : []), ...((n?.rythme ?? RYTHME_DEFAUT) !== "bloc" ? [false] : [])];
  return (
    <>
      <div className="entete">
        <div><div className="surtitre"><Link href={`/sessions/${id}`}>{s.intitule}</Link></div><h1>Fiche navette</h1><p>À la fin de chaque bloc, comme dans votre dossier Qualiopi, l&apos;alternant et son maître d&apos;apprentissage ou tuteur reçoivent un lien et remplissent la fiche de liaison. Un rappel part tous les 3 jours. Une tâche vous demande ensuite de tenir le bilan à trois dans les 10 jours, puis tout le monde signe en ligne.</p></div>
        <div className="barre">{pastille(n?.actif ? "en route" : "pas encore lancé", n?.actif ? "ok" : "warn")}</div>
      </div>
      {!alternants.length ? <p className="message alerte">Aucune personne en alternance rattachée à une société dans cette session.</p> : <>
        {!s.date_debut && <p className="message alerte">Ajoutez la date de début de la session : sans elle, aucune date d&apos;envoi.</p>}
        {!blocs.length ? <p className="message alerte">Les blocs de cette formation ne sont pas connus : ajoutez-les dans les <Link href={`/qualiopi/reglages?session=${id}`}>réglages Qualiopi</Link>.</p> : sansDate && <p className="message alerte">Il manque la date de fin des blocs : c&apos;est elle qui déclenche l&apos;envoi.</p>}
        {sans.length > 0 && <p className="message alerte"><b>{sans.length} personne(s) sur {alternants.length} ne recevront rien :</b> il manque une adresse. Complétez les cases vides ci-dessous, ou ajoutez l&apos;e-mail de la société dans ses contacts.</p>}
        <section className="panneau">
          <h2>Qui remplit la fiche ({alternants.length})</h2>
          <FormEtat action={reglerNavette.bind(null, id)} bouton={n?.actif ? "Enregistrer" : "Lancer l'envoi"} secondaire={n?.actif ? undefined : "Enregistrer sans lancer"} principal garder version={JSON.stringify(n)}>
            <label className="plein">Rythme<select name="rythme" defaultValue={n?.rythme ?? RYTHME_DEFAUT}>{Object.entries(RYTHMES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            {blocs.map((b, k) => <label key={k}>Dernier jour : {b.titre}<input name={`fin_${k}`} type="date" min={s.date_debut ?? undefined} max={s.date_fin ?? undefined} defaultValue={s.mails.fins?.[k] ?? ""} /></label>)}
            <div className="tableau plein"><table><thead><tr><th>Alternant</th><th>Maître d&apos;apprentissage ou tuteur</th>{parties.map((e) => <th key={e.cle}>{e.periode}</th>)}</tr></thead><tbody>{alternants.map((f) => (
              <tr key={f.a.id}><td><b>{nomApprenant(f.a)}</b><br /><span className="discret">{societe(f)}</span>{!emailValide(f.a.email) && <><br />{pastille("son e-mail manque", "crit")}</>}</td>
                <td><div style={{ display: "grid", gap: 6, minWidth: 230 }}><input name={`nom.${f.a.id}`} defaultValue={f.tuteur.nom ?? ""} placeholder="Prénom et nom" aria-label={`Maître d'apprentissage de ${nomApprenant(f.a)} : prénom et nom`} /><input name={`email.${f.a.id}`} type="email" defaultValue={f.tuteur.email ?? ""} placeholder="E-mail" aria-label={`Maître d'apprentissage de ${nomApprenant(f.a)} : e-mail`} />{f.societe && <span className="discret">adresse de la société</span>}</div></td>
                {parties.map((e) => { const d = fiche(f, e); return <td key={e.cle}>{!d ? "—" : <Link href={`/qualiopi/${d.id}`}>{d.erreur ? pastille("à corriger", "crit") : d.statut === "archive" ? pastille("fait", "ok") : d.statut === "annule" ? pastille("annulé") : <>
                  {(["apprenant", "entreprise"] as const).map((r) => { const p = d.participants_qualiopi.find((x) => x.role === r), signal = p?.recu_le && aSignaler(r, p.reponses).length > 0; return <div key={r}>{pastille(`${r === "apprenant" ? "alternant" : "entreprise"} : ${signal ? "à appeler" : p?.recu_le ? "reçu" : p?.envoye_le ? "attendu" : "à envoyer"}`, signal ? "warn" : p?.recu_le ? "ok" : "info")}</div>; })}
                </>}</Link>}</td>; })}</tr>
            ))}</tbody></table></div>
          </FormEtat>
          {sansSociete.length > 0 && <p className="discret" style={{ marginTop: 12 }}>Pas concernés tant qu&apos;ils n&apos;ont pas de société : {sansSociete.map((f) => nomApprenant(f.a)).join(", ")}. Dès qu&apos;une société est choisie dans la session, ils apparaissent ici.</p>}
          {n?.actif && <details style={{ marginTop: 14 }}><summary>Arrêter la fiche navette de cette session</summary><FormEtat action={arreterNavette.bind(null, id)} bouton="Arrêter" danger /></details>}
        </section>
        <section className="panneau">
          <h2>Prochains envois</h2>
          {aVenir.length ? <div className="tableau"><table><tbody>{aVenir.slice(0, 14).map((e) => <tr key={e.cle}><td><b>{dateFr(e.le)}</b></td><td>{e.bloc ? `Fiche de liaison du bloc ${e.bloc}, signée par l'alternant, l'entreprise et le centre` : `Fiche navette de ${e.periode}`}</td></tr>)}</tbody></table></div> : <p className="vide">Aucun envoi à venir.</p>}
          <p className="discret" style={{ marginTop: 10 }}>Les dates de fin de bloc servent aussi aux <Link href={`/sessions/${id}/mails`}>Mails aux candidats</Link>.</p>
        </section>
        <section className="panneau">
          <h2>Voir ce qu&apos;ils reçoivent</h2>
          {exemples.map((bloc) => ([["apprenant", "l'alternant"], ["entreprise", "le maître d'apprentissage ou tuteur"]] as [Role, string][]).map(([r, l]) => <details key={`${bloc}${r}`} style={{ marginTop: 10 }}><summary><b>{bloc ? "Fiche de liaison de fin de bloc" : "Fiche courte du mois"}, pour {l}</b></summary>
            <p className="message" style={{ margin: "12px 0" }}>{bloc ? texteLiaison(r, 1, ["Prénom Nom"]) : texteNavette(r, moisFr(jour), ["Prénom Nom"])}</p>
            <fieldset disabled style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }} className="docForm"><ChampsQualiopi sections={exemple(bloc)} role={r} r={{}} /></fieldset>
          </details>))}
        </section>
      </>}
    </>
  );
}
