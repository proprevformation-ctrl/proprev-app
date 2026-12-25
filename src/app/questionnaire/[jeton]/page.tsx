import ChampsAlternance from "@/components/ChampsAlternance";
import FormEtat from "@/components/FormEtat";
import { BLOCS } from "@/data/alternance";
import { nomApprenti } from "@/lib/alternance/dossier";
import { repondre } from "./actions";
import { lireQuestionnaire } from "./lire";

export const metadata = { title: "Contrat d'apprentissage · Proprev Formation", robots: { index: false }, referrer: "no-referrer" as const };

export default async function Questionnaire({ params }: PageProps<"/questionnaire/[jeton]">) {
  const { jeton } = await params;
  const q = await lireQuestionnaire(jeton);
  const employeur = q?.partie === "employeur";
  return (
    <main style={{ padding: "24px 16px" }}>
      <div className="page" style={{ maxWidth: 860 }}>
        <div><div className="surtitre">Proprev Formation · contrat d&apos;apprentissage</div><h1>{employeur ? "Informations de l'employeur" : "Vos informations"}</h1></div>
        {!q ? <p className="message erreur">Ce lien n&apos;est pas valable. Contactez Proprev Formation.</p>
          : q.etat === "recu" ? <p className="message ok">Merci, vos informations sont bien reçues. Vous recevrez bientôt les documents à signer par e-mail.</p>
            : q.etat === "ferme" ? <p className="message alerte">Ce questionnaire est fermé. Contactez Proprev Formation pour changer une information.</p>
              : <>
                <p>{employeur ? `Ces informations servent à préparer le contrat d'apprentissage de ${nomApprenti(q.contrat.apprenti)} et la convention de formation.` : `Ces informations servent à préparer votre contrat d'apprentissage${q.contrat.employeur.denomination ? ` avec ${q.contrat.employeur.denomination}` : ""}.`} Comptez environ 10 minutes. Vous pouvez enregistrer et revenir plus tard avec le même lien.</p>
                <FormEtat action={repondre.bind(null, jeton)} bouton="Envoyer mes informations" secondaire="Enregistrer et finir plus tard" principal version={q.contrat.updated_at}>
                  <ChampsAlternance blocs={BLOCS[q.partie]} d={q.contrat[q.partie]} strict />
                </FormEtat>
                <p className="discret">Proprev Formation utilise ces données uniquement pour établir le contrat, la convention et leur dépôt auprès de l&apos;opérateur de compétences. Seules les personnes chargées de votre dossier y ont accès. Pour les consulter, les corriger ou demander leur suppression : proprevformation@gmail.com.</p>
              </>}
      </div>
    </main>
  );
}
