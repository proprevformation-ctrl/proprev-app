import Link from "next/link";
import { redirect } from "next/navigation";
import { limiteDepot } from "@/lib/alternance/calculs";
import { controlerContrat } from "@/lib/alternance/controles";
import { COLONNES, etape, lireCfa, nomApprenti, type Ligne } from "@/lib/alternance/dossier";
import { moi, peutEcrire } from "@/lib/auth";
import { ajouterJours, aujourdhuiParis } from "@/lib/dates";
import { dateFr, euros } from "@/lib/format";
import { supabaseServeur } from "@/lib/supabase/server";

export const metadata = { title: "Alternance · Cockpit Proprev" };

export default async function Alternance() {
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) redirect("/");
  const sb = await supabaseServeur();
  const { data, error } = await sb.from("contrats_alternance").select(COLONNES).order("created_at", { ascending: false }).limit(500);
  if (error) throw new Error(error.message);
  const jour = aujourdhuiParis(), contrats = (data ?? []) as unknown as Ligne[];
  const lignes = contrats.map((c) => {
    const { cfa, manques } = lireCfa(c.dossiers.organismes);
    const pret = c.dossiers.statut !== "a_preparer" || !controlerContrat(c, cfa, manques, jour, false).some((v) => v.niveau === "bloquant");
    return { c, e: etape(c, jour, c.contrat.debut ? limiteDepot(c.contrat.debut) : null, pret) };
  }).sort((a, b) => Number(b.e.urgent) - Number(a.e.urgent) || a.e.n - b.e.n);
  const actives = contrats.filter((c) => !["annule", "refuse"].includes(c.dossiers.statut));
  const echeances = actives.flatMap((c) => c.echeances_alternance.map((x) => ({ ...x, c }))).sort((a, b) => a.exigible_le.localeCompare(b.exigible_le));
  const aFacturer = echeances.filter((x) => !x.facture_id && x.exigible_le <= jour);
  const total = (l: { montant: number }[]) => l.reduce((t, x) => t + Number(x.montant), 0);
  const attendues = echeances.filter((x) => x.factures?.statut === "emise"), aVenir = echeances.filter((x) => !x.facture_id && x.exigible_le > jour);
  const aDeposer = lignes.filter((l) => l.c.dossiers.statut === "a_preparer");
  return (
    <>
      <div className="entete">
        <div><div className="surtitre">Formation</div><h1>Alternance</h1></div>
        <p>Du questionnaire à la dernière facture : chaque contrat d&apos;apprentissage affiche ce qu&apos;il faut faire maintenant. <Link href="/alternance/cfa">Identité du CFA</Link></p>
        <div className="barre"><Link className="bouton principal" href="/dossiers/nouveau?type=alternance">Nouvelle demande</Link></div>
      </div>
      <div className="kpis">
        <div className={"kpi " + (aDeposer.some((l) => l.e.urgent) ? "crit" : "")}><b>{aDeposer.length}</b><span>contrats à déposer, dont {aDeposer.filter((l) => l.e.urgent).length} en urgence</span></div>
        <div className={"kpi " + (aFacturer.length ? "warn" : "ok")}><b>{euros(total(aFacturer))}</b><span>à facturer maintenant ({aFacturer.length})</span></div>
        <div className="kpi"><b>{euros(total(attendues))}</b><span>facturés, paiement attendu</span></div>
        <div className="kpi"><b>{euros(total(aVenir))}</b><span>échéances à venir</span></div>
      </div>

      {aFacturer.length > 0 && <section className="panneau">
        <h2>À facturer maintenant</h2>
        <div className="tableau"><table>
          <thead><tr><th>Apprenti</th><th>Échéance</th><th>Payeur</th><th>Depuis le</th><th className="n">Montant</th></tr></thead>
          <tbody>{aFacturer.map((x) => (
            <tr key={x.id}><td><Link href={`/alternance/${x.c.id}#facturation`}>{nomApprenti(x.c.apprenti)}</Link></td><td>{x.libelle}</td><td>{x.type === "employeur" ? x.c.employeur.denomination : x.c.dossiers.financeur}</td>
              <td className={x.exigible_le < ajouterJours(jour, -30) ? "retard" : ""}>{dateFr(x.exigible_le)}</td><td className="n">{euros(x.montant)}</td></tr>
          ))}</tbody>
        </table></div>
      </section>}

      {lignes.length ? <div className="tableau"><table>
        <thead><tr><th>Apprenti</th><th>Entreprise</th><th>Contrat</th><th>Étape</th><th>À faire</th></tr></thead>
        <tbody>{lignes.map(({ c, e }) => (
          <tr key={c.id}>
            <td><Link href={`/alternance/${c.id}`}><b>{nomApprenti(c.apprenti)}</b></Link><br /><span className="discret">{c.formation.intitule}</span></td>
            <td>{c.dossiers.entreprise_id ? <Link href={`/alternance/societe/${c.dossiers.entreprise_id}`}>{c.employeur.denomination ?? "Société"}</Link> : c.employeur.denomination ?? "À préciser"}<br /><span className="discret">{c.dossiers.financeur ?? "OPCO à préciser"}</span></td>
            <td>{dateFr(c.contrat.debut)}<br /><span className="discret">au {dateFr(c.rupture_le ?? c.contrat.fin)}{c.rupture_le ? ", rompu" : ""}</span></td>
            <td><span className={"pastille " + (e.n === 6 ? "ok" : e.urgent ? "crit" : "info")}>{e.nom}</span></td>
            <td className={e.urgent ? "retard" : ""}>{e.action}</td>
          </tr>
        ))}</tbody>
      </table></div> : <p className="vide">Aucun contrat pour le moment. Commencez par « Nouvelle demande », ou ouvrez-le depuis un dossier d&apos;apprentissage.</p>}
    </>
  );
}
