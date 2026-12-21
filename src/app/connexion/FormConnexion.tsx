"use client";
import { useActionState } from "react";
import { connexion } from "./actions";

export default function FormConnexion() {
  const [etat, action, enCours] = useActionState(connexion, undefined);
  return (
    <form action={action} className="form" style={{ gridTemplateColumns: "1fr" }}>
      <label>E-mail<input name="email" type="email" autoComplete="email" required /></label>
      <label>Mot de passe<input name="motdepasse" type="password" autoComplete="current-password" required /></label>
      {etat?.erreur && <p className="message erreur">{etat.erreur}</p>}
      <button className="bouton principal" disabled={enCours}>{enCours ? "Connexion…" : "Se connecter"}</button>
    </form>
  );
}
