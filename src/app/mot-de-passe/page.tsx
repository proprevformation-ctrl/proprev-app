import FormMotDePasse from "./FormMotDePasse";

export default function MotDePasse() {
  return (
    <div className="centre">
      <div className="boite">
        <div className="marque" style={{ padding: 0 }}>COCKPIT PROPREV<small>Choisir votre mot de passe</small></div>
        <FormMotDePasse />
      </div>
    </div>
  );
}
