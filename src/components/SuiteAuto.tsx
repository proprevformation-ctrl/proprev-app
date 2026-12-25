import Link from "next/link";
import FormEtat from "@/components/FormEtat";
import { client } from "@/data/pdc";
import { dateFr, dateHeureFr, euros } from "@/lib/format";
import { aFacturer, avantDebut, depotPortail, envoi, envoisAvant, envoisFin, estReglement, etapes, factureManuelle, facturesFaites, finSignee, terminee, type Etape, type Faits } from "@/lib/suite/etapes";
import * as agir from "@/app/(cockpit)/automatique/actions";

const ETATS: Record<Etape["etat"], [string, string]> = { fait: ["✓ fait", "ok"], cours: ["en cours", "info"], action: ["à faire", "warn"], attente: ["plus tard", ""] };
const ENVOIS: Record<string, [string, string]> = { envoi: ["en cours", "info"], envoye: ["envoyé", "ok"], erreur: ["non parti", "crit"], fait: ["fait", "ok"] };
type Choix = { formateurs: { id: string; nom: string }[]; sessions: { id: string; intitule: string }[]; pieces: { id: string; titre: string }[] };

/** Étapes du dossier, du contrat à la facture : ce qui est fait, ce qui part tout seul, ce qui attend une personne. */
export function ListeEtapes({ liste }: { liste: Etape[] }) {
  return (
    <ol className="suite">{liste.map((e) => (
      <li key={e.cle} className={e.etat}>
        <span className={"pastille " + ETATS[e.etat][1]}>{ETATS[e.etat][0]}</span>
        <div><b>{e.titre}</b><span>{e.detail}</span></div>
        {e.lien && e.etat !== "attente" && <Link className={"bouton petit" + (e.etat === "action" ? " principal" : "")} href={e.lien}>{e.etat === "action" ? "Y aller" : "Voir"}</Link>}
      </li>
    ))}</ol>
  );
}

function ChoixFacture({ f }: { f: Faits }) {
  const d = f.x.donnees, sub = client(d) === "opco" && d.subrogation === "oui";
  return <>
    <label className="plein">La facture<select name="facture" defaultValue={f.suite?.facture ?? "valider"}><option value="valider">Je la relis, puis je l&apos;envoie d&apos;un clic</option><option value="auto">Elle part toute seule quand tout est signé</option></select></label>
    {sub && <label className="plein">E-mail de l&apos;OPCO pour les justificatifs et la facture (facultatif)<input name="financeur_email" type="email" defaultValue={f.suite?.financeur_email ?? ""} /><small className="discret">Laissez vide si {d.opco} veut un dépôt sur son espace : le Cockpit prépare alors les fichiers.</small></label>}
  </>;
}

function ChoixPieces({ f, pieces }: { f: Faits; pieces: Choix["pieces"] }) {
  const choisis = f.suite?.joints;
  return (
    <fieldset className="form bloc plein"><legend>À remettre aux stagiaires, avec le programme puis avec la convocation</legend>
      <input type="hidden" name="choix_joints" value="oui" />
      {pieces.map((y) => <label key={y.id} className="coche plein"><input type="checkbox" name="joints" value={y.id} defaultChecked={choisis ? choisis.includes(y.id) : estReglement(y.titre)} /> {y.titre}</label>)}
      {!pieces.some((y) => estReglement(y.titre)) && <p className="message alerte plein">La loi demande de remettre le règlement intérieur avant l&apos;inscription. Rangez-le une fois dans <Link href="/qualiopi/archives">Documents Qualiopi, Archives</Link> : il sera proposé ici.</p>}
    </fieldset>
  );
}

