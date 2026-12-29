import { Installer } from "@/components/Installation";

export const metadata = { title: "Application téléphone · Cockpit Proprev" };

export default function Application() {
  return (
    <>
      <div className="entete">
        <div><div className="surtitre">Outils</div><h1>Application téléphone</h1></div>
        <p>Le même Cockpit, avec les mêmes données et le même compte, ouvert d&apos;un toucher depuis l&apos;écran d&apos;accueil.</p>
      </div>
      <section className="panneau">
        <h2>Installer sur cet appareil</h2>
        <Installer />
      </section>
      <section className="panneau">
        <h2>Bon à savoir</h2>
        <ul className="liste">
          <li>On se connecte avec son e-mail et son mot de passe du Cockpit. Chacun voit ce que son rôle permet.</li>
          <li>L&apos;application se met à jour toute seule. Il faut Internet pour voir les dossiers : aucun dossier n&apos;est gardé sur le téléphone.</li>
          <li>Téléphone perdu ou volé : prévenez tout de suite la direction, qui désactive l&apos;accès dans « Équipe et accès ».</li>
        </ul>
      </section>
    </>
  );
}
