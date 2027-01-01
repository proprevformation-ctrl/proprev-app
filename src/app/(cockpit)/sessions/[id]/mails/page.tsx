import Link from "next/link";
import { notFound } from "next/navigation";
import FormEtat from "@/components/FormEtat";
import { MODELES, REGLAGES_ORGANISME } from "@/data/qualiopi";
import { aujourdhuiParis } from "@/lib/dates";
import { dateFr } from "@/lib/format";
import { ACCUSES, calendrier, dejaRecu, NOMS_TYPES, rempli, SORTES, testCandidature, TESTS, type SorteJoint, type TypeContrat } from "@/lib/qualiopi/calendrier";
import { lireCandidats, lireSessionQ, type FaitsCandidat } from "@/lib/qualiopi/candidats";
import { emailValide, lireBlocs } from "@/lib/qualiopi/contenu";
import { infosSession, nomApprenant, organismeDe, reglages } from "@/lib/qualiopi/suivi";
import { garde } from "../../../qualiopi/garde";
import { arreterMails, envoyerInscription, reglerMails, reglerRecus } from "./actions";

const pastille = (t: string, c = "") => <span className={`pastille ${c}`}>{t}</span>;
/** État d'un ou plusieurs documents d'une personne, en un mot. */
function etat(f: FaitsCandidat, modeles: readonly string[]) {
  const l = f.docs.filter((d) => modeles.includes(d.modele ?? "") && d.statut !== "annule");
  if (!l.length) return f.docs.some((d) => modeles.includes(d.modele ?? "") && dejaRecu(d)) ? pastille("déjà reçu", "ok") : null;
  const panne = l.find((d) => d.erreur);
  if (panne) return <Link href={`/qualiopi/${panne.id}`} title={panne.erreur ?? ""}>{pastille("à corriger", "crit")}</Link>;
  if (l.every((d) => d.statut === "archive")) return pastille("fait", "ok");
  const vous = l.find((d) => ["a_traiter", "brouillon"].includes(d.statut));
  if (vous) return <Link href={`/qualiopi/${vous.id}`}>{pastille("à vous", "warn")}</Link>;
  const prevus = l.filter((d) => d.statut === "programme");
  if (prevus.length === l.length) return pastille(`le ${dateFr(prevus.map((d) => d.envoyer_le!).sort()[0])}`);
  return pastille("envoyé, on attend", "info");
}

