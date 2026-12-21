import Link from "next/link";
import { supabaseServeur } from "@/lib/supabase/server";
import { dateFr, euros, STATUTS_DOSSIER, TYPES_DOSSIER } from "@/lib/format";

const COULEUR: Record<string, string> = { refuse: "crit", annule: "crit", en_analyse: "warn", depose: "warn", a_preparer: "", accorde: "info", realise: "info", facture: "ok", paye: "ok" };

export default async function Dossiers({ searchParams }: PageProps<"/dossiers">) {
  const { statut, q } = await searchParams;
  const sb = await supabaseServeur();
  let req = sb.from("dossiers").select("id, reference, type, financeur, numero_financeur, statut, date_debut, date_fin, montant_accorde, entreprises(nom)").order("date_debut", { ascending: false, nullsFirst: true }).limit(500);
  if (typeof statut === "string" && statut) req = req.eq("statut", statut);
  if (typeof q === "string" && q.trim()) req = req.or(`reference.ilike.%${q.trim()}%,numero_financeur.ilike.%${q.trim()}%,financeur.ilike.%${q.trim()}%`);
  const { data } = await req;
  return (
    <>
      <div className="entete">
        <div><div className="surtitre">Formation</div><h1>Dossiers et financements</h1></div>
        <Link className="bouton principal" href="/dossiers/nouveau">Nouveau dossier</Link>
      </div>
      <form className="barre">
        <input type="search" name="q" placeholder="Référence, n° financeur, financeur" defaultValue={typeof q === "string" ? q : ""} />
        <select name="statut" defaultValue={typeof statut === "string" ? statut : ""} style={{ width: "auto" }}>
          <option value="">Tous les statuts</option>
          {Object.entries(STATUTS_DOSSIER).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <button className="bouton">Filtrer</button>
      </form>
      <div className="tableau"><table>
        <thead><tr><th>Dossier</th><th>Entreprise</th><th>Financement</th><th>Dates</th><th>Statut</th><th className="n">Accordé</th></tr></thead>
        <tbody>{(data ?? []).map((d) => {
          const ent = d.entreprises as unknown as { nom: string } | null;
          return (
            <tr key={d.id}>
              <td><Link href={`/dossiers/${d.id}`}><b>{d.reference || d.numero_financeur || "Sans référence"}</b></Link></td>
              <td>{ent?.nom ?? "—"}</td>
              <td>{TYPES_DOSSIER[d.type]}<br /><span className="discret">{d.financeur ?? ""} {d.numero_financeur ?? ""}</span></td>
              <td>{dateFr(d.date_debut)}<br /><span className="discret">{dateFr(d.date_fin)}</span></td>
              <td><span className={"pastille " + (COULEUR[d.statut] ?? "")}>{STATUTS_DOSSIER[d.statut]}</span></td>
              <td className="n">{euros(d.montant_accorde)}</td>
            </tr>
          );
        })}</tbody>
      </table></div>
      {!data?.length && <p className="vide">Aucun dossier avec ces filtres.</p>}
    </>
  );
}
