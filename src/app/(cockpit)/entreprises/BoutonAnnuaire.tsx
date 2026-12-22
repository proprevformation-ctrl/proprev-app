"use client";
import { useActionState } from "react";
import { completerDepuisAnnuaire } from "./actions";

export default function BoutonAnnuaire({ id }: { id: string }) {
  const [etat, action, enCours] = useActionState(completerDepuisAnnuaire.bind(null, id), undefined);
  return (
    <form action={action} style={{ marginTop: 14, display: "grid", gap: 8, justifyItems: "start" }}>
      <button className="bouton" disabled={enCours}>{enCours ? "Recherche…" : "Compléter avec l'annuaire officiel (SIRET)"}</button>
      {etat?.erreur && <p className="message erreur" role="alert">{etat.erreur}</p>}
      {etat?.message && <p className="message ok" role="status">{etat.message}</p>}
    </form>
  );
}