export default function SuiteAuto({ f, choix }: { f: Faits; choix: Choix }) {
  const { x, suite } = f, id = x.dossier_id, d = x.donnees, liste = etapes(f), aFaire = liste.filter((e) => e.etat === "action"), particulier = client(d) === "particulier";
  const propositions = finSignee(f) ? aFacturer(f) : [], faites = facturesFaites(f).filter((y) => y.cle), envois = f.envois.filter((e) => e.cle !== "accord" && !e.cle.startsWith("seance:"));
  const sansMail = [...(suite && avantDebut(f) ? envoisAvant(f) : []), ...(finSignee(f) ? envoisFin(f) : [])].filter((e) => !e.email && envoi(f, e.cle)?.statut !== "fait");
  return (
    <section className="panneau" id="automatique">
      <h2>Automatique {suite && <span className={"pastille " + (suite.terminee_le ? "ok" : suite.actif ? "info" : "warn")}>{suite.terminee_le ? "terminé" : suite.actif ? "en marche" : "en pause"}</span>}</h2>
      {!suite ? <p style={{ marginBottom: 12 }}>Un seul clic, et le Cockpit enchaîne : {particulier ? "contrat" : "convention"} à signer avec le programme, convocation une semaine avant, émargement, évaluations, attestations, envois et facture. Rien ne part avant ce clic.</p>
        : suite.actif && !suite.terminee_le ? <p style={{ marginBottom: 12 }}>{aFaire.length ? <b>{aFaire.length === 1 ? "Une chose vous attend." : `${aFaire.length} choses vous attendent.`}</b> : "Rien à faire pour vous en ce moment."} {aFaire.length ? "Le reste avance" : "Le dossier avance"} tout seul.</p> : null}
      {suite?.motif && !suite.actif && <p className="message alerte">{suite.motif}</p>}
      {suite?.erreur && suite.actif && <p className="message erreur">Une étape a échoué, elle sera réessayée : {suite.erreur}</p>}
      <ListeEtapes liste={liste} />

      {!suite && !["refuse", "annule", "facture", "paye"].includes(x.dossiers.statut) && <div style={{ marginTop: 16 }}>
        <FormEtat action={agir.lancer.bind(null, id)} bouton="Lancer l'automatique" principal garder>
          {!f.session && <>
            <label>Formateur<select name="formateur_id" defaultValue=""><option value="">À choisir, ou nouveau</option>{choix.formateurs.map((y) => <option key={y.id} value={y.id}>{y.nom}</option>)}</select></label>
            {choix.sessions.length > 0 && <label>Ou rejoindre une session aux mêmes dates<select name="session_id" defaultValue=""><option value="">Créer une nouvelle session</option>{choix.sessions.map((y) => <option key={y.id} value={y.id}>{y.intitule}</option>)}</select></label>}
            <label>Nouveau formateur : prénom et nom<input name="formateur_nom" maxLength={200} placeholder="Facultatif" /></label>
            <label>Son e-mail<input name="formateur_email" type="email" maxLength={200} placeholder="Facultatif" /></label>
          </>}
          <ChoixFacture f={f} />
          <ChoixPieces f={f} pieces={choix.pieces} />
        </FormEtat>
      </div>}

      <div id="facture">
        {propositions.length > 0 && <>
          <h3 className="sousTitre" style={{ marginTop: 18 }}>Facture à relire</h3>
          {f.propositions.alertes.map((t) => <p key={t} className="message alerte" style={{ marginBottom: 8 }}>{t}</p>)}
          {f.propositions.manques.length > 0 && <p className="message erreur" style={{ marginBottom: 8 }}>Il manque {f.propositions.manques.join(", ")}. <Link href="/alternance/cfa">Fiche de l&apos;organisme</Link></p>}
          {propositions.map((p) => (
            <fieldset key={p.cle} className="bloc" style={{ marginBottom: 10 }}><legend>{p.payeur}</legend>
              <p>{p.adresse.filter(Boolean).join(", ")}</p>
              <FormEtat action={agir.validerFacture.bind(null, id, p.cle)} bouton={p.cle === "opco" && depotPortail(f) ? "Créer la facture" : "Créer et envoyer la facture"} principal={!!suite?.actif} garder>
                <label>Montant (€ HT)<input name="montant" inputMode="decimal" required defaultValue={String(p.montant).replace(".", ",")} /></label>
                {p.acompte > 0 && <label>Déjà payé (€)<input name="acompte" inputMode="decimal" required defaultValue={String(p.acompte).replace(".", ",")} /></label>}
                <p className="discret" style={{ alignSelf: "end" }}><a href={`/dossiers/pdc/${x.id}/document/facture?cle=${p.cle}`} target="_blank" rel="noopener">Voir la facture avant de l&apos;envoyer</a><br />{p.cle === "opco" && depotPortail(f) ? "À déposer ensuite sur l'espace de l'OPCO." : `Envoyée à ${p.cle === "opco" ? f.suite?.financeur_email : p.email ?? "(adresse à compléter)"}`}</p>
              </FormEtat>
            </fieldset>
          ))}
        </>}
        {faites.length > 0 && <table style={{ marginTop: 14 }}><tbody>{faites.map((y) => (
          <tr key={y.id}><td><b>{y.numero}</b><br /><span className="discret">{y.payeur}</span></td><td>{dateFr(y.date_facture)}</td><td className="n">{euros(y.montant_ht)}</td>
            <td><span className={"pastille " + (y.envoyee_le ? "ok" : "warn")}>{y.envoyee_le ? "envoyée" : y.cle === "opco" && depotPortail(f) ? "à déposer" : "à envoyer"}</span></td>
            <td>{y.fichier && <a href={`/dossiers/pdc/${x.id}/document/facture?id=${y.id}`} target="_blank" rel="noopener">PDF</a>}</td></tr>
        ))}</tbody></table>}
        {depotPortail(f) && finSignee(f) && !factureManuelle(f) && !propositions.length && envoi(f, "depot")?.statut !== "fait" && <div style={{ marginTop: 12 }}>
          <p>À déposer sur l&apos;espace {d.opco} : la facture ci-dessus, les certificats et la feuille d&apos;émargement.</p>
          <div className="barre" style={{ margin: "8px 0" }}><a className="bouton" href={`/dossiers/pdc/${x.id}/document/justificatifs`}>Télécharger tous les fichiers</a></div>
          <FormEtat action={agir.noterFait.bind(null, id, "depot")} bouton="C'est déposé" principal />
        </div>}
      </div>

      <div id="envois">
        {sansMail.map((e) => <div key={e.cle} style={{ marginTop: 12 }}><p>{e.nom} n&apos;a pas d&apos;e-mail. {e.cle.startsWith("avant:") ? "Imprimez le programme et le règlement intérieur, puis remettez-les avant le début." : "Imprimez sa page de l'attestation et du certificat (rubrique « Fin de formation »), puis remettez-les."}</p><FormEtat action={agir.noterFait.bind(null, id, e.cle)} bouton={`Remis à ${e.nom}`} /></div>)}
        {envois.length > 0 && <details className="post" style={{ marginTop: 14 }} open={envois.some((e) => e.statut === "erreur")}><summary><b>Preuves d&apos;envoi ({envois.length})</b></summary>
          <table><tbody>{envois.map((e) => (
            <tr key={e.id}><td>{e.sujet ?? "Envoi"}<br /><span className="discret">{[e.nom, e.destinataire].filter(Boolean).join(", ")}{e.pieces.length > 0 && ` · ${e.pieces.join(", ")}`}</span>{e.erreur && <><br /><span className="retard">{e.erreur}</span></>}</td>
              <td>{dateHeureFr(e.quand)}</td><td><span className={"pastille " + ENVOIS[e.statut][1]}>{ENVOIS[e.statut][0]}</span></td>
              <td>{["erreur", "envoi"].includes(e.statut) && /^(avant|fin|facture):/.test(e.cle) && <FormEtat action={agir.renvoyerMail.bind(null, id, e.cle)} bouton="Renvoyer" />}</td></tr>
          ))}</tbody></table>
        </details>}
      </div>

      {suite && !suite.terminee_le && <div className="barre" style={{ marginTop: 16 }}>
        {suite.actif ? <FormEtat action={agir.pause.bind(null, id)} bouton="Mettre en pause" className="" /> : <FormEtat action={agir.reprendre.bind(null, id)} bouton="Reprendre" principal className="" />}
        <details className="post" id="reglages" style={{ flex: "1 1 320px" }} open={liste.some((e) => e.lien === "#reglages" && e.etat === "action")}><summary><b>Réglages de ce dossier</b></summary><FormEtat action={agir.regler.bind(null, id)} bouton="Enregistrer" version={`${suite.facture} ${suite.financeur_email} ${suite.joints}`}><ChoixFacture f={f} /><ChoixPieces f={f} pieces={choix.pieces} /></FormEtat></details>
      </div>}
      {suite?.terminee_le && <p className="message ok" style={{ marginTop: 12 }}>Tout est fait depuis le {dateFr(suite.terminee_le.slice(0, 10))}. L&apos;enquête à 6 mois partira toute seule.</p>}
      {!suite && terminee(f) && <p className="discret" style={{ marginTop: 8 }}>La formation est déjà passée : l&apos;automatique reprend à la bonne étape.</p>}
    </section>
  );
}
