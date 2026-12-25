import Link from "next/link";
import FormEtat from "@/components/FormEtat";
import { moi, peutEcrire } from "@/lib/auth";
import { supabaseServeur } from "@/lib/supabase/server";
import { creerFormation } from "./actions";

export default async function Formations() {
  const m = await moi();
  const { data } = await (await supabaseServeur()).from("formations").select("id, intitule, duree_heures, domaine, objectifs, objectif_pro, contenu, programme").order("intitule").limit(1000);
  return (
    <>
      <div className="entete"><div><div className="surtitre">Formation</div><h1>Formations et programmes</h1></div><p>Chaque formation garde son programme et ses objectifs. Quand vous la choisissez dans une demande PDC, tout est repris et le programme est joint à la convention.</p></div>
      <section className="panneau">
        {data?.length ? <table><thead><tr><th>Formation</th><th>Durée</th><th>Objectifs</th><th>Programme</th></tr></thead><tbody>{data.map((f) => (
          <tr key={f.id}><td><Link href={`/formations/${f.id}`}><b>{f.intitule}</b></Link></td><td>{f.duree_heures ? `${String(f.duree_heures).replace(".", ",")} h` : "—"}</td>
            <td><span className={"pastille " + (f.objectifs && f.objectif_pro && f.domaine ? "ok" : "warn")}>{f.objectifs && f.objectif_pro && f.domaine ? "remplis" : "à compléter"}</span></td>
            <td>{f.programme ? <a href={`/formations/${f.id}/programme`} target="_blank" rel="noopener">Voir le PDF</a> : <span className={"pastille " + (f.contenu ? "ok" : "warn")}>{f.contenu ? "écrit" : "à ajouter"}</span>}</td></tr>
        ))}</tbody></table> : <p className="vide">Aucune formation.</p>}
      </section>
      {peutEcrire(m.role, "tout") && <section className="panneau"><h2>Nouvelle formation</h2><FormEtat action={creerFormation} bouton="Créer"><label className="plein">Intitulé exact<input name="intitule" required maxLength={200} /></label></FormEtat></section>}
    </>
  );
}
