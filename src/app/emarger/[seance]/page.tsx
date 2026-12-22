import Emarger from "@/components/Emarger";
import { lireSeance } from "@/lib/acces";
import { cleEmargement, codeQrValide, creerPasse, emargementsSeance, etatSeance, horaire, lirePasse, personnesSeance } from "@/lib/emargement";
import { dateFr } from "@/lib/format";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const metadata = { title: "Signer ma présence · Proprev Formation", robots: { index: false } };

/** Page ouverte par le QR code de la classe (?c=) ou depuis l'appareil du formateur (?p=). */
export default async function PageEmarger({ params, searchParams }: PageProps<"/emarger/[seance]">) {
  const [{ seance: id }, q] = await Promise.all([params, searchParams]);
  const s = await lireSeance(id);
  const passeTablette = typeof q.p === "string" && s && lirePasse(s, q.p) === "tablette" ? q.p : null;
  const passe = s && (passeTablette ?? (typeof q.c === "string" && codeQrValide(s, q.c) ? creerPasse(s, "qr", 10) : null));
  let contenu;
  if (!s || !passe) contenu = <p className="message alerte"><b>Le code a expiré.</b> Scannez de nouveau le QR code affiché en classe.</p>;
  else if (etatSeance(s) !== "ouverte") contenu = <p className="message alerte">La signature de cette séance n&apos;est pas ouverte.</p>;
  else {
    const admin = supabaseAdmin();
    const [{ toutes }, signes] = await Promise.all([personnesSeance(admin, s), emargementsSeance(admin, s.id)]);
    const faits = new Set(signes.map(cleEmargement));
    contenu = <Emarger seance={s.id} passe={passe} personnes={toutes.filter((p) => !faits.has(p.cle)).map(({ cle, nom, role }) => ({ cle, nom, role }))} />;
  }
  return (
    <main style={{ padding: "24px 16px" }}>
      <div className="page" style={{ maxWidth: 560 }}>
        <div><div className="surtitre">Signer ma présence</div><h1>{passe ? s!.sessions.intitule : "Émargement"}</h1>{passe && <p className="discret">{dateFr(s!.date)}, {horaire(s!)}</p>}</div>
        {contenu}
      </div>
    </main>
  );
}
