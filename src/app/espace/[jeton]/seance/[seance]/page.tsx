import Link from "next/link";
import { notFound } from "next/navigation";
import TenirSeance from "@/components/TenirSeance";
import { gererSeance } from "@/lib/acces";
import { horaire } from "@/lib/emargement";
import { dateFr } from "@/lib/format";

export default async function SeanceFormateur({ params }: PageProps<"/espace/[jeton]/seance/[seance]">) {
  const { jeton, seance } = await params;
  const g = await gererSeance(seance, jeton);
  if (!g) notFound();
  return (
    <>
      <div><div className="surtitre"><Link href={`/espace/${jeton}`}>Mon espace</Link></div><h1>{g.seance.sessions.intitule}</h1><p className="discret">{dateFr(g.seance.date)}, {horaire(g.seance)}</p></div>
      <TenirSeance seance={seance} jeton={jeton} />
    </>
  );
}
