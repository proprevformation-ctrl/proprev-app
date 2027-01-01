"use client";
import { startTransition, useActionState, type ReactNode } from "react";
import type { Public } from "@/lib/registres/public";
import { envoyerDemande } from "./actions";

/** Une fois la demande partie, le formulaire laisse la place à la confirmation : rien ne reste à l'écran. */
export default function FormParler({ sujet, children }: { sujet: Public; children: ReactNode }) {
  const [etat, agir, attente] = useActionState(envoyerDemande.bind(null, sujet), undefined);
  if (etat?.message) return <p className="message ok" role="status" style={{ whiteSpace: "pre-line" }}>{etat.message}</p>;
  return (
    <form className="panneau docForm" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); startTransition(() => agir(f)); }}>
      {children}
      {etat?.erreur && <p className="message erreur" role="alert" style={{ whiteSpace: "pre-line" }}>{etat.erreur}</p>}
      <div><button className="bouton principal" disabled={attente}>{attente ? "Envoi…" : "Envoyer"}</button></div>
    </form>
  );
}
