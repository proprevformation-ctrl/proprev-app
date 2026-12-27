import Link from "next/link";
import { notFound } from "next/navigation";
import ChampsEntreprise from "@/components/ChampsEntreprise";
import { supabaseServeur } from "@/lib/supabase/server";
import { nomComplet } from "@/lib/emargement";
import { dateFr, euros, STATUTS_DOSSIER, TYPES_DOSSIER } from "@/lib/format";
import BoutonAnnuaire from "../BoutonAnnuaire";
import { ajouterContact, modifierEntreprise } from "../actions";

export default async function FicheEntreprise({ params }: PageProps<"/entreprises/[id]">) {
  const { id } = await params;
  const sb = await supabaseServeur();
  const [{ data: e }, { data: contacts }, { data: dossiers }, { data: affaires }, { data: apprenants }] = await Promise.all([
    sb.from("entreprises").select("*").eq("id", id).maybeSingle(),
    sb.from("contacts").select("*").eq("entreprise_id", id).order("nom"),
    sb.from("dossiers").select("id, reference, type, financeur, statut, date_debut, montant_accorde").eq("entreprise_id", id).order("date_debut", { ascending: false }),
    sb.from("affaires").select("id, titre, etape, montant, prochaine_action, prochaine_date").eq("entreprise_id", id),
    sb.from("apprenants").select("id, nom, prenom, telephone, etat_dossier, session_apprenants(sessions(id, intitule))").eq("entreprise_id", id).order("nom"),
  ]);
  if (!e) notFound();
  return (
    <>
      <div className="entete">
        <div><div className="surtitre">Entreprise</div><h1>{e.nom}</h1></div>
        <div className="barre">
          <Link className="bouton" href={`/affaires?nouvelle=${id}`}>Nouvelle affaire</Link>
          <Link className="bouton principal" href={`/dossiers/nouveau?entreprise=${id}`}>Nouveau dossier</Link>
          <Link className="bouton" href={`/mails?entreprise=${id}`}>Programmer un mail</Link>
        </div>
      </div>
      <div className="grille2">
        <section className="panneau">
          <h2>Dossiers</h2>
          {dossiers?.length ? <table><tbody>{dossiers.map((d) => (
            <tr key={d.id}><td><Link href={`/dossiers/${d.id}`}>{d.reference ?? TYPES_DOSSIER[d.type]}</Link><br /><span className="discret">{d.financeur ?? ""} · début {dateFr(d.date_debut)}</span></td><td>{STATUTS_DOSSIER[d.statut]}</td><td className="n">{euros(d.montant_accorde)}</td></tr>
          ))}</tbody></table> : <p className="vide">Aucun dossier.</p>}
        </section>
        <section className="panneau">
          <h2>Affaires</h2>
          {affaires?.length ? <table><tbody>{affaires.map((a) => (
            <tr key={a.id}><td>{a.titre}<br /><span className="discret">{a.prochaine_action ?? "pas de prochaine action"} · {dateFr(a.prochaine_date)}</span></td><td>{a.etape}</td><td className="n">{euros(a.montant)}</td></tr>
          ))}</tbody></table> : <p className="vide">Aucune affaire.</p>}
        </section>
      </div>
      <section className="panneau">
        <h2>Élèves et salariés formés ({apprenants?.length ?? 0})</h2>
        {apprenants?.length ? <div className="tableau"><table><thead><tr><th>Nom</th><th>Session</th><th>Téléphone</th><th>Dossier</th></tr></thead><tbody>{apprenants.map((a) => (
          <tr key={a.id}><td>{nomComplet(a)}</td>
            <td>{(a.session_apprenants as unknown as { sessions: { id: string; intitule: string } }[]).map(({ sessions: s }) => <div key={s.id}><Link href={`/sessions/${s.id}`}>{s.intitule}</Link></div>)}{!a.session_apprenants.length && "—"}</td>
            <td>{a.telephone ?? "—"}</td><td>{a.etat_dossier}</td></tr>
        ))}</tbody></table></div> : <p className="vide">Aucun élève rattaché à cette société.</p>}
      </section>
      <section className="panneau">
        <h2>Contacts</h2>
        {contacts?.length ? <div className="tableau"><table><thead><tr><th>Nom</th><th>Fonction</th><th>E-mail</th><th>Téléphone</th><th>Prospection</th></tr></thead><tbody>{contacts.map((c) => (
          <tr key={c.id}><td>{c.nom}</td><td>{c.fonction ?? "—"}</td><td>{c.email ?? "—"}</td><td>{c.telephone ?? "—"}</td><td>{c.desinscrit ? <span className="pastille crit">désinscrit</span> : c.consentement_prospection ? <span className="pastille ok">accord</span> : "—"}</td></tr>
        ))}</tbody></table></div> : <p className="vide">Aucun contact.</p>}
        <form action={ajouterContact.bind(null, id)} className="form" style={{ marginTop: 14 }}>
          <label>Nom *<input name="nom" required /></label>
          <label>Fonction<input name="fonction" /></label>
          <label>E-mail<input name="email" type="email" /></label>
          <label>Téléphone<input name="telephone" /></label>
          <label className="plein" style={{ display: "flex", gap: 8, alignItems: "center", color: "var(--ink)" }}><input type="checkbox" name="consentement" style={{ width: "auto" }} /> Accepte de recevoir nos e-mails de prospection</label>
          <div className="plein"><button className="bouton">Ajouter le contact</button></div>
        </form>
      </section>
      <details className="panneau">
        <summary><b>Modifier la fiche</b></summary>
        <BoutonAnnuaire id={id} />
        <form action={modifierEntreprise.bind(null, id)} className="form" style={{ marginTop: 14 }}>
          <ChampsEntreprise e={e} />
          <div className="plein"><button className="bouton principal">Enregistrer</button></div>
        </form>
      </details>
    </>
  );
}
