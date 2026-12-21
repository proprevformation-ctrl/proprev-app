"use client";
import { useActionState } from "react";
import { demanderLien } from "./actions";

export default function FormLien() {
  const [etat, action, enCours] = useActionState(demanderLien, undefined);
  return (
    <details>
      <summary className="discret">Première connexion ou mot de passe oublié</summary>
      <form action={action} className="form" style={{ gridTemplateColumns: "1fr", marginTop: 8 }}>
        <label>Votre e-mail<input name="email" type="email" autoComplete="email" required /></label>
        {etat?.message && <p className="message ok">{etat.message}</p>}
        <button className="bouton" disabled={enCours}>{enCours ? "Envoi…" : "Recevoir un lien par e-mail"}</button>
      </form>
    </details>
  );
}
