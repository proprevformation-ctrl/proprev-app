"use client";
import { useActionState } from "react";
import { creerCompte } from "./actions";

export default function FormCompte() {
  const [etat, action, enCours] = useActionState(creerCompte, undefined);
  return (
    <form action={action} className="panneau form">
      <h2 className="plein">Créer un compte</h2>
      <label>Nom *<input name="nom" required /></label>
      <label>E-mail *<input name="email" type="email" required /></label>
      <label>Rôle<select name="role" defaultValue="gestion"><option value="direction">Direction</option><option value="gestion">Gestion administrative</option><option value="commercial">Commercial</option><option value="formateur">Formateur</option></select></label>
      <label>Mot de passe provisoire * (10 caractères min.)<input name="motdepasse" type="text" minLength={10} required autoComplete="off" /></label>
      {etat?.erreur && <p className="plein message erreur">{etat.erreur}</p>}
      {etat?.message && <p className="plein message ok">{etat.message}</p>}
      <div className="plein"><button className="bouton principal" disabled={enCours}>Créer le compte</button></div>
    </form>
  );
}
