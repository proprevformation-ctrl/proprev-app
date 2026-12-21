"use client";
import { useActionState } from "react";
import { demanderSignature } from "./actions";

export default function FormSignature({ dossierId }: { dossierId?: string }) {
  const [etat, action, enCours] = useActionState(demanderSignature, undefined);
  return (
    <form action={action} className="panneau form">
      <h2 className="plein">Faire signer un document</h2>
      {dossierId && <input type="hidden" name="dossier_id" value={dossierId} />}
      <label className="plein">Titre du document *<input name="titre" required placeholder="ex. Convention de formation SST – Société X" /></label>
      <label>Nom du signataire *<input name="signataire_nom" required /></label>
      <label>E-mail du signataire *<input name="signataire_email" type="email" required /></label>
      <label className="plein">Document PDF * (4 Mo max.)<input name="fichier" type="file" accept="application/pdf" required /></label>
      {etat?.erreur && <p className="plein message erreur">{etat.erreur}</p>}
      {etat?.message && <p className="plein message ok">{etat.message}</p>}
      <div className="plein"><button className="bouton principal" disabled={enCours}>{enCours ? "Envoi…" : "Envoyer pour signature"}</button></div>
    </form>
  );
}
