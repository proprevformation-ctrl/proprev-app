export const metadata = { title: "Confidentialité · Cockpit Proprev", description: "Données traitées par l'application Cockpit Proprev" };

export default function Confidentialite() {
  return (
    <div className="centre">
      <article className="boite" style={{ width: "min(760px, 100%)" }}>
        <h1>Confidentialité de l&apos;application Cockpit Proprev</h1>
        <p className="discret">Version du 29 décembre 2026</p>
        <p>Le Cockpit est l&apos;outil de travail interne de PROPREV FORMATION. Seules les personnes invitées par la direction peuvent s&apos;y connecter : il n&apos;y a pas d&apos;inscription libre.</p>
        <h2>Responsable du traitement</h2>
        <p>PROPREV FORMATION, 229 rue Saint-Honoré, 75001 Paris. Contact : <a href="mailto:administratif@proprevformation.fr">administratif@proprevformation.fr</a>.</p>
        <h2>Données traitées</h2>
        <ul className="liste">
          <li><b>Équipe :</b> nom, e-mail, rôle et actions faites dans l&apos;outil, pour ouvrir l&apos;accès et suivre les dossiers.</li>
          <li><b>Clients, stagiaires, alternants et formateurs :</b> identité, coordonnées et pièces nécessaires aux formations, à leur financement et aux obligations légales (émargements, évaluations, attestations, factures).</li>
          <li><b>Données sensibles des contrats :</b> elles sont réservées à la direction et à la gestion.</li>
        </ul>
        <h2>Ce que l&apos;application fait sur le téléphone</h2>
        <p>Elle affiche le Cockpit et garde un cookie de connexion, sans publicité ni mesure d&apos;audience. Elle ne lit ni les contacts, ni la position. Elle n&apos;ouvre une photo ou un fichier que si la personne le choisit elle-même.</p>
        <h2>Hébergement et destinataires</h2>
        <p>La base de données et les documents sont hébergés à Paris chez Supabase, l&apos;application chez Vercel. Les échanges sont chiffrés (HTTPS). Les données sont transmises, quand un dossier le demande, aux financeurs, aux organismes certificateurs et aux autorités de contrôle. Elles ne sont jamais vendues.</p>
        <h2>Durées et droits</h2>
        <p>Les dossiers de formation et les pièces comptables sont gardés pendant les durées légales, jusqu&apos;à 10 ans. Un accès au Cockpit est désactivé quand la personne quitte l&apos;équipe.</p>
        <p>Chacun peut demander l&apos;accès, la correction, l&apos;effacement ou la limitation de ses données, ou la suppression de son compte, en écrivant à <a href="mailto:administratif@proprevformation.fr">administratif@proprevformation.fr</a>. Réponse sous un mois. Une réclamation peut aussi être adressée à la CNIL (cnil.fr).</p>
        <p><a href="https://proprevformation.fr/confidentialite.html">Politique de confidentialité complète de PROPREV FORMATION</a></p>
      </article>
    </div>
  );
}
