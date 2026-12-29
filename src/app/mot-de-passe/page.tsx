import Image from "next/image";
import FormMotDePasse from "./FormMotDePasse";

export default function MotDePasse() {
  return (
    <div className="centre">
      <div className="boite">
        <div className="marque" style={{ padding: 0 }}><Image unoptimized src="/icones/embleme.svg" alt="" width={44} height={53} /><span>COCKPIT PROPREV<small>Choisir votre mot de passe</small></span></div>
        <FormMotDePasse />
      </div>
    </div>
  );
}
