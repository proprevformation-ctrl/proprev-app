import Image from "next/image";
import FormConnexion from "./FormConnexion";
import FormLien from "./FormLien";
import LienEmail from "./LienEmail";

export default async function Connexion({ searchParams }: PageProps<"/connexion">) {
  const { erreur } = await searchParams;
  return (
    <div className="centre">
      <div className="boite">
        <div className="marque" style={{ padding: 0 }}><Image unoptimized src="/icones/embleme.svg" alt="" width={44} height={53} /><span>COCKPIT PROPREV<small>Connexion de l&apos;équipe</small></span></div>
        {erreur === "lien" && <p className="message alerte">Ce lien n&apos;est plus valable. Demandez-en un nouveau ci-dessous.</p>}
        {erreur === "profil" && <p className="message alerte">Ce compte n&apos;a pas encore d&apos;accès. Demandez-le à la direction.</p>}
        <LienEmail />
        <FormConnexion />
        <FormLien />
        <p className="discret"><a href="/confidentialite">Confidentialité des données</a></p>
      </div>
    </div>
  );
}
