import Link from "next/link";
import { supabaseServeur } from "@/lib/supabase/server";

export default async function Entreprises({ searchParams }: PageProps<"/entreprises">) {
  const { q } = await searchParams;
  const sb = await supabaseServeur();
  let req = sb.from("entreprises").select("id, nom, opco, compte_opco, dirigeant, apporteur, effectif").order("nom").limit(500);
  if (typeof q === "string" && q.trim()) req = req.or(`nom.ilike.%${q.trim()}%,dirigeant.ilike.%${q.trim()}%,siret.ilike.%${q.trim()}%`);
  const { data } = await req;
  return (
    <>
      <div className="entete">
        <div><div className="surtitre">Clients</div><h1>Entreprises</h1></div>
        <Link className="bouton principal" href="/entreprises/nouvelle">Nouvelle entreprise</Link>
      </div>
      <form className="barre"><input type="search" name="q" placeholder="Rechercher un nom, un dirigeant, un SIRET" defaultValue={typeof q === "string" ? q : ""} /><button className="bouton">Rechercher</button></form>
      <div className="tableau"><table>
        <thead><tr><th>Entreprise</th><th>OPCO</th><th>Compte OPCO</th><th>Dirigeant</th><th>Apporteur</th><th className="n">Effectif</th></tr></thead>
        <tbody>{(data ?? []).map((e) => (
          <tr key={e.id}>
            <td><Link href={`/entreprises/${e.id}`}><b>{e.nom}</b></Link></td>
            <td>{e.opco ?? "—"}</td>
            <td><span className={"pastille " + (e.compte_opco === "Ouvert" ? "ok" : e.compte_opco ? "warn" : "")}>{e.compte_opco ?? "inconnu"}</span></td>
            <td>{e.dirigeant ?? "—"}</td><td>{e.apporteur ?? "—"}</td><td className="n">{e.effectif ?? "—"}</td>
          </tr>
        ))}</tbody>
      </table></div>
      {!data?.length && <p className="vide">Aucune entreprise. Ajoutez-en une ou lancez l&apos;import Excel.</p>}
    </>
  );
}
