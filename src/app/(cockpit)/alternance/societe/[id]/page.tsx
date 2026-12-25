import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import Copier from "@/components/Copier";
import { limiteDepot } from "@/lib/alternance/calculs";
import { controlerContrat } from "@/lib/alternance/controles";
import { etape, lireCfa, nomApprenti } from "@/lib/alternance/dossier";
import { moi, peutEcrire } from "@/lib/auth";
import { aujourdhuiParis } from "@/lib/dates";
import { dateFr } from "@/lib/format";
import { supabaseServeur } from "@/lib/supabase/server";
import { ficheDemande, lireSociete } from "../lire";

export const metadata = { title: "Demande d'apprentissage · Cockpit Proprev" };

export default async function DemandeSociete({ params }: PageProps<"/alternance/societe/[id]">) {
  const { id } = await params, m = await moi();
  if (!peutEcrire(m.role, "tout")) redirect("/");
  const x = await lireSociete(await supabaseServeur(), id);
  if (!x) notFound();
  const { societe, contrats } = x, jour = aujourdhuiParis(), n = contrats.length;
  return (
    <>
      <div className="entete">
        <div><div className="surtitre"><Link href="/alternance">Alternance</Link> · Demande de contrat d&apos;apprentissage</div><h1>{societe.nom}</h1><p>{n} alternant{n > 1 ? "s" : ""}. L&apos;employeur et la formation se remplissent une seule fois, chez l&apos;un des alternants.</p></div>
        <div className="barre">
          <Link className="bouton" href={`/dossiers/nouveau?type=alternance&entreprise=${id}`}>Ajouter un alternant</Link>
          {n > 0 && <a className="bouton principal" href={`/alternance/societe/${id}/pdf`} target="_blank" rel="noopener">Fiches de demande (PDF)</a>}
        </div>
      </div>
      {n ? <div className="tableau"><table>
        <thead><tr><th>Alternant</th><th>Contrat</th><th>Étape</th><th>À faire</th></tr></thead>
        <tbody>{contrats.map((c) => {
          const { cfa, manques } = lireCfa(c.dossiers.organismes), depose = c.dossiers.statut !== "a_preparer";
          const bloquants = depose ? [] : controlerContrat(c, cfa, manques, jour, false).filter((v) => v.niveau === "bloquant");
          const e = etape(c, jour, c.contrat.debut ? limiteDepot(c.contrat.debut) : null, !bloquants.length);
          return (
            <tr key={c.id}>
              <td><Link href={`/alternance/${c.id}`}><b>{nomApprenti(c.apprenti)}</b></Link><br /><span className="discret">{c.contrat.venu_par ? `Venu par ${c.contrat.venu_par}` : c.formation.intitule}</span></td>
              <td>{dateFr(c.contrat.debut)}<br /><span className="discret">au {dateFr(c.contrat.fin)}</span></td>
              <td><span className={"pastille " + (e.urgent ? "crit" : "info")}>{e.nom}</span></td>
              <td className={e.urgent ? "retard" : ""}>{e.action}{bloquants.length > 0 && <><br /><span className="discret">{bloquants.slice(0, 4).map((v) => v.titre).join(", ")}</span></>}</td>
            </tr>
          );
        })}</tbody>
      </table></div> : <p className="vide">Aucun contrat en cours pour cette société.</p>}
      {contrats.map((c, i) => {
        const f = ficheDemande(c);
        return (
          <details key={c.id} className="panneau" open={n === 1}>
            <summary><b>Fiche {i + 1} / {n} : {f.nom}</b> <span className="discret">à recopier sur l&apos;espace de {c.dossiers.financeur ?? "l'OPCO"}</span></summary>
            {f.rubriques.map((r) => (
              <div key={r.titre} style={{ marginTop: 14 }}>
                <h3 className="sousTitre">{r.titre}</h3>
                <table><tbody>{r.lignes.map(([l, v]) => <tr key={l}><td className="discret" style={{ width: "34%" }}>{l}</td><td>{v || <span className="retard">à compléter</span>}</td><td className="n">{v && <Copier texte={v} nom={l} />}</td></tr>)}</tbody></table>
              </div>
            ))}
          </details>
        );
      })}
    </>
  );
}
