import ChampsEntreprise from "@/components/ChampsEntreprise";
import { creerEntreprise } from "../actions";

export default function NouvelleEntreprise() {
  return (
    <>
      <div className="entete"><div><div className="surtitre">Clients</div><h1>Nouvelle entreprise</h1></div></div>
      <form action={creerEntreprise} className="panneau form">
        <ChampsEntreprise />
        <div className="plein"><button className="bouton principal">Créer l&apos;entreprise</button></div>
      </form>
    </>
  );
}
