import FormConnexion from "./FormConnexion";

export default async function Connexion({ searchParams }: PageProps<"/connexion">) {
  const { erreur } = await searchParams;
  return (
    <div className="centre">
      <div className="boite">
        <div className="marque" style={{ padding: 0 }}>COCKPIT PROPREV<small>Connexion de l&apos;équipe</small></div>
        {erreur === "profil" && <p className="message alerte">Ce compte n&apos;a pas encore d&apos;accès. Demandez-le à la direction.</p>}
        <FormConnexion />
        <p className="discret">Mot de passe oublié : demandez à la direction de le réinitialiser depuis « Équipe et accès ».</p>
      </div>
    </div>
  );
}
