import Link from "next/link";
import { OPCOS, TROUVER_OPCO } from "@/data/opco";
import { moi } from "@/lib/auth";
import { dateFr } from "@/lib/format";
import { supabaseServeur } from "@/lib/supabase/server";
import { modifierOrganisme, reglerAccesOpco } from "../actions";

const ETATS = { a_ouvrir: "À ouvrir", en_cours: "Demande en cours", ouvert: "Ouvert" };

export default async function AccesOpco() {
  const m = await moi();
  const peut = m.role === "direction" || m.role === "gestion";
  const sb = await supabaseServeur();
  const [{ data: acces }, { data: clients }, { data: organismes }] = await Promise.all([
    sb.from("acces_opco").select("opco, statut, note, modifie_le"),
    sb.from("entreprises").select("id, nom, opco").eq("compte_opco", "À ouvrir").order("nom").limit(200),
    sb.from("organismes").select("id, nom, siret, nda, qualiopi").order("nom"),
  ]);
  return (
    <>
      <div className="entete">
        <div><div className="surtitre"><Link href="/equipe-ia">Équipe IA</Link></div><h1>Comptes OPCO</h1></div>
        <p>Où en sont les accès de Proprev. L&apos;agent relance après 10 jours d&apos;attente. N&apos;écrivez jamais de mot de passe ici.</p>
      </div>
      <div className="tableau"><table>
        <thead><tr><th>OPCO</th><th>Accès de Proprev</th><th>Mis à jour</th></tr></thead>
        <tbody>{OPCOS.map((o) => {
          const a = acces?.find((x) => x.opco === o.nom);
          return (
            <tr key={o.nom}>
              <td><a href={o.espace ?? o.site} target="_blank" rel="noreferrer">{o.nom}</a></td>
              <td>{peut ? (
                <form action={reglerAccesOpco.bind(null, o.nom)} className="barre">
                  <select name="statut" aria-label={`Accès ${o.nom}`} defaultValue={a?.statut ?? ""} required style={{ width: "auto" }}>
                    <option value="" disabled>Inconnu</option>{Object.entries(ETATS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                  <input name="note" aria-label={`Note ${o.nom}`} placeholder="Note (ex. qui a l'accès)" defaultValue={a?.note ?? ""} style={{ width: "auto", flex: "1 1 160px" }} />
                  <button className="bouton petit">OK</button>
                </form>
              ) : ETATS[a?.statut as keyof typeof ETATS] ?? "Inconnu"}</td>
              <td>{dateFr(a?.modifie_le)}</td>
            </tr>
          );
        })}</tbody>
      </table></div>
      {peut && organismes?.map((o) => (
        <form key={o.id} action={modifierOrganisme.bind(null, o.id)} className="panneau form">
          <h2 className="plein">{o.nom} : informations recopiées dans chaque fiche de dépôt</h2>
          <label>SIRET<input name="siret" defaultValue={o.siret ?? ""} inputMode="numeric" /></label>
          <label>N° de déclaration d&apos;activité (NDA)<input name="nda" defaultValue={o.nda ?? ""} /></label>
          <label>Certificat Qualiopi<input name="qualiopi" defaultValue={o.qualiopi ?? ""} /></label>
          <div className="plein"><button className="bouton">Enregistrer</button></div>
        </form>
      ))}
      <section className="panneau">
        <h2>Clients dont le compte est à ouvrir</h2>
        {clients?.length ? <table><tbody>{clients.map((c) => <tr key={c.id}><td><Link href={`/entreprises/${c.id}`}>{c.nom}</Link></td><td>{c.opco ?? "OPCO à trouver"}</td></tr>)}</tbody></table> : <p className="vide">Aucun compte noté « À ouvrir ».</p>}
        <p style={{ marginTop: 10 }}><a href={TROUVER_OPCO} target="_blank" rel="noreferrer">Trouver l&apos;OPCO d&apos;une entreprise avec son SIRET</a></p>
      </section>
    </>
  );
}
