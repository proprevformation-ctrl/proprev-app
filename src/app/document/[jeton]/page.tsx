import ChampsQualiopi from "@/components/ChampsQualiopi";
import FormEtat from "@/components/FormEtat";
import { signataires } from "@/lib/qualiopi/suivi";
import { repondre } from "./actions";
import { lireParJeton } from "./lire";

export const metadata = { title: "Document à remplir · Proprev Formation", robots: { index: false }, referrer: "no-referrer" as const };

export default async function DocumentARemplir({ params }: PageProps<"/document/[jeton]">) {
  const { jeton } = await params;
  const x = await lireParJeton(jeton), signe = !!x && signataires(x.d)[0]?.role === x.role && !x.modele!.sections.some((s) => s.role && s.role !== x.role);
  return (
    <main style={{ padding: "24px 16px" }}>
      <div className="page" style={{ maxWidth: 760 }}>
        <div><div className="surtitre">Proprev Formation · document à remplir</div><h1>{x?.modele?.nom ?? "Document"}</h1></div>
        {!x ? <p className="message erreur">Ce lien n&apos;est pas valable. Contactez Proprev Formation.</p>
          : x.etat === "recu" ? <p className="message ok">Merci, vos réponses sont bien reçues.{signataires(x.d).some((s) => s.role === x.role) ? " Le document à signer vous est envoyé par e-mail." : ""}</p>
            : x.etat === "ferme" ? <p className="message alerte">Ce document est fermé. Contactez Proprev Formation si vous devez changer une réponse.</p>
              : <>
                <p>Bonjour {x.p.nom}. {x.modele!.minutes ? `Comptez environ ${x.modele!.minutes} minutes. ` : ""}Vous pouvez enregistrer et revenir plus tard avec le même lien. Les champs marqués d&apos;une étoile sont obligatoires.</p>
                <FormEtat action={repondre.bind(null, jeton)} bouton={signe ? "Valider et signer" : "Envoyer mes réponses"} secondaire="Enregistrer et finir plus tard" principal version={x.p.updated_at} className="panneau docForm">
                  <ChampsQualiopi sections={x.sections} role={x.role} r={x.p.reponses} pieces={x.pieces} jeton={jeton} />
                </FormEtat>
                <p className="discret">Vos réponses sont nominatives. Elles servent au suivi de la formation et à la qualité ; seules les personnes chargées de votre dossier et, en cas de contrôle, les auditeurs et financeurs y ont accès. Pour les consulter, les corriger ou demander leur suppression : proprevformation@gmail.com.</p>
              </>}
      </div>
    </main>
  );
}
