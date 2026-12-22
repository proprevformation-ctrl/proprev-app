import Link from "next/link";
import { moi, peutEcrire } from "@/lib/auth";
import { aujourdhuiParis } from "@/lib/dates";
import { etatSeance, horaire, LIBELLES_ETAT } from "@/lib/emargement";
import { dateFr } from "@/lib/format";
import { supabaseServeur } from "@/lib/supabase/server";
import { creerSession, modifierOrganisme } from "./actions";

export default async function Sessions({ searchParams }: PageProps<"/sessions">) {
  const { erreur } = await searchParams;
  const m = await moi();
  const sb = await supabaseServeur();
  const jour = aujourdhuiParis();
  const [{ data: sessions }, { data: duJour }, { data: aCloturer }, { data: formateurs }, { data: organismes }] = await Promise.all([
    sb.from("sessions").select("id, intitule, date_debut, date_fin, lieu, distanciel, formateurs(nom), session_apprenants(count)").order("date_debut", { ascending: false }).limit(300),
    sb.from("seances").select("id, session_id, date, debut, fin, cloturee_le, sessions(intitule)").eq("date", jour).order("debut"),
    sb.from("seances").select("id, session_id, date, debut, fin, cloturee_le, sessions(intitule)").lt("date", jour).is("cloturee_le", null).order("date").limit(20),
    sb.from("formateurs").select("id, nom").order("nom"),
    sb.from("organismes").select("id, nom, siret, nda, adresse").order("nom"),
  ]);
  const ligne = (x: { id: string; session_id: string; date: string; debut: string; fin: string; cloturee_le: string | null; sessions: unknown }) => (
    <tr key={x.id}><td>{dateFr(x.date)}, {horaire(x)}</td><td>{(x.sessions as { intitule: string }).intitule}</td><td>{LIBELLES_ETAT[etatSeance(x)]}</td><td><Link className="bouton petit" href={`/sessions/${x.session_id}/qr/${x.id}`}>Ouvrir</Link></td></tr>
  );
  return (
    <>
      <div className="entete"><div><div className="surtitre">Formation</div><h1>Sessions et émargement</h1></div><p>Une demi-journée = une signature par élève et par formateur.</p></div>
      {typeof erreur === "string" && <p className="message erreur">{erreur}</p>}
      <section className="panneau"><h2>Aujourd&apos;hui</h2>{duJour?.length ? <table><tbody>{duJour.map(ligne)}</tbody></table> : <p className="vide">Aucune séance aujourd&apos;hui.</p>}</section>
      {!!aCloturer?.length && <section className="panneau"><h2>Séances passées à clôturer</h2><table><tbody>{aCloturer.map(ligne)}</tbody></table></section>}
      <div className="tableau"><table>
        <thead><tr><th>Session</th><th>Dates</th><th>Formateur</th><th className="n">Apprenants</th></tr></thead>
        <tbody>{(sessions ?? []).map((s) => (
          <tr key={s.id}><td><Link href={`/sessions/${s.id}`}>{s.intitule}</Link><br /><span className="discret">{s.distanciel ? "À distance" : s.lieu}</span></td><td>{dateFr(s.date_debut)} au {dateFr(s.date_fin)}</td>
            <td>{(s.formateurs as unknown as { nom: string } | null)?.nom ?? "—"}</td><td className="n">{(s.session_apprenants as unknown as { count: number }[])[0]?.count ?? 0}</td></tr>
        ))}</tbody>
      </table></div>
      {!sessions?.length && <p className="vide">Aucune session. Créez la première ci-dessous.</p>}
      {peutEcrire(m.role, "tout") && <>
        <form action={creerSession} className="panneau form">
          <h2 className="plein">Nouvelle session</h2>
          <label className="plein">Intitulé exact de la formation (comme sur la convention) *<input name="intitule" required /></label>
          <label>Premier jour *<input name="date_debut" type="date" required /></label>
          <label>Dernier jour *<input name="date_fin" type="date" required /></label>
          <label>Matin, début<input name="matin_debut" type="time" defaultValue="09:00" /></label>
          <label>Matin, fin<input name="matin_fin" type="time" defaultValue="12:30" /></label>
          <label>Après-midi, début<input name="aprem_debut" type="time" defaultValue="13:30" /></label>
          <label>Après-midi, fin<input name="aprem_fin" type="time" defaultValue="17:00" /></label>
          <label>Formateur<select name="formateur_id" defaultValue=""><option value="">À choisir plus tard</option>{(formateurs ?? []).map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}</select></label>
          <label>Organisme<select name="organisme_id" defaultValue={(organismes?.find((x) => /proprev/i.test(x.nom)) ?? organismes?.[0])?.id ?? ""}>{(organismes ?? []).map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}</select></label>
          <label className="plein">Lieu<input name="lieu" /></label>
          <label className="coche plein"><input type="checkbox" name="demande_mail" /> Envoyer la demande de signature par mail au début de chaque demi-journée</label>
          <label className="coche plein"><input type="checkbox" name="distanciel" /> Formation à distance</label>
          <label className="coche plein"><input type="checkbox" name="weekend" /> Inclure les samedis et dimanches</label>
          <div className="plein"><button className="bouton principal">Créer la session et ses demi-journées</button></div>
        </form>
        <details className="panneau"><summary><b>Mentions de l&apos;organisme sur les feuilles (NDA, SIRET, adresse)</b></summary>
          {(organismes ?? []).map((o) => (
            <form key={o.id} action={modifierOrganisme.bind(null, o.id)} className="form" style={{ marginTop: 14 }}>
              <h3 className="plein">{o.nom}</h3>
              <label>N° de déclaration d&apos;activité<input name="nda" defaultValue={o.nda ?? ""} /></label>
              <label>SIRET<input name="siret" defaultValue={o.siret ?? ""} /></label>
              <label className="plein">Adresse<input name="adresse" defaultValue={o.adresse ?? ""} /></label>
              <div className="plein"><button className="bouton">Enregistrer</button></div>
            </form>
          ))}
        </details>
      </>}
    </>
  );
}
