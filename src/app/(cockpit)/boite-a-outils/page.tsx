import Link from "next/link";
import { DEMARCHES, PUBLICS, type Demarche } from "@/data/demarches";

export default async function BoiteAOutils({ searchParams }: PageProps<"/boite-a-outils">) {
  const { public: p } = await searchParams;
  const choix = typeof p === "string" && Object.hasOwn(PUBLICS, p) ? p : "";
  const liste = DEMARCHES.filter((d) => !choix || d.publics.includes(choix));
  const familles: { titre: string; aide: string; fiches: Demarche[] }[] = [
    { titre: "Trouver un financement", aide: "Pour former un client ou un apprenant.", fiches: liste.filter((d) => d.famille === "financement") },
    { titre: "Lancer et faire grandir un organisme", aide: "Pour Proprev, OAS ou un organisme que vous accompagnez.", fiches: liste.filter((d) => d.famille === "organisme") },
  ];
  return (
    <>
      <div className="entete">
        <div><div className="surtitre">Outils</div><h1>Boîte à outils</h1></div>
        <p>Choisissez une démarche, lancez-la : le Cockpit crée le dossier et les tâches datées.</p>
      </div>
      <nav className="barre" aria-label="Qui voulez-vous former ?">
        <Link className={"bouton" + (choix ? "" : " principal")} href="/boite-a-outils">Tout voir</Link>
        {Object.entries(PUBLICS).map(([k, l]) => (
          <Link key={k} className={"bouton" + (choix === k ? " principal" : "")} aria-current={choix === k ? "true" : undefined} href={`/boite-a-outils?public=${k}`}>{l}</Link>
        ))}
      </nav>
      {familles.filter((f) => f.fiches.length).map((f) => (
        <section key={f.titre} style={{ display: "grid", gap: 12 }}>
          <div><h2>{f.titre}</h2><p className="discret">{f.aide}</p></div>
          <div className="fiches">
            {f.fiches.map((d) => (
              <Link key={d.code} href={`/boite-a-outils/${d.code}`} className="panneau fiche">
                <b>{d.titre}</b>
                <span>{d.resume}</span>
                <span className="discret">{d.delai}</span>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
