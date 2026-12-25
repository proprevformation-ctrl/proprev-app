import Link from "next/link";
import { redirect } from "next/navigation";
import ChampsAlternance from "@/components/ChampsAlternance";
import FormEtat from "@/components/FormEtat";
import { CHAMPS_CFA } from "@/data/alternance";
import { lireCfa, type Organisme } from "@/lib/alternance/dossier";
import { moi, peutEcrire } from "@/lib/auth";
import { supabaseServeur } from "@/lib/supabase/server";
import { enregistrerCfa } from "../actions";

export default async function IdentiteCfa() {
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) redirect("/");
  const { data } = await (await supabaseServeur()).from("organismes").select("id, nom, siret, nda, uai, adresse, cfa").order("nom");
  const organismes = ((data ?? []) as Organisme[]).sort((a, b) => Number(/proprev/i.test(b.nom)) - Number(/proprev/i.test(a.nom)));
  return (
    <>
      <div className="entete">
        <div><div className="surtitre"><Link href="/alternance">Alternance</Link></div><h1>Identité du CFA</h1></div>
        <p>À remplir une seule fois. Ces informations vont dans le Cerfa, la convention, les certificats et les factures.</p>
      </div>
      {organismes.map((o, i) => {
        const { cfa, manques } = lireCfa(o);
        return (
          <details key={o.id} className="panneau" open={i === 0}>
            <summary><b>{o.nom}</b> <span className={"pastille " + (manques.length ? "warn" : "ok")}>{manques.length ? `${manques.length} à compléter` : "complet"}</span></summary>
            <div style={{ marginTop: 12 }}>
              <FormEtat action={enregistrerCfa.bind(null, o.id)} bouton="Enregistrer" principal version={JSON.stringify(o.cfa)}><ChampsAlternance blocs={CHAMPS_CFA} d={cfa} /></FormEtat>
            </div>
          </details>
        );
      })}
    </>
  );
}
