import Link from "next/link";
import { notFound } from "next/navigation";
import ChampsQualiopi from "@/components/ChampsQualiopi";
import CopierLien from "@/components/CopierLien";
import FormEtat from "@/components/FormEtat";
import { ETATS_DOC, INDICATEURS, LIBRE, nomRole, remplissentOuRecoivent, type Role } from "@/data/qualiopi";
import { dateFr, dateHeureFr } from "@/lib/format";
import { remplissent } from "@/lib/qualiopi/contenu";
import { attendus, contenu, interneAFaire, lienDocument, lireDocument, signataires } from "@/lib/qualiopi/suivi";
import { lienSignature } from "@/lib/signature";
import * as agir from "../actions";
import { garde } from "../garde";

export default async function FicheDocument({ params }: PageProps<"/qualiopi/[id]">) {
  const { id } = await params, sb = await garde(), d = await lireDocument(sb, id);
  if (!d) notFound();
  const { modele: m, sections, manques } = await contenu(sb, d), qui = d.participants_qualiopi, interne = qui.find((p) => p.role === "proprev"), remplir = m ? remplissent(m) : [];
  const [{ data: sg }, { data: envois }] = await Promise.all([
    d.groupe ? sb.from("signatures").select("id, ordre, statut, signataire_nom, signataire_email, jeton, signe_le, expire_le").eq("groupe", d.groupe).order("ordre") : Promise.resolve({ data: null }),
    sb.from("envois_qualiopi").select("id, quand, nom, destinataire, sujet, pieces").eq("document_id", id).order("quand"),
  ]);
  const ouvert = !["en_signature", "archive", "annule"].includes(d.statut), depose = !d.modele, attente = attendus(d), signent = signataires(d);
  const parRemplir = remplir.includes("proprev"), aMoi = ouvert && interneAFaire(d), [l, c] = ETATS_DOC[d.statut];
  const suivant = !ouvert ? null : attente.length ? (attente.some((p) => !p.envoye_le) ? "Envoyer à remplir" : null) : aMoi ? null : signent.length ? "Faire signer" : m?.remise || d.modele === LIBRE ? "Envoyer et archiver" : "Archiver";
  return (
    <>
      <div className="entete">
        <div><div className="surtitre"><Link href={`/qualiopi${d.session_id ? `?session=${d.session_id}` : ""}`}>Documents Qualiopi</Link>{d.sessions && ` · ${d.sessions.intitule}`}</div><h1>{d.titre}</h1>
          <p><span className={"pastille " + c}>{l}</span> {d.statut === "programme" && `part le ${dateFr(d.envoyer_le)}. `}{d.archive_le && `le ${dateHeureFr(d.archive_le)}. `}{d.indicateurs.length > 0 && `Indicateur${d.indicateurs.length > 1 ? "s" : ""} ${d.indicateurs.join(", ")}.`}</p></div>
        <div className="barre"><a className="bouton" href={`/qualiopi/${id}/pdf`} target="_blank">{d.archive_le ? "Ouvrir le document" : "Voir le PDF"}</a>{m && ouvert && <a className="bouton" href={`/qualiopi/${id}/pdf?vierge=1`} target="_blank">Version à imprimer</a>}{(envois?.length ?? 0) > 0 && <a className="bouton" href={`/qualiopi/${id}/preuve`} target="_blank">Preuve d&apos;envoi</a>}</div>
      </div>
      {d.erreur && <p className="message erreur" style={{ whiteSpace: "pre-line" }}>{d.erreur}</p>}
      {d.motif && <p className="message alerte">Retiré : {d.motif}</p>}
      {ouvert && manques.length > 0 && <p className="message alerte">À compléter avant l&apos;envoi : {manques.join(", ")}. <Link href={`/qualiopi/reglages${d.session_id ? `?session=${d.session_id}` : ""}`}>Ouvrir les réglages</Link>{!d.session_id && " (ce document n'est rattaché à aucune session)"}</p>}
      {ouvert && <section className="panneau"><h2>Étape suivante</h2>
        {suivant ? <FormEtat action={agir.continuer.bind(null, id)} bouton={suivant} principal><p className="plein">{attente.length ? `${attente.filter((p) => !p.envoye_le).map((p) => p.nom || nomRole(p.role)).join(" et ")} recevra un lien personnel pour remplir sa partie.` : signent.length ? `Signent dans l'ordre : ${signent.map((p) => p.nom || nomRole(p.role)).join(", ")}. Relisez le PDF : après, il ne pourra plus être modifié.` : "Le document sera figé et rangé dans ses indicateurs."}</p></FormEtat>
          : <p>{attente.length ? `En attente de la réponse de ${attente.map((p) => p.nom).join(" et ")}. Un rappel part tous les 3 jours, quatre fois au plus.` : "Remplissez votre partie ci-dessous."}</p>}
      </section>}

      {!depose && <section className="panneau"><h2>Personnes</h2>
        <table><tbody>{qui.filter((p) => p.role !== "proprev").map((p) => { const remplit = remplir.includes(p.role as Role); return (
          <tr key={p.id}><td><b>{p.nom || "à préciser"}</b> <span className="discret">{nomRole(p.role)}</span><br /><span className="discret">{p.email || "e-mail à compléter"}</span>{p.erreur && <><br /><span className="retard">{p.erreur}</span></>}</td>
            <td>{remplit ? p.recu_le ? <span className="pastille ok">répondu le {dateFr(p.recu_le)}</span> : p.envoye_le ? <><span className="pastille info">envoyé le {dateFr(p.envoye_le)}</span>{p.relances > 0 && <span className="discret"> {p.relances} rappel(s)</span>}</> : <span className="pastille">pas encore envoyé</span> : null}</td>
            <td><div className="barre">{remplit && d.statut === "envoye" && !p.recu_le && p.envoye_le && <><CopierLien url={lienDocument(p.jeton)} nom={p.nom ?? ""} /><a className="bouton petit" href={`/document/${p.jeton}`} target="_blank">Remplir sur cet appareil</a><FormEtat className="" action={agir.relancer.bind(null, id, p.id)} bouton="Renvoyer" /></>}
              {remplit && p.recu_le && ["envoye", "a_traiter"].includes(d.statut) && <FormEtat className="" action={agir.rouvrir.bind(null, id, p.id)} bouton="Faire corriger" />}
              {d.statut === "archive" && p.email && <FormEtat className="" action={agir.relancer.bind(null, id, p.id)} bouton="Envoyer le document" />}</div></td></tr>
        ); })}</tbody></table>
        {ouvert && qui.length > 0 && <details style={{ marginTop: 12 }} open={qui.some((p) => !p.email && (p.role !== "entreprise" || !m || remplir.includes("entreprise") || !!m.signent?.includes("entreprise")))}><summary>Corriger les noms et les adresses</summary>
          <FormEtat action={agir.enregistrerPersonnes.bind(null, id)} bouton="Enregistrer">{qui.map((p) => <div key={p.id} className="plein form"><label>{nomRole(p.role)} : prénom et nom<input name={`nom.${p.id}`} defaultValue={p.nom ?? ""} /></label><label>E-mail<input name={`email.${p.id}`} type="email" defaultValue={p.email ?? ""} /></label></div>)}</FormEtat></details>}
      </section>}

      {sg && <section className="panneau"><h2>Signatures</h2><table><tbody>{sg.map((s) => { const expire = s.statut === "en_attente" && new Date(s.expire_le) < new Date(); return (
        <tr key={s.id}><td><b>{s.signataire_nom}</b><br /><span className="discret">{s.signataire_email}</span></td>
          <td><span className={"pastille " + (s.statut === "signe" ? "ok" : expire ? "crit" : s.statut === "en_attente" ? "warn" : "")}>{s.statut === "signe" ? `signé le ${dateHeureFr(s.signe_le)}` : s.statut === "annule" ? "annulé" : expire ? "lien expiré, à renvoyer" : s.statut === "en_attente" ? "à signer" : "attend son tour"}</span></td>
          <td>{s.statut === "en_attente" && d.statut === "en_signature" && <div className="barre">{!expire && <><CopierLien url={lienSignature(s.jeton)} nom={s.signataire_nom} /><a className="bouton petit" href={`/signer/${s.jeton}`} target="_blank">Signer sur cet appareil</a></>}<FormEtat className="" action={agir.relancerSignature.bind(null, id, s.id)} bouton="Renvoyer" /></div>}</td></tr>
      ); })}</tbody></table>
        {d.statut === "en_signature" && <form action={agir.reprendre.bind(null, id)} style={{ marginTop: 12 }}><button className="bouton danger">Annuler la signature et corriger le document</button></form>}</section>}

      {d.pieces_qualiopi.length > 0 && <section className="panneau"><h2>Pièces reçues</h2><ul className="liste">{d.pieces_qualiopi.map((p) => <li key={p.id}><a href={`/qualiopi/${id}/piece/${p.id}`} target="_blank">{p.nom}</a></li>)}</ul></section>}

      {parRemplir && interne && ouvert && <section className="panneau">
        {remplir.length > 1 && attente.length > 0 && <p className="message alerte" style={{ marginBottom: 14 }}>Vous pouvez déjà remplir votre partie. Les réponses attendues apparaîtront dans le PDF.</p>}
        <FormEtat action={agir.enregistrerInterne.bind(null, id)} bouton={interne.recu_le ? "Enregistrer mes corrections" : "Ma partie est complète"} secondaire="Enregistrer et finir plus tard" principal className="docForm" version={interne.updated_at}>
          <ChampsQualiopi sections={sections} role="proprev" r={interne.reponses} />
        </FormEtat></section>}

      {(envois?.length ?? 0) > 0 && <details className="panneau"><summary><b>Mails envoyés ({envois!.length})</b></summary><table><tbody>{envois!.map((e) => <tr key={e.id}><td>{dateHeureFr(e.quand)}</td><td>{e.nom}<br /><span className="discret">{e.destinataire}</span></td><td>{e.sujet}{e.pieces.length > 0 && <><br /><span className="discret">{e.pieces.join(", ")}</span></>}</td></tr>)}</tbody></table></details>}
      {d.statut !== "annule" && <details className="panneau"><summary><b>Classer, archiver une version papier, retirer</b></summary>
        <FormEtat action={agir.classer.bind(null, id)} bouton="Enregistrer le classement"><label className="plein">Titre<input name="titre" defaultValue={d.titre} /></label><label>Indicateurs<input name="indicateurs" defaultValue={d.indicateurs.join(", ")} /><small>{d.indicateurs.map((n) => INDICATEURS[n]).join(" ; ")}</small></label><label>Valable jusqu&apos;au (assurance, attestation)<input name="expire_le" type="date" defaultValue={d.expire_le ?? ""} /></label></FormEtat>
        {m && !d.archive_le && remplissentOuRecoivent(m).length > 0 && <><h3 className="sousTitre">Rempli et signé sur papier ?</h3><FormEtat action={agir.deposerPapier.bind(null, id)} bouton="Archiver cette version"><label className="plein">Scan en PDF, 4 Mo au plus<input name="fichier" type="file" accept="application/pdf" required /></label></FormEtat></>}
        <h3 className="sousTitre">Retirer ce document</h3><FormEtat action={agir.annuler.bind(null, id)} bouton="Retirer" danger><label className="plein">Pourquoi ? *<input name="motif" required /></label></FormEtat>
      </details>}
    </>
  );
}