export default async function MailsCandidats({ params }: PageProps<"/sessions/[id]/mails">) {
  const { id } = await params, sb = await garde(), s = /^[0-9a-f-]{36}$/i.test(id) ? await lireSessionQ(sb, id) : null;
  if (!s) notFound();
  const [candidats, { data: archives }, organisme] = await Promise.all([
    lireCandidats(sb, s), sb.from("documents_qualiopi").select("id, titre").is("modele", null).eq("statut", "archive").overlaps("indicateurs", [9, 13, 15]).order("archive_le", { ascending: false }).limit(300), organismeDe(sb, s),
  ]);
  const m = s.mails, i = infosSession(s), blocs = lireBlocs(i.blocs, i.rncp), jour = aujourdhuiParis(), avant = !!s.date_debut && s.date_debut > jour, infos = reglages(organisme).infos;
  const types = [...new Set(candidats.map((c) => c.type))] as TypeContrat[], jamais = !Object.keys(m).some((k) => k !== "navette");
  // proposés d'après leur titre tant que rien n'est enregistré
  const choisi = (k: SorteJoint) => m.joints?.[k] ?? (jamais ? archives?.find((a) => SORTES[k].reconnait(a.titre))?.id : undefined) ?? "";
  const sortes = Object.entries(SORTES).filter(([, x]) => x.pour.some((t) => t === "autre" || types.includes(t)));
  const manques = [
    ...(!s.date_debut || !s.date_fin ? ["les dates de la session"] : []), ...(!s.formations?.programme ? ["le programme de la formation (Formations et programmes)"] : []), ...(!testCandidature(i) ? ["les blocs ou les objectifs de la formation, pour le test de positionnement (réglages Qualiopi)"] : []),
    ...(!s.lieu && !s.distanciel ? ["le lieu de la session"] : []), ...["horaires", "rythme", "heures"].filter((k) => !i[k]).map((k) => `« ${k} » (réglages Qualiopi de la session)`), ...REGLAGES_ORGANISME.filter((r) => ["ref_peda", "ref_admin", "ref_handicap", "acces", "contact_email"].includes(r.k) && !infos[r.k]).map((r) => `« ${r.l} » (réglages Qualiopi)`),
    ...sortes.filter(([k]) => !choisi(k as SorteJoint)).map(([, x]) => `le fichier « ${x.nom} » (archives Qualiopi)`), ...(m.examen_date && (!m.examen_heure || !m.examen_lieu) ? ["l'heure et le lieu de l'examen, pour la convocation"] : []),
  ];
  const sansMail = candidats.filter((c) => !emailValide(c.a.email));
  return (
    <>
      <div className="entete">
        <div><div className="surtitre"><Link href={`/sessions/${id}`}>{s.intitule}</Link></div><h1>Mails aux candidats</h1><p>De la candidature au questionnaire à 6 mois. Chaque mail part tout seul à sa date, avec des rappels tant que la réponse manque.</p></div>
        <div className="barre">{pastille(m.actif ? "en route" : "pas encore lancé", m.actif ? "ok" : "warn")}<Link className="bouton" href={`/qualiopi/reglages?session=${id}`}>Réglages Qualiopi</Link></div>
      </div>
      {manques.length > 0 && <div className="message alerte"><b>À compléter pour que tout parte :</b><ul style={{ margin: "6px 0 0", paddingLeft: 20 }}>{manques.map((t) => <li key={t}>{t}</li>)}</ul></div>}
      {sansMail.length > 0 && <p className="message alerte">Sans adresse e-mail, rien ne part : {sansMail.map((c) => nomApprenant(c.a)).join(", ")}.</p>}

      {s.date_debut && s.date_fin && <section className="panneau">
        <h2>Ce qui part, et quand</h2>
        <div className="tableau"><table><thead><tr><th>Date</th><th>Contenu</th><th>Pour qui</th></tr></thead><tbody>{calendrier({ date_debut: s.date_debut, date_fin: s.date_fin }, jamais ? { candidature: avant } : m, i, types).map((x) => (
          <tr key={x.cle} style={x.le && x.le < jour ? { opacity: .6 } : undefined}><td><b>{x.le ? dateFr(x.le) : "Selon la personne"}</b><br /><span className="discret">{x.quand}{x.le && x.le < jour ? " (passé)" : ""}</span></td><td>{x.quoi}</td><td>{x.qui}</td></tr>
        ))}</tbody></table></div>
        <p className="discret" style={{ marginTop: 10 }}>Les documents de l&apos;alternance ne partent qu&apos;aux personnes en contrat d&apos;apprentissage ou de professionnalisation, d&apos;après leur dossier. Les autres reçoivent seulement le règlement intérieur.</p>
      </section>}

      {candidats.length > 0 && <section className="panneau">
        <h2>Où en est chacun ({candidats.length})</h2>
        <div className="tableau"><table><thead><tr><th>Personne</th><th>Candidature</th><th>Test</th><th>Admission</th><th>Inscription</th><th>Convocation</th><th>Questionnaires</th><th>Examen</th></tr></thead><tbody>{candidats.map((c) => (
          <tr key={c.a.id}><td><b>{nomApprenant(c.a)}</b><br /><span className="discret">{NOMS_TYPES[c.type]}{c.rompu ? ", rompu" : ""}</span></td>
            <td>{etat(c, ["candidature"]) ?? "—"}</td><td>{etat(c, TESTS) ?? "—"}</td><td>{etat(c, ["admission"]) ?? "—"}</td>
            <td>{c.suite ? <Link href="/automatique">dossier automatique</Link> : c.dossier ? "par la convention" : etat(c, ACCUSES) ?? "—"}
              {c.contrat === "en_signature" && <><br /><span className="discret">contrat à signer</span></>}
              {m.actif && avant && !c.inscription && !c.dossier && (c.contrat === "aucun" || c.contrat === "a_preparer") && <FormEtat action={envoyerInscription.bind(null, id, c.a.id)} bouton="Accepté : envoyer l'inscription" className="" />}</td>
            <td>{etat(c, ["convocation"]) ?? (c.inscription && !c.inscrit ? <span className="discret">après la signature du contrat</span> : "—")}</td>
            <td>{etat(c, Object.keys(MODELES).filter((k) => k.startsWith("avis_") || k === "enseignements")) ?? "—"}</td>
            <td>{etat(c, ["examen", "convocation_examen"]) ?? "—"}</td></tr>
        ))}</tbody></table></div>
      </section>}

      {candidats.length > 0 && <section className="panneau">
        <h2>Déjà reçus sur papier, par mail ou dans le Drive</h2>
        <p className="discret">Cochez ce que vous avez déjà. Le Cockpit ne le redemande pas et arrête les rappels. En cas de doute, laissez vide.</p>
        <FormEtat action={reglerRecus.bind(null, id)} bouton="Enregistrer" garder version={candidats.map((c) => c.docs.filter(dejaRecu).map((d) => d.id).join()).join(";")}>
          <div className="tableau plein"><table><thead><tr><th>Personne</th><th>Dossier de candidature</th><th>Test de positionnement</th></tr></thead><tbody>{candidats.map((c) => (
            <tr key={c.a.id}><td>{nomApprenant(c.a)}</td>{([["recu_candidature", ["candidature"], "dossier de candidature"], ["recu_test", TESTS, "test"]] as [string, readonly string[], string][]).map(([nom, modeles, l]) => {
              const fait = c.docs.some((d) => modeles.includes(d.modele ?? "") && rempli(d));
              return <td key={nom}>{fait ? "rempli dans le Cockpit" : <label className="coche"><input type="checkbox" name={nom} value={c.a.id} defaultChecked={c.docs.some((d) => modeles.includes(d.modele ?? "") && dejaRecu(d))} aria-label={`${nomApprenant(c.a)} : ${l} déjà reçu`} /> reçu</label>}</td>;
            })}</tr>
          ))}</tbody></table></div>
        </FormEtat>
      </section>}

      {s.date_debut && s.date_fin && <section className="panneau">
        <h2>Réglages de cette session</h2>
        <FormEtat action={reglerMails.bind(null, id)} bouton={m.actif ? "Enregistrer" : "Lancer les mails"} secondaire={m.actif ? undefined : "Enregistrer sans lancer"} principal garder version={JSON.stringify(m)}>
          <label className="coche plein"><input type="checkbox" name="candidature" defaultChecked={jamais ? avant : m.candidature} /> Envoyer le dossier de candidature et le test à chaque personne pas encore acceptée</label>
          <label className="coche plein"><input type="checkbox" name="pieces" defaultChecked={m.pieces} /> Rappeler à chacun, une fois par semaine, ce qui est écrit dans « Ce qui manque » (le candidat lit ce texte)</label>
          <label>Date de l&apos;examen<input name="examen_date" type="date" defaultValue={m.examen_date ?? ""} /></label>
          <label>Heure de convocation<input name="examen_heure" defaultValue={m.examen_heure ?? ""} placeholder="8 h 30" /></label>
          <label className="plein">Lieu de l&apos;examen<input name="examen_lieu" defaultValue={m.examen_lieu ?? ""} /></label>
          {blocs.map((b, n) => <label key={n}>Dernier jour : {b.titre}<input name={`fin_${n}`} type="date" min={s.date_debut!} max={s.date_fin!} defaultValue={m.fins?.[n] ?? ""} /></label>)}
          {sortes.map(([k, x]) => <label key={k}>{x.nom}<select name={`joint_${k}`} defaultValue={choisi(k as SorteJoint)}><option value="">Aucun fichier choisi</option>{(archives ?? []).map((a) => <option key={a.id} value={a.id}>{a.titre}</option>)}</select></label>)}
        </FormEtat>
        {m.actif && <details style={{ marginTop: 14 }}><summary>Arrêter les mails de cette session</summary><FormEtat action={arreterMails.bind(null, id)} bouton="Arrêter" danger /></details>}
      </section>}
    </>
  );
}
