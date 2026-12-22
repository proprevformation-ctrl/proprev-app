import Link from "next/link";
import { demarche } from "@/data/demarches";
import veille from "@/data/veille.json";
import { dateFr } from "@/lib/format";

export default function Veille() {
  const actus = [...veille.actualites].sort((a, b) => b.date.localeCompare(a.date));
  return (
    <>
      <div className="entete">
        <div><div className="surtitre">Outils</div><h1>Veille réglementaire</h1></div>
        <p>Ce qui change dans la formation, et ce que vous devez faire. Dernière vérification : {dateFr(veille.derniereVeille)}.</p>
      </div>
      {actus.map((a) => (
        <article key={a.date + a.titre} className="panneau" style={{ display: "grid", gap: 8 }}>
          <div className="barre">
            <span className="discret">{dateFr(a.date)}</span>
            <span className={"pastille " + (a.statut === "en_vigueur" ? "ok" : "warn")}>{a.statut === "en_vigueur" ? "En vigueur" : "À suivre"}</span>
          </div>
          <h2>{a.titre}</h2>
          <p>{a.resume}</p>
          <p><b>À faire :</b> {a.action}</p>
          <p className="discret">
            <a href={a.source.url} target="_blank" rel="noreferrer">Source : {a.source.nom}</a>
            {a.demarches.map((c) => { const d = demarche(c); return d && <span key={c}> · <Link href={`/boite-a-outils/${c}`}>{d.titre}</Link></span>; })}
          </p>
        </article>
      ))}
    </>
  );
}
