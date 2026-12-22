"use client";
import { useActionState } from "react";
import { sujetsDuProfil, type Profil } from "@/data/communication";
import { envoyerDemande } from "./actions";

export default function FormDemande({ profil, source }: { profil: Profil; source: string | null }) {
  const [etat, action, enCours] = useActionState(envoyerDemande.bind(null, profil, source), undefined);
  if (etat?.message) return <p className="message ok" role="status">{etat.message}</p>;
  const sujets = sujetsDuProfil(profil);
  return (
    <form action={action} className="panneau form">
      <label>Nom et prénom *<input name="nom" required maxLength={120} autoComplete="name" /></label>
      <label>E-mail *<input name="email" type="email" required maxLength={200} autoComplete="email" /></label>
      <label>Téléphone<input name="telephone" type="tel" maxLength={30} autoComplete="tel" /></label>
      <label>Ville<input name="ville" maxLength={120} autoComplete="address-level2" /></label>
      {profil !== "alternant" && <label className="plein">{profil === "entreprise" ? "Entreprise *" : "Société (si vous êtes indépendant)"}<input name="societe" required={profil === "entreprise"} maxLength={160} autoComplete="organization" /></label>}
      <fieldset className="plein choix">
        <legend>{profil === "formateur" ? "Ce que vous pouvez enseigner" : "Ce qui vous intéresse"}</legend>
        {sujets.map((s) => <label key={s.code}><input type="checkbox" name="sujets" value={s.code} defaultChecked={sujets.length === 1} /> {s.nom}</label>)}
      </fieldset>
      {profil !== "entreprise" && <label className="plein">{profil === "formateur" ? "Votre expérience et vos diplômes" : "Votre parcours en quelques lignes"}<textarea name="experience" rows={4} maxLength={1500} /></label>}
      <label className="plein">Votre message<textarea name="message" rows={3} maxLength={1500} /></label>
      <div className="invisible" aria-hidden="true"><label>Site web<input name="site_web" tabIndex={-1} autoComplete="off" /></label></div>
      <fieldset className="plein choix"><label><input type="checkbox" name="accord" required /> J&apos;accepte que Proprev Formation me recontacte au sujet de cette demande. *</label></fieldset>
      {/* un message d'erreur reste au-dessus du bouton pour être vu sans remonter */}
      {etat?.erreur && <p className="plein message erreur" role="alert">{etat.erreur}</p>}
      <div className="plein"><button className="bouton principal" disabled={enCours}>{enCours ? "Envoi…" : "Envoyer ma demande"}</button></div>
    </form>
  );
}
