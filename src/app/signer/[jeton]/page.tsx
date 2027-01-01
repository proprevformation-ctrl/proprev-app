import { supabaseAdmin } from "@/lib/supabase/admin";
import { dateHeureFr } from "@/lib/format";
import PadSignature from "./PadSignature";

export const metadata = { title: "Signature d'un document · Proprev Formation" };

export default async function Signer({ params, searchParams }: PageProps<"/signer/[jeton]">) {
  const { jeton } = await params, equipe = (await searchParams).retour === "1";
  const admin = supabaseAdmin();
  const { data: s } = await admin.from("signatures").select("titre, signataire_nom, statut, expire_le, signe_le, fichier_original, groupe").eq("jeton", jeton).maybeSingle();
  let contenu: React.ReactNode;
  if (!s) contenu = <p className="message erreur">Ce lien n&apos;est pas valable.</p>;
  else if (s.statut === "signe") contenu = <p className="message ok">Ce document a été signé le {dateHeureFr(s.signe_le)}. {s.groupe ? "Vous recevrez la copie finale quand toutes les parties auront signé." : "Une copie vous a été envoyée par e-mail."}</p>;
  else if (s.statut !== "en_attente" || new Date(s.expire_le) < new Date()) contenu = <p className="message alerte">Ce lien a expiré ou la demande a été annulée. Contactez Proprev Formation.</p>;
  else {
    const { data: u } = await admin.storage.from("documents").createSignedUrl(s.fichier_original, 3600);
    contenu = (
      <>
        <p>Bonjour {s.signataire_nom}, lisez le document ci-dessous puis signez en bas de page.</p>
        {u?.signedUrl && <>
          <iframe src={u.signedUrl} title={s.titre} style={{ width: "100%", height: "70vh", border: "1px solid var(--line)", borderRadius: 8, background: "#fff" }} />
          <p><a href={u.signedUrl} target="_blank" rel="noopener">Ouvrir le document dans un nouvel onglet</a></p>
        </>}
        <PadSignature jeton={jeton} plusieurs={!!s.groupe} equipe={equipe} />
        <p className="discret">Une erreur dans le document ? Ne signez pas : écrivez à <a href="mailto:proprevformation@gmail.com">proprevformation@gmail.com</a>, nous le corrigeons et vous le renvoyons.</p>
      </>
    );
  }
  return (
    <main style={{ padding: "24px 16px" }}>
      <div className="page" style={{ maxWidth: 860 }}>
        <div><div className="surtitre">Proprev Formation · signature électronique</div><h1>{s?.titre ?? "Signature"}</h1></div>
        {contenu}
      </div>
    </main>
  );
}
