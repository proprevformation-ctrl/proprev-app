import { redirect } from "next/navigation";
import { moi, peutEcrire } from "@/lib/auth";
import { FEUILLES } from "@/lib/import";
import FormImport from "./FormImport";

export const maxDuration = 60;

export default async function Import() {
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) redirect("/");
  return (
    <>
      <div className="entete">
        <div><div className="surtitre">Outils</div><h1>Importer des données</h1></div>
        <p>Crée ce qui manque et complète les cases vides. Une valeur déjà saisie n&apos;est jamais écrasée.</p>
      </div>
      <FormImport />
      <details className="panneau">
        <summary><b>Feuilles et colonnes reconnues</b></summary>
        <table style={{ marginTop: 12 }}><tbody>{FEUILLES.map((f) => (
          <tr key={f.feuille}><td><b>{f.feuille}</b></td><td>{[...Object.keys(f.colonnes), ...(f.table === "apprenants" ? ["dossier (références séparées par ;)"] : [])].join(", ")}</td></tr>
        ))}</tbody></table>
      </details>
    </>
  );
}
