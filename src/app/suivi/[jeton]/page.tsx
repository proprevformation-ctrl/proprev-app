import ChampsQualiopi from "@/components/ChampsQualiopi";
import FormEtat from "@/components/FormEtat";
import PieceJointe from "@/components/PieceJointe";
import { REGISTRES } from "@/data/registres";
import { dateFr, dateHeureFr } from "@/lib/format";
import { enClair, REPONSE_ABSENCE, section } from "@/lib/registres/lecture";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { repondreAbsence, repondreReclamation } from "./actions";
import { lireSuivi } from "./lire";

export const metadata = { title: "Votre suivi · Proprev Formation", robots: { index: false }, referrer: "no-referrer" as const };

export default async function Suivi({ params }: PageProps<"/suivi/[jeton]">) {
  const { jeton } = await params, x = await lireSuivi(jeton), f = x?.f, absence = f?.registre === "absence";
  const { data: pieces } = f && absence ? await supabaseAdmin().from("pieces_registre").select("nom").eq("fiche_id", f.id) : { data: null };
  const envoyees = f?.etapes_registre.filter((e) => e.etape === "mention" && e.fait_par?.endsWith("(lien personnel)")) ?? [], reponse = f?.etapes_registre.find((e) => e.etape === "repondre" && e.fait_le);
  return (
    <main style={{ padding: "24px 16px" }}>
      <div className="page" style={{ maxWidth: 720 }}>
        <div><div className="surtitre">Proprev Formation</div><h1>{!f ? "Votre suivi" : absence ? `Votre absence du ${dateFr(f.donnees.date)}` : `Votre réclamation ${f.reference}`}</h1></div>
        {!x || !f ? <p className="message erreur">Ce lien n&apos;est pas valable. Contactez Proprev Formation.</p> : absence ? <>
          <p>Bonjour {f.nom}. {f.sessions?.intitule}</p>
          {envoyees.map((e) => <p key={e.id} className="message ok">Réponse reçue le {dateHeureFr(e.fait_le)} : {e.reponses.motif}.</p>)}
          {!x.ouvert ? <p className="message alerte">Cette page est fermée. Contactez Proprev Formation si vous devez ajouter quelque chose.</p> : <>
            <section className="panneau docForm"><h2>1. Votre justificatif</h2><p>Une photo suffit. S&apos;il s&apos;agit de votre santé, un arrêt de travail ou une attestation de présence suffit : n&apos;envoyez aucun détail médical.</p><PieceJointe jeton={jeton} route="suivi" cle="justificatif" titre="Arrêt, convocation, attestation…" deja={(pieces ?? []).map((p) => p.nom)} /></section>
            <FormEtat action={repondreAbsence.bind(null, jeton)} bouton="Envoyer ma réponse" principal version={String(envoyees.length)} className="panneau docForm"><h2>2. Votre réponse</h2><ChampsQualiopi sections={section(REPONSE_ABSENCE)} role="proprev" r={{}} /></FormEtat>
          </>}
          <p className="discret">Votre réponse est lue par la direction et la gestion de Proprev Formation. Votre employeur connaît la date de votre absence, pas le motif que vous écrivez ici. Une question : proprevformation@gmail.com.</p>
        </> : <>
          <section className="panneau"><h2>Votre demande</h2><p style={{ whiteSpace: "pre-line" }}>{f.donnees.objet}</p>
            <table style={{ marginTop: 12 }}><tbody>{REGISTRES.reclamation.etapes.map((d) => { const e = f.etapes_registre.find((y) => y.etape === d.k); return <tr key={d.k}><td>{{ accuse: "Accusé de réception", analyser: "Analyse", repondre: "Réponse écrite", cloture: "Clôture" }[d.k]}</td><td>{e?.fait_le ? <span className="pastille ok">fait le {dateFr(e.fait_le)}</span> : <span className="discret">{e?.echeance ? `au plus tard le ${dateFr(e.echeance)}` : "après votre accord"}</span>}</td></tr>; })}</tbody></table></section>
          {reponse && <section className="panneau"><h2>Notre réponse</h2><p style={{ whiteSpace: "pre-line" }}>{enClair(REGISTRES.reclamation.etapes[2].champs.slice(0, 1), reponse.reponses)[0]?.[1]}</p></section>}
          {f.accord && <p className={"message " + (f.accord === "accord" ? "ok" : "alerte")}>{f.accord === "accord" ? "Vous avez dit que cette solution vous convient." : "Vous avez dit que cette solution ne vous convient pas. Nous reprenons votre demande."}</p>}
          {reponse && x.ouvert && !f.accord && <section className="panneau docForm"><h2>Cette solution vous convient-elle ?</h2><FormEtat action={repondreReclamation.bind(null, jeton, true)} bouton="Oui, elle me convient" principal className="" />
            <FormEtat action={repondreReclamation.bind(null, jeton, false)} bouton="Non, elle ne me convient pas" garder className="docForm"><label className="champDoc"><span>Si ce n&apos;est pas le cas, dites-nous pourquoi</span><textarea name="texte" rows={3} maxLength={5000} /></label></FormEtat></section>}
        </>}
      </div>
    </main>
  );
}
