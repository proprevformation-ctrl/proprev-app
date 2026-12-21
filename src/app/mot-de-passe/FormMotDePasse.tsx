"use client";
import { useActionState } from "react";
import { definirMotDePasse } from "./actions";

export default function FormMotDePasse() {
  const [etat, action, enCours] = useActionState(definirMotDePasse, undefined);
  return (
    <form action={action} className="form" style={{ gridTemplateColumns: "1fr" }}>
      <label>Nouveau mot de passe (10 caractères min.)<input name="motdepasse" type="password" minLength={10} autoComplete="new-password" required /></label>
      <label>Confirmer<input name="confirmation" type="password" minLength={10} autoComplete="new-password" required /></label>
      {etat?.erreur && <p className="message erreur">{etat.erreur}</p>}
      <button className="bouton principal" disabled={enCours}>{enCours ? "Enregistrement…" : "Enregistrer et entrer"}</button>
    </form>
  );
}
