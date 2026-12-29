import Link from "next/link";
import { notFound } from "next/navigation";
import TenirSeance from "@/components/TenirSeance";
import { gererSeance } from "@/lib/acces";
import { horaire } from "@/lib/emargement";
import { dateFr } from "@/lib/format";

export default async function SeanceCockpit({ params }: PageProps<"/sessions/[id]/qr/[seance]">) {
  const { id, seance } = await params;
  const g = await gererSeance(seance, null);
  if (!g || g.seance.session_id !== id) notFound();
  return (
    <>
      <div className="entete"><div><div className="surtitre"><Link href={`/sessions/${id}`}>Retour à la session</Link></div><h1>{g.seance.sessions.intitule}</h1><p>{dateFr(g.seance.date)}, {horaire(g.seance)}</p></div>
        {g.seance.cloturee_le && <a className="bouton principal" href={`/sessions/${id}/feuille-signee?du=${g.seance.date}&au=${g.seance.date}`}>Télécharger la feuille signée</a>}</div>
      <TenirSeance seance={seance} />
    </>
  );
}
