import { Fragment } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import ChampsHoraires from "@/components/ChampsHoraires";
import CopierLien from "@/components/CopierLien";
import { lienEspace } from "@/lib/acces";
import { moi, peutEcrire } from "@/lib/auth";
import { duree } from "@/lib/cours";
import { ajouterJours, aujourdhuiParis } from "@/lib/dates";
import { aConfirmer, estPresent, etatSeance, horaire, LIBELLES_ETAT, nomComplet, type Seance } from "@/lib/emargement";
import { dateFr, dateHeureFr } from "@/lib/format";
import { parSociete } from "@/lib/societes";
import { supabaseServeur } from "@/lib/supabase/server";
import { ajouterPeriode, ajouterSeance, choisirCours, desinscrire, envoyerLiens, inscrire, modifierParticipant, modifierSession, partagerDocument, remplacerLien, retirerCours, supprimerPeriode, supprimerSeance } from "../actions";

type A = { id: string; nom: string; prenom: string | null; email: string | null; telephone: string | null; pieces_manquantes: string | null; entreprise_id: string | null; entreprises: { nom: string } | null };

export default async function FicheSession({ params, searchParams }: PageProps<"/sessions/[id]">) {
  const [{ id }, q] = await Promise.all([params, searchParams]);
  const m = await moi();
  const ecrire = peutEcrire(m.role, "tout");
  const sb = await supabaseServeur();
  const { data: s } = await sb.from("sessions").select("*, formateurs(id, nom, email)").eq("id", id).maybeSingle();
  if (!s) notFound();
  const [{ data: seances }, { data: ins }, { data: docs }, { data: sc }, { data: formateurs }, { data: organismes }, { data: tousCours }, { data: apprenantsTous }, { data: dossiers }, { data: entreprises }] = await Promise.all([
    sb.from("seances").select("id, session_id, date, debut, fin, formateur_id, cloturee_le, cloturee_par, emargements(apprenant_id, formateur_id, annule_le, confirme_le)").eq("session_id", id).order("date").order("debut"),
    sb.from("session_apprenants").select("apprenants(id, nom, prenom, email, telephone, pieces_manquantes, entreprise_id, entreprises(nom))").eq("session_id", id),
    sb.from("documents_session").select("id, type, titre, created_at, depose_par").eq("session_id", id).order("created_at", { ascending: false }),
    sb.from("session_cours").select("cours(id, titre, publie, lecons(id))").eq("session_id", id),
    sb.from("formateurs").select("id, nom").order("nom"),
    sb.from("organismes").select("id, nom").order("nom"),
    sb.from("cours").select("id, titre").order("titre"),
    ecrire ? sb.from("apprenants").select("id, nom, prenom").order("nom").limit(1000) : Promise.resolve({ data: [] as Pick<A, "id" | "nom" | "prenom">[] }),
    ecrire ? sb.from("dossiers").select("id, reference, numero_financeur, entreprises(nom)").order("created_at", { ascending: false }).limit(200) : Promise.resolve({ data: [] as { id: string; reference: string | null; numero_financeur: string | null; entreprises: unknown }[] }),
    ecrire ? sb.from("entreprises").select("id, nom").order("nom").limit(1000) : Promise.resolve({ data: [] as { id: string; nom: string }[] }),
  ]);
  const apprenants = (ins ?? []).map((x) => x.apprenants as unknown as A).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  const societes = parSociete(apprenants);
  const places = apprenants.filter((a) => a.entreprise_id).length;
  const incomplets = apprenants.filter((a) => a.pieces_manquantes).length;
  const cours = (sc ?? []).map((x) => x.cours as unknown as { id: string; titre: string; publie: boolean; lecons: { id: string }[] });
  const lecons = cours.flatMap((c) => c.lecons.map((l) => l.id));
  const ids = apprenants.map((a) => a.id);
  const [{ data: prog }, { data: acces }] = await Promise.all([
    lecons.length && ids.length ? sb.from("progression").select("apprenant_id, lecon_id, termine_le, temps_secondes").in("apprenant_id", ids).in("lecon_id", lecons) : Promise.resolve({ data: [] as { apprenant_id: string; lecon_id: string; termine_le: string | null; temps_secondes: number }[] }),
    ecrire ? sb.from("acces").select("apprenant_id, formateur_id, jeton, envoye_le").is("revoque_le", null).or([ids.length ? `apprenant_id.in.(${ids.join(",")})` : "", s.formateur_id ? `formateur_id.eq.${s.formateur_id}` : ""].filter(Boolean).join(",") || "id.is.null") : Promise.resolve({ data: [] as { apprenant_id: string | null; formateur_id: string | null; jeton: string; envoye_le: string | null }[] }),
  ]);
  const formateur = s.formateurs as unknown as { id: string; nom: string; email: string | null } | null;
  type S = Omit<Seance, "secret"> & { emargements: { apprenant_id: string | null; formateur_id: string | null; annule_le: string | null; confirme_le: string | null }[] };
  const lesSeances = (seances ?? []) as S[];
  const actives = (x: S) => x.emargements.filter((e) => !e.annule_le);
  const passees = lesSeances.filter((x) => etatSeance(x) !== "a_venir");
  // une session longue a des centaines de demi-journées : celles du moment d'abord
  const jour = aujourdhuiParis();
  const proche = (x: S) => lesSeances.length <= 14 || (x.date >= ajouterJours(jour, -7) && x.date <= ajouterJours(jour, 14));
  const proches = lesSeances.filter(proche), autres = lesSeances.filter((x) => !proche(x));
  const ligneSeance = (x: S) => {

    const l = actives(x), etat = etatSeance(x);
    return (
      <tr key={x.id}><td>{dateFr(x.date)}<br /><span className="discret">{horaire(x)}</span></td>
        <td>{l.filter(estPresent).length} présent(s) sur {apprenants.length}{l.some(aConfirmer) && <> <span className="pastille warn">{l.filter(aConfirmer).length} {etat === "close" ? "non confirmé(s)" : "à confirmer"}</span></>}<br /><span className="discret">{l.some((e) => e.formateur_id) ? "formateur signé" : "formateur pas signé"}</span></td>
        <td><span className={"pastille " + (etat === "close" ? "ok" : etat === "passee" ? "warn" : etat === "ouverte" ? "info" : "")}>{LIBELLES_ETAT[etat]}</span></td>
        <td><div className="barre">{m.role !== "commercial" && <Link className="bouton petit" href={`/sessions/${id}/qr/${x.id}`}>{etat === "close" ? "Voir" : "QR code, mail et papier"}</Link>}
          {m.role !== "commercial" && etat === "close" && <a className="bouton petit principal" href={`/sessions/${id}/feuille-signee?du=${x.date}&au=${x.date}`} title="Feuille du jour, avec les signatures des demi-journées clôturées">Télécharger la feuille signée</a>}
          {ecrire && !x.emargements.length && etat !== "close" && <form action={supprimerSeance.bind(null, id, x.id)}><button className="bouton petit danger">Supprimer</button></form>}</div></td></tr>
    );
  };
  const lien = (type: "apprenant" | "formateur", pid: string, nom: string) => {
    const a = acces?.find((x) => x[`${type}_id`] === pid);
    return ecrire && (
      <div className="barre">
        {a && <CopierLien url={lienEspace(a.jeton)} nom={nom} />}
        <form action={envoyerLiens.bind(null, id, { type, id: pid })}><button className="bouton petit">{a?.envoye_le ? "Renvoyer par mail" : "Envoyer par mail"}</button></form>
        {a && <form action={remplacerLien.bind(null, id, { type, id: pid })}><button className="bouton petit" title="L'ancien lien ne marchera plus">Remplacer le lien</button></form>}
        {a?.envoye_le && <span className="discret">envoyé le {dateFr(a.envoye_le)}</span>}
      </div>
    );
  };
  return (
    <>
      <div className="entete">
        <div><div className="surtitre"><Link href="/sessions">Sessions</Link></div><h1>{s.intitule}</h1><p>{dateFr(s.date_debut)} au {dateFr(s.date_fin)} · {s.distanciel ? "à distance" : s.lieu ?? "lieu à préciser"} · {formateur?.nom ?? "formateur à choisir"}</p></div>
        {m.role !== "commercial" && <div className="barre">
          <form action={`/sessions/${id}/feuille`} target="_blank" className="barre">
            <label className="discret">Du <input name="du" type="date" style={{ width: "auto" }} /></label>
            <label className="discret">au <input name="au" type="date" style={{ width: "auto" }} /></label>
            <button className="bouton principal" title="Sans dates : toute la session">Feuille d&apos;émargement (à imprimer ou archiver)</button>
            {lesSeances.some((x) => x.cloturee_le) && <button className="bouton" formAction={`/sessions/${id}/feuille-signee`} title="Une feuille par jour, pour les demi-journées clôturées">Télécharger les feuilles signées</button>}
          </form>
          {ecrire && <Link className="bouton" href={`/sessions/${id}/mails`}>Mails aux candidats</Link>}
          {ecrire && <Link className="bouton" href={`/sessions/${id}/navette`}>Fiche navette</Link>}
          {ecrire && <Link className="bouton" href={`/sessions/${id}/delegues`}>Délégués de classe</Link>}
          {lecons.length > 0 && <a className="bouton" href={`/sessions/${id}/releve`} target="_blank">Relevé en ligne (PDF)</a>}
        </div>}
      </div>
      {typeof q.erreur === "string" && <p className="message erreur">{q.erreur}</p>}
      {typeof q.ok === "string" && <p className="message ok">{q.ok}</p>}
      {!formateur && <p className="message alerte">Choisissez un formateur : sa signature est nécessaire pour clôturer chaque demi-journée.</p>}

      <section className="panneau">
        <h2>Demi-journées ({lesSeances.length})</h2>
        {proches.length > 0 && <table><tbody>{proches.map(ligneSeance)}</tbody></table>}
        {!lesSeances.length && <p className="vide">Aucune demi-journée : créez-les ci-dessous pour pouvoir faire signer.</p>}
        {autres.length > 0 && <details style={{ marginTop: 12 }}><summary>Les autres demi-journées ({autres.length})</summary><table><tbody>{autres.map(ligneSeance)}</tbody></table></details>}
        {ecrire && <details style={{ marginTop: 12 }} open={!lesSeances.length}><summary>Créer ou retirer des demi-journées sur une période</summary>
          <form action={ajouterPeriode.bind(null, id)} className="form" style={{ marginTop: 10 }}>
            <label>Du *<input name="du" type="date" required defaultValue={s.date_debut ?? ""} /></label>
            <label>Au *<input name="au" type="date" required defaultValue={s.date_fin ?? ""} /></label>
            <ChampsHoraires />
            <div className="plein barre"><button className="bouton principal">Créer les demi-journées</button><button className="bouton danger" formAction={supprimerPeriode.bind(null, id)}>Retirer celles de la période (sans signature)</button></div>
          </form></details>}
        {ecrire && <details style={{ marginTop: 12 }}><summary>Ajouter une demi-journée</summary>
          <form action={ajouterSeance.bind(null, id)} className="form" style={{ marginTop: 10 }}>
            <label>Date *<input name="date" type="date" required /></label>
            <label>Formateur<select name="formateur_id" defaultValue=""><option value="">Celui de la session</option>{(formateurs ?? []).map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}</select></label>
            <label>Début *<input name="debut" type="time" required /></label>
            <label>Fin *<input name="fin" type="time" required /></label>
            <div className="plein"><button className="bouton">Ajouter</button></div>
          </form></details>}
      </section>

      <section className="panneau">
        <div className="barre" style={{ justifyContent: "space-between", marginBottom: 12 }}><div><h2>Participants ({apprenants.length})</h2>
          {apprenants.length > 0 && <span className="discret">{places} avec une société · {apprenants.length - places} sans société</span>}
          {ecrire && incomplets > 0 && <><br /><span className="discret">{incomplets} dossier(s) avec des pièces ou informations manquantes</span></>}</div>
          {ecrire && (apprenants.length > 0 || formateur) && <form action={envoyerLiens.bind(null, id, null)}><button className="bouton">Envoyer à tous leur lien personnel</button></form>}</div>
        <table><tbody>
          {formateur && <tr><td><b>{formateur.nom}</b> <span className="pastille info">formateur</span><br /><span className="discret">{formateur.email ?? "sans e-mail"}</span></td><td /><td>{lien("formateur", formateur.id, formateur.nom)}</td></tr>}
          {societes.map((g) => <Fragment key={g.id ?? "sans"}>
          <tr><th colSpan={3} scope="rowgroup">{g.id ? <Link href={`/entreprises/${g.id}`}>{g.nom}</Link> : "Sans société"} ({g.apprenants.length})</th></tr>
          {g.apprenants.map((a) => {
            const presences = passees.filter((x) => actives(x).some((e) => e.apprenant_id === a.id && estPresent(e))).length;
            const p = (prog ?? []).filter((x) => x.apprenant_id === a.id);
            return (
              <tr key={a.id}><td><b>{nomComplet(a)}</b><br /><span className="discret">{a.email ?? "sans e-mail"}{ecrire && <><br />{a.telephone ?? "sans téléphone"}</>}</span>
                {ecrire && a.pieces_manquantes && <p style={{ margin: "6px 0 0" }}><span className="pastille warn">Manque</span> {a.pieces_manquantes}</p>}
                {ecrire && <details style={{ marginTop: 6 }}><summary>Modifier</summary>
                  <form action={modifierParticipant.bind(null, id, a.id)} className="form" style={{ marginTop: 8 }}>
                    <label>Prénom<input name="prenom" defaultValue={a.prenom ?? ""} /></label>
                    <label>Nom *<input name="nom" required defaultValue={a.nom} /></label>
                    <label>E-mail<input name="email" type="email" defaultValue={a.email ?? ""} /></label>
                    <label>Téléphone<input name="telephone" type="tel" defaultValue={a.telephone ?? ""} /></label>
                    <label className="plein">Société<select name="entreprise_id" defaultValue={a.entreprise_id ?? ""}><option value="">Sans société</option>{(entreprises ?? []).map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}</select></label>
                    <label className="plein">Ce qui manque, séparé par des virgules. Videz la case quand tout est reçu.<textarea name="pieces_manquantes" rows={2} defaultValue={a.pieces_manquantes ?? ""} /></label>
                    <div className="plein"><button className="bouton">Enregistrer</button></div>
                  </form></details>}</td>
                <td>{presences} présence(s) sur {passees.length}{lecons.length > 0 && <><br /><span className="discret">{p.filter((x) => x.termine_le).length}/{lecons.length} leçons · {duree(p.reduce((t, x) => t + x.temps_secondes, 0))}</span></>}</td>
                <td>{lien("apprenant", a.id, nomComplet(a))}{ecrire && !presences && <form action={desinscrire.bind(null, id, a.id)} style={{ marginTop: 6 }}><button className="bouton petit danger">Retirer</button></form>}</td></tr>
            );
          })}</Fragment>)}
        </tbody></table>
        {ecrire && <form action={inscrire.bind(null, id)} className="form" style={{ marginTop: 16 }}>
          <h3 className="plein">Inscrire des apprenants</h3>
          <label>Déjà connu<select name="apprenant_id" defaultValue=""><option value="">Choisir</option>{(apprenantsTous ?? []).filter((a) => !ids.includes(a.id)).map((a) => <option key={a.id} value={a.id}>{a.nom} {a.prenom}</option>)}</select></label>
          <label>Tous ceux d&apos;un dossier<select name="dossier_id" defaultValue=""><option value="">Choisir</option>{(dossiers ?? []).map((d) => <option key={d.id} value={d.id}>{d.reference || d.numero_financeur || "Sans référence"}{d.entreprises ? ` · ${(d.entreprises as { nom: string }).nom}` : ""}</option>)}</select></label>
          <label className="plein">Nouveaux, une personne par ligne : Prénom ; Nom ; e-mail<textarea name="liste" placeholder={"Awa ; Diallo ; awa@exemple.fr"} /></label>
          <div className="plein"><button className="bouton principal">Inscrire</button></div>
        </form>}
      </section>

      <div className="grille2">
        <section className="panneau">
          <h2>Cours en ligne</h2>
          {cours.length ? <table><tbody>{cours.map((c) => <tr key={c.id}><td><Link href={`/cours/${c.id}`}>{c.titre}</Link>{!c.publie && <> <span className="pastille warn">brouillon, invisible</span></>}</td><td>{ecrire && <form action={retirerCours.bind(null, id, c.id)}><button className="bouton petit">Retirer</button></form>}</td></tr>)}</tbody></table> : <p className="vide">Aucun cours dans cette session.</p>}
          {ecrire && <form action={choisirCours.bind(null, id)} className="barre" style={{ marginTop: 10 }}><select name="cours_id" aria-label="Cours à ajouter" required defaultValue="" style={{ width: "auto", flex: "1 1 180px" }}><option value="">Choisir un cours</option>{(tousCours ?? []).filter((c) => !cours.some((x) => x.id === c.id)).map((c) => <option key={c.id} value={c.id}>{c.titre}</option>)}</select><button className="bouton">Ajouter</button></form>}
        </section>
        <section className="panneau">
          <h2>Documents</h2>
          {docs?.length ? <table><tbody>{docs.map((d) => <tr key={d.id}><td><a href={`/sessions/${id}/document/${d.id}`} target="_blank">{d.titre}</a><br /><span className="discret">{d.type === "partage" ? "partagé dans les espaces" : "feuille papier"} · {d.depose_par} · {dateHeureFr(d.created_at)}</span></td></tr>)}</tbody></table> : <p className="vide">Aucun document.</p>}
          {ecrire && <form action={partagerDocument.bind(null, id)} className="form" style={{ marginTop: 12 }}><label>Titre *<input name="titre" required placeholder="Programme, règlement intérieur…" /></label><label>PDF, 4 Mo maximum *<input name="fichier" type="file" accept="application/pdf" required /></label><div className="plein"><button className="bouton">Partager avec les participants</button></div></form>}
        </section>
      </div>
      {ecrire && <details className="panneau"><summary><b>Modifier la session</b></summary>
        <form action={modifierSession.bind(null, id)} className="form" style={{ marginTop: 12 }}>
          <label className="plein">Intitulé *<input name="intitule" required defaultValue={s.intitule} /></label>
          <label>Formateur<select name="formateur_id" defaultValue={s.formateur_id ?? ""}><option value="">À choisir</option>{(formateurs ?? []).map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}</select></label>
          <label>Organisme<select name="organisme_id" defaultValue={s.organisme_id ?? ""}><option value="">À choisir</option>{(organismes ?? []).map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}</select></label>
          <label className="plein">Lieu<input name="lieu" defaultValue={s.lieu ?? ""} /></label>
          <label className="coche plein"><input type="checkbox" name="demande_mail" defaultChecked={s.demande_mail} /> Envoyer la demande de signature par mail au début de chaque demi-journée</label>
          <label className="coche plein"><input type="checkbox" name="distanciel" defaultChecked={s.distanciel} /> Formation à distance</label>
          <div className="plein"><button className="bouton principal">Enregistrer</button></div>
        </form></details>}
    </>
  );
}
