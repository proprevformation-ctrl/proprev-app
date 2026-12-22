import Link from "next/link";
import { notFound } from "next/navigation";
import Copier from "@/components/Copier";
import { DEMARCHES } from "@/data/demarches";
import { opco } from "@/data/opco";
import { moi } from "@/lib/auth";
import { aujourdhuiParis } from "@/lib/dates";
import { manquesDepot } from "@/lib/depot";
import { dateFr, TYPES_DOSSIER } from "@/lib/format";
import { supabaseServeur } from "@/lib/supabase/server";
import { marquerDepose } from "../../actions";

/** Tout ce qu'il faut recopier sur l'espace du financeur, dans une seule page. */
export default async function FicheDepot({ params }: PageProps<"/dossiers/[id]/depot">) {
  const { id } = await params;
  const m = await moi();
  const sb = await supabaseServeur();
  const { data: d } = await sb.from("dossiers")
    .select("*, entreprises(nom, siret, adresse, effectif, dirigeant, idcc, opco, compte_opco), formations(intitule, duree_heures, code_certification), organismes(nom, siret, nda, qualiopi), dossier_apprenants(apprenants(nom, prenom, email, telephone))")
    .eq("id", id).maybeSingle();
  if (!d) notFound();
  const e = d.entreprises, f = d.formations, o = d.organismes;
  const { client, interne } = manquesDepot(d);
  const manques = [...client, ...interne];
  const cible = opco(e?.opco) ?? opco(d.financeur);
  // un type partagé par plusieurs démarches (ex. FAF) ne permet pas de savoir quelles pièces montrer
  const possibles = DEMARCHES.filter((x) => x.typeDossier === d.type);
  const demarche = possibles.length === 1 ? possibles[0] : undefined;
  const groupes: [string, [string, string | number | null | undefined][]][] = [
    ["Entreprise", [["Nom", e?.nom], ["SIRET", e?.siret], ["Adresse", e?.adresse], ["Effectif", e?.effectif], ["Convention collective (IDCC)", e?.idcc], ["Dirigeant", e?.dirigeant]]],
    ["Formation", [["Intitulé", f?.intitule], ["Certification", f?.code_certification], ["Durée (heures)", f?.duree_heures], ["Premier jour", d.date_debut && dateFr(d.date_debut)], ["Dernier jour", d.date_fin && dateFr(d.date_fin)], ["Montant demandé (€ HT)", d.montant_demande != null ? String(d.montant_demande).replace(".", ",") : null]]],
    ["Organisme de formation", [["Nom", o?.nom], ["SIRET", o?.siret], ["N° de déclaration d'activité", o?.nda], ["Certificat Qualiopi", o?.qualiopi]]],
    ...(d.dossier_apprenants as { apprenants: { nom: string; prenom: string | null; email: string | null; telephone: string | null } | null }[]).flatMap(({ apprenants: a }, i) =>
      a ? [[`Participant ${i + 1}`, [["Nom", a.nom], ["Prénom", a.prenom], ["E-mail", a.email], ["Téléphone", a.telephone]]] as [string, [string, string | null][]]] : []),
  ];
  return (
    <>
      <div className="entete">
        <div><div className="surtitre">{TYPES_DOSSIER[d.type]} · {d.financeur ?? "financeur à préciser"}</div><h1>Fiche de dépôt</h1>
          <p><Link href={`/dossiers/${id}`}>{d.reference || d.numero_financeur || "Dossier sans référence"}{e ? `, ${e.nom}` : ""}</Link></p></div>
        <p>Copiez chaque ligne sur l&apos;espace du financeur, puis notez le dépôt en bas de page.</p>
      </div>
      {manques.length ? <p className="message alerte"><b>Il manque :</b> {manques.join(", ")}.</p> : <p className="message ok">Toutes les informations principales sont là.</p>}
      {cible && <p>
        <a className="bouton" href={cible.espace ?? cible.site} target="_blank" rel="noreferrer">Ouvrir {cible.nom}</a>{" "}
        {e && e.compte_opco !== "Ouvert" && <span className="discret">Compte OPCO de l&apos;entreprise : {e.compte_opco ?? "inconnu"}. À confirmer avant de déposer.</span>}
      </p>}
      <div className="grille2">
        {groupes.map(([titre, lignes]) => (
          <section key={titre} className="panneau">
            <h2>{titre}</h2>
            <table><tbody>{lignes.map(([l, v]) => (
              <tr key={l}><td className="discret">{l}</td><td>{v ?? <span className="discret">non renseigné</span>}</td><td className="n">{v != null && <Copier texte={String(v)} nom={l} />}</td></tr>
            ))}</tbody></table>
          </section>
        ))}
        {demarche && <section className="panneau">
          <h2>Pièces à joindre</h2>
          <ul className="liste">{demarche.pieces.map((p) => <li key={p}>{p}</li>)}</ul>
          <p style={{ marginTop: 10 }}><Link href={`/boite-a-outils/${demarche.code}`}>Règles et délais</Link></p>
        </section>}
      </div>
      {d.statut === "a_preparer" && (m.role === "direction" || m.role === "gestion") && (
        <form action={marquerDepose.bind(null, id)} className="panneau form">
          <h2 className="plein">C&apos;est déposé ?</h2>
          <label>N° donné par le financeur<input name="numero_financeur" defaultValue={d.numero_financeur ?? ""} /></label>
          <label>Date du dépôt<input name="date_depot" type="date" required defaultValue={aujourdhuiParis()} /></label>
          <div className="plein"><button className="bouton principal">Noter le dépôt</button></div>
        </form>
      )}
    </>
  );
}
