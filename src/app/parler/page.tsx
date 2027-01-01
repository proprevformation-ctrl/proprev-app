import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { PUBLIC } from "@/data/registres";
import { ouvertAuPublic } from "@/lib/registres/public";

export const metadata: Metadata = { title: "À qui parler ? · Proprev Formation", description: "Réclamation, médiation, signalement confidentiel." };

export default async function Parler() {
  await connection(); // les responsables peuvent changer : la page ne reste pas en cache
  const ouvert = await ouvertAuPublic();
  return (
    <main style={{ padding: "24px 16px" }}>
      <div className="page" style={{ maxWidth: 720 }}>
        <div><div className="surtitre">Proprev Formation</div><h1>À qui parler ?</h1><p>Une difficulté, un désaccord, une situation grave : choisissez ce qui vous ressemble le plus.</p></div>
        <p className="message erreur"><b>Danger immédiat : appelez le 17 ou le 112.</b> Vous ne pouvez pas parler ? Envoyez un SMS au 114.</p>
        {(["signalement", "reclamation", "mediation"] as const).map((k) => <section key={k} className="panneau" style={{ display: "grid", gap: 10 }}><h2>{PUBLIC[k].titre}</h2><p>{PUBLIC[k].pour}</p>
          {ouvert[k] ? <><div><Link className="bouton principal" href={`/parler/${k}`}>{PUBLIC[k].titre}</Link></div>{ouvert[k].noms.length > 0 && <p className="discret">Traité par {ouvert[k].noms.join(", suppléant : ")}. Personne d&apos;autre dans l&apos;équipe n&apos;y a accès.</p>}</>
            : <p className="discret">Ce formulaire n&apos;est pas encore ouvert. Parlez-en sur place à une personne de confiance de l&apos;équipe.</p>}</section>)}
        <section className="panneau"><h2>En dehors de Proprev Formation</h2><ul className="liste">
          <li>Violences faites aux femmes : 3919</li><li>Cyberharcèlement : 3018</li><li>Défenseur des droits : 09 69 39 00 00, <a href="https://www.defenseurdesdroits.fr" rel="noreferrer">defenseurdesdroits.fr</a></li><li>Droit du travail, inspection du travail : 0 806 000 126</li>
          <li>Désaccord sur un contrat d&apos;apprentissage : le médiateur de l&apos;apprentissage de la chambre consulaire de l&apos;employeur</li></ul></section>
        <p className="discret">Personne ne peut être sanctionné pour avoir subi, refusé ou signalé de bonne foi une violence, un harcèlement ou une discrimination.</p>
      </div>
    </main>
  );
}
