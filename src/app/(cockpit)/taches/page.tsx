import Link from "next/link";
import { moi } from "@/lib/auth";
import { supabaseServeur } from "@/lib/supabase/server";
import { dateFr, joursAvant, STATUTS_TACHE } from "@/lib/format";
import { changerStatutTache, creerTache } from "./actions";

export default async function Taches({ searchParams }: PageProps<"/taches">) {
  const { qui, voir } = await searchParams;
  const m = await moi();
  const sb = await supabaseServeur();
  const [{ data: equipe }, { data: taches }] = await Promise.all([
    sb.from("profils").select("id, nom").eq("actif", true).order("nom"),
    (() => {
      let r = sb.from("taches").select("id, titre, echeance, priorite, statut, responsable, dossier_id").order("priorite").order("echeance", { nullsFirst: false }).limit(500);
      if (voir !== "faites") r = r.neq("statut", "fait"); else r = r.eq("statut", "fait");
      if (typeof qui === "string" && qui) r = r.eq("responsable", qui);
      return r;
    })(),
  ]);
  const nom = (id: string | null) => equipe?.find((p) => p.id === id)?.nom ?? "—";
  return (
    <>
      <div className="entete">
        <div><div className="surtitre">Formation</div><h1>Tâches</h1></div>
        <p>Une tâche = une personne, une date, un résultat attendu.</p>
      </div>
      <form className="barre">
        <select name="qui" defaultValue={typeof qui === "string" ? qui : ""} style={{ width: "auto" }}>
          <option value="">Toute l&apos;équipe</option>
          {(equipe ?? []).map((p) => <option key={p.id} value={p.id}>{p.nom}</option>)}
        </select>
        <select name="voir" defaultValue={typeof voir === "string" ? voir : ""} style={{ width: "auto" }}><option value="">Ouvertes</option><option value="faites">Faites</option></select>
        <button className="bouton">Filtrer</button>
        <Link className="bouton" href={`/taches?qui=${m.id}`}>Mes tâches</Link>
      </form>
      <form action={creerTache} className="panneau form">
        <label className="plein">Nouvelle tâche *<input name="titre" required /></label>
        <label>Échéance<input name="echeance" type="date" /></label>
        <label>Pour<select name="responsable" defaultValue={m.id}>{(equipe ?? []).map((p) => <option key={p.id} value={p.id}>{p.nom}</option>)}</select></label>
        <label>Priorité<select name="priorite" defaultValue="2"><option value="1">Haute</option><option value="2">Normale</option><option value="3">Basse</option></select></label>
        <div><button className="bouton principal" style={{ marginTop: 20 }}>Ajouter</button></div>
      </form>
      <div className="tableau"><table>
        <thead><tr><th>Tâche</th><th>Échéance</th><th>Pour</th><th>Statut</th></tr></thead>
        <tbody>{(taches ?? []).map((t) => {
          const j = joursAvant(t.echeance);
          return (
            <tr key={t.id}>
              <td>{t.priorite === 1 && <span className="pastille crit">haute</span>} {t.titre}{t.dossier_id && <><br /><Link className="discret" href={`/dossiers/${t.dossier_id}`}>voir le dossier</Link></>}</td>
              <td className={t.statut !== "fait" && j !== null && j < 0 ? "retard" : j !== null && j <= 2 ? "bientot" : ""}>{dateFr(t.echeance)}</td>
              <td>{nom(t.responsable)}</td>
              <td>
                <form action={changerStatutTache.bind(null, t.id)} className="barre">
                  <select name="statut" defaultValue={t.statut} style={{ width: "auto" }}>{Object.entries(STATUTS_TACHE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                  <select name="responsable" defaultValue={t.responsable ?? ""} style={{ width: "auto" }}>{(equipe ?? []).map((p) => <option key={p.id} value={p.id}>{p.nom}</option>)}</select>
                  <button className="bouton petit">OK</button>
                </form>
              </td>
            </tr>
          );
        })}</tbody>
      </table></div>
      {!taches?.length && <p className="vide">Aucune tâche.</p>}
    </>
  );
}
