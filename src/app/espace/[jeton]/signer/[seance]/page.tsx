import Link from "next/link";
import { notFound } from "next/navigation";
import Emarger from "@/components/Emarger";
import { lireAcces, lireSeance } from "@/lib/acces";
import { cleEmargement, emargementsSeance, etatSeance, horaire, personnesSeance } from "@/lib/emargement";
import { dateFr } from "@/lib/format";
import { supabaseAdmin } from "@/lib/supabase/admin";

export default async function SignerSeance({ params }: PageProps<"/espace/[jeton]/signer/[seance]">) {
  const { jeton, seance } = await params;
  const [a, s] = await Promise.all([lireAcces(jeton), lireSeance(seance)]);
  if (!a || !s) notFound();
  const admin = supabaseAdmin();
  const [{ toutes }, signes] = await Promise.all([personnesSeance(admin, s), emargementsSeance(admin, s.id)]);
  const p = toutes.find((x) => x.id === a.id && x.role === a.type);
  if (!p) notFound();
  const etat = etatSeance(s);
  const espace = `/espace/${jeton}`, seanceFormateur = a.type === "formateur" ? `${espace}/seance/${s.id}` : null;
  return (
    <>
      <div><div className="surtitre">Signer ma présence</div><h1>{s.sessions.intitule}</h1><p className="discret">{dateFr(s.date)}, {horaire(s)}</p></div>
      {signes.some((e) => cleEmargement(e) === p.cle) ? <p className="message ok">Vous avez déjà signé cette demi-journée.</p>
        : etat === "ouverte" ? <Emarger seance={s.id} jeton={jeton} personnes={[p]} retour={seanceFormateur ?? espace} libelleRetour={seanceFormateur ? "Confirmer les élèves présents" : undefined} />
        : <p className="message alerte">{etat === "a_venir" ? "La signature ouvre 30 minutes avant le début." : "La signature de cette demi-journée est fermée. Prévenez votre formateur."}</p>}
      {seanceFormateur && etat !== "a_venir" && <p><Link className="bouton" href={seanceFormateur}>Voir la liste et confirmer les présents</Link></p>}
      <p><Link href={espace}>Voir mon espace</Link></p>
    </>
  );
}
