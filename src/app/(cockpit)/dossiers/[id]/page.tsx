import Link from "next/link";
import { notFound } from "next/navigation";
import ChampsDossier from "@/components/ChampsDossier";
import { moi } from "@/lib/auth";
import { controlerDossier } from "@/lib/controles";
import { supabaseServeur } from "@/lib/supabase/server";
import { dateFr, euros, STATUTS_DOSSIER, STATUTS_TACHE, TYPES_DOSSIER } from "@/lib/format";
import { ouvrirContrat } from "../../alternance/actions";
import { ouvrirDemande } from "../pdc/actions";
import { ajouterApprenant, ajouterTacheDossier, creerFacture, modifierDossier } from "../actions";

export default async function FicheDossier({ params }: PageProps<"/dossiers/[id]">) {
  const { id } = await params;
  const m = await moi();
  const argent = m.role === "direction" || m.role === "gestion";
  const sb = await supabaseServeur();
  const { data: d } = await sb.from("dossiers").select("*, entreprises(id, nom, effectif), formations(intitule, duree_heures)").eq("id", id).maybeSingle();
  if (!d) notFound();
  const [{ data: liens }, { data: factures }, { data: taches }, { data: entreprises }, { data: organismes }, { data: equipe }, { data: signatures }, { data: formations }, { data: sessions }] = await Promise.all([
    sb.from("dossier_apprenants").select("apprenants(id, nom, prenom, email, etat_dossier)").eq("dossier_id", id),
    argent ? sb.from("factures").select("*").eq("dossier_id", id).order("date_facture") : Promise.resolve({ data: [] as { id: string; numero: string; date_facture: string; montant_ht: number; canal: string; statut: string }[] }),
    sb.from("taches").select("id, titre, echeance, statut").eq("dossier_id", id).order("echeance"),
    sb.from("entreprises").select("id, nom").order("nom").limit(1000),
    sb.from("organismes").select("id, nom").order("nom"),
    sb.from("profils").select("id, nom").eq("actif", true).order("nom"),
    sb.from("signatures").select("id, titre, signataire_nom, statut").eq("dossier_id", id),
    sb.from("formations").select("intitule").order("intitule").limit(1000),
    sb.from("sessions").select("id, intitule").order("date_debut", { ascending: false }).limit(1000),
  ]);
  const alternance = argent && d.type === "alternance";
  const { data: contrat } = alternance ? await sb.from("contrats_alternance").select("id, apprenant_id").eq("dossier_id", id).maybeSingle() : { data: null };
  const pdc = argent && d.type === "pdc", avecDemande = pdc || (argent && d.type === "autofinancement");
  const { data: demande } = avecDemande ? await sb.from("demandes_pdc").select("id").eq("dossier_id", id).maybeSingle() : { data: null };
  const ent = d.entreprises as { id: string; nom: string; effectif: number | null } | null;
  const apprenants = (liens ?? []).map((l) => l.apprenants as unknown as { id: string; nom: string; prenom: string | null; email: string | null; etat_dossier: string });
  const verdicts = controlerDossier(d, { nbApprenants: apprenants.length, effectif: ent?.effectif ?? null, factures: factures ?? [] });
  const montantDefaut = d.montant_accorde ?? d.montant_demande ?? "";
  return (
    <>
      <div className="entete">
        <div>
          <div className="surtitre">{TYPES_DOSSIER[d.type]} · {d.financeur ?? "financeur à préciser"}</div>
          <h1>{d.reference || d.numero_financeur || "Dossier sans référence"}</h1>
          {ent && <p><Link href={`/entreprises/${ent.id}`}>{ent.nom}</Link></p>}
        </div>
        <div className="barre">
          <span className="pastille info">{STATUTS_DOSSIER[d.statut]}</span>
          {contrat && <Link className="bouton principal" href={`/alternance/${contrat.id}`}>Contrat d&apos;apprentissage</Link>}
          {demande && <Link className="bouton principal" href={`/dossiers/pdc/${demande.id}`}>{pdc ? "Demande PDC et convention" : "Contrat et suivi"}</Link>}
          {pdc && !demande && d.statut === "a_preparer" && <form action={ouvrirDemande.bind(null, id)}><button className="bouton principal">Préparer la demande et la convention</button></form>}
          {!demande && <Link className={"bouton" + (contrat || (pdc && d.statut === "a_preparer") ? "" : " principal")} href={`/dossiers/${id}/depot`}>Fiche de dépôt</Link>}
          <Link className="bouton" href={`/mails?dossier=${id}`}>Programmer un mail</Link>
          <Link className="bouton" href={`/signatures?dossier=${id}`}>Faire signer</Link>
        </div>
      </div>

      <section className="panneau">
        <h2>Contrôles avant dépôt et avant facture</h2>
        {verdicts.length ? <div style={{ display: "grid", gap: 8 }}>{verdicts.map((v, i) => (
          <div key={i} className={"message " + (v.niveau === "bloquant" ? "erreur" : "alerte")}><b>{v.niveau === "bloquant" ? "Bloquant" : "Attention"} : {v.titre}.</b> {v.detail}</div>
        ))}</div> : <p className="message ok">Aucune anomalie détectée. Vérifiez aussi les pièces : convention, programme, émargements, attestation.</p>}
      </section>

      {d.notes && (
        <section className="panneau">
          <h2>Notes et pièces à réunir</h2>
          <p style={{ whiteSpace: "pre-wrap" }}>{d.notes}</p>
        </section>
      )}

      <div className="grille2">
        <section className="panneau">
          <h2>Apprenants ({apprenants.length})</h2>
          {apprenants.length ? <table><tbody>{apprenants.map((a) => (
            <tr key={a.id}><td>{a.nom} {a.prenom}<br /><span className="discret">{a.email ?? ""}</span></td><td><span className={"pastille " + (a.etat_dossier === "Complet" ? "ok" : a.etat_dossier === "Rien reçu" ? "crit" : "warn")}>{a.etat_dossier}</span></td>
              {alternance && !contrat && <td><form action={ouvrirContrat.bind(null, id, a.id)}><button className="bouton petit">Ouvrir le contrat d&apos;apprentissage</button></form></td>}</tr>
          ))}</tbody></table> : <p className="vide">Aucun apprenant.</p>}
          <form action={ajouterApprenant.bind(null, id, ent?.id ?? null)} className="form" style={{ marginTop: 12 }}>
            <label>Nom *<input name="nom" required /></label>
            <label>Prénom<input name="prenom" /></label>
            <label>E-mail<input name="email" type="email" /></label>
            <label>Téléphone<input name="telephone" /></label>
            <div className="plein"><button className="bouton">Ajouter l&apos;apprenant</button></div>
          </form>
        </section>
        <section className="panneau">
          <h2>Tâches du dossier</h2>
          {taches?.length ? <table><tbody>{taches.map((t) => (
            <tr key={t.id}><td>{t.titre}</td><td>{dateFr(t.echeance)}</td><td>{STATUTS_TACHE[t.statut]}</td></tr>
          ))}</tbody></table> : <p className="vide">Aucune tâche.</p>}
          <form action={ajouterTacheDossier.bind(null, id)} className="form" style={{ marginTop: 12 }}>
            <label className="plein">Tâche *<input name="titre" required placeholder="ex. Relancer l'OPCO pour l'accord" /></label>
            <label>Échéance<input name="echeance" type="date" /></label>
            <label>Pour<select name="responsable" defaultValue={m.id}>{(equipe ?? []).map((p) => <option key={p.id} value={p.id}>{p.nom}</option>)}</select></label>
            <div className="plein"><button className="bouton">Ajouter la tâche</button></div>
          </form>
          {signatures?.length ? <><h2 style={{ marginTop: 18 }}>Signatures</h2><table><tbody>{signatures.map((s) => (
            <tr key={s.id}><td>{s.titre}</td><td>{s.signataire_nom}</td><td><span className={"pastille " + (s.statut === "signe" ? "ok" : "warn")}>{s.statut.replace("_", " ")}</span></td></tr>
          ))}</tbody></table></> : null}
        </section>
      </div>

      {argent && (
        <section className="panneau">
          <h2>Facturation</h2>
          {factures?.length ? <div className="tableau"><table><thead><tr><th>N°</th><th>Date</th><th>Canal</th><th className="n">Montant HT</th><th>Statut</th></tr></thead><tbody>{factures.map((f) => (
            <tr key={f.id}><td><b>{f.numero}</b></td><td>{dateFr(f.date_facture)}</td><td>{f.canal}</td><td className="n">{euros(f.montant_ht)}</td><td>{f.statut}</td></tr>
          ))}</tbody></table></div> : <p className="vide">Pas encore de facture.</p>}
          <form action={creerFacture.bind(null, id)} className="form" style={{ marginTop: 12 }}>
            <label>Date de la facture<input name="date_facture" type="date" required defaultValue={d.date_fin ?? ""} /></label>
            <label>Montant HT (€)<input name="montant_ht" type="number" step="0.01" min={0} required defaultValue={String(montantDefaut)} /></label>
            <label>Payeur<input name="payeur" defaultValue={d.financeur ?? ent?.nom ?? ""} /></label>
            <label>Canal<select name="canal" defaultValue="opco"><option value="opco">Portail OPCO</option><option value="chorus_pro">Chorus Pro</option><option value="france_travail">France Travail</option><option value="cdc">Caisse des Dépôts (CPF)</option><option value="entreprise">Entreprise</option></select></label>
            <div className="plein"><button className="bouton principal">Enregistrer la facture avec le prochain numéro</button></div>
          </form>
        </section>
      )}

      <details className="panneau">
        <summary><b>Modifier le dossier</b></summary>
        <form action={modifierDossier.bind(null, id)} className="form" style={{ marginTop: 12 }}>
          <ChampsDossier d={d} entreprises={entreprises ?? []} organismes={organismes ?? []} formations={formations ?? []} sessions={sessions ?? []} formation={d.formations} />
          <div className="plein"><p className="discret">Passer le dossier à « Payé » note aussi ses factures émises comme payées.</p><button className="bouton principal">Enregistrer</button></div>
        </form>
      </details>
    </>
  );
}
