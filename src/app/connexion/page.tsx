import FormConnexion from "./FormConnexion";
import FormLien from "./FormLien";
import LienEmail from "./LienEmail";

export default async function Connexion({ searchParams }: PageProps<"/connexion">) {
  const { erreur } = await searchParams;
  return (
    <div className="centre">
      <div className="boite">
        <div className="marque" style={{ padding: 0 }}>COCKPIT PROPREV<small>Connexion de l&apos;équipe</small></div>
        {erreur === "lien" && <p className="message alerte">Ce lien n&apos;est plus valable. Demandez-en un nouveau ci-dessous.</p>}
        {erreur === "profil" && <p className="message alerte">Ce compte n&apos;a pas encore d&apos;accès. Demandez-le à la direction.</p>}
        <LienEmail />
        <FormConnexion />
        <FormLien />
      </div>
    </div>
  );
}
