"use client";
import { useActionState } from "react";
import { programmerMail } from "./actions";

type Modele = { nom: string; sujet: string; corps: string };
const MODELES: Modele[] = [
  { nom: "Relance pièces manquantes", sujet: "Pièces manquantes pour votre dossier de formation", corps: "Bonjour,\n\nPour finaliser votre dossier de formation, il nous manque encore les pièces suivantes :\n- \n\nPouvez-vous nous les transmettre en réponse à ce mail ?\n\nBien cordialement,\nL'équipe Proprev Formation" },
  { nom: "Convocation", sujet: "Convocation à votre formation", corps: "Bonjour,\n\nNous avons le plaisir de vous confirmer votre inscription à la formation :\n- Dates : \n- Horaires : \n- Lieu : \n\nMerci de vous munir d'une pièce d'identité.\n\nBien cordialement,\nL'équipe Proprev Formation" },
  { nom: "Relance devis", sujet: "Votre projet de formation", corps: "Bonjour,\n\nJe reviens vers vous au sujet du devis que nous vous avons transmis. Avez-vous pu en prendre connaissance ?\n\nJe reste disponible pour en parler, et nous pouvons monter le dossier de financement auprès de votre OPCO.\n\nBien cordialement,\nL'équipe Proprev Formation" },
];

export default function FormMail({ destinataire, dossierId, entrepriseId }: { destinataire?: string; dossierId?: string; entrepriseId?: string }) {
  const [etat, action, enCours] = useActionState(programmerMail, undefined);
  function appliquer(e: React.ChangeEvent<HTMLSelectElement>) {
    const m = MODELES.find((x) => x.nom === e.target.value);
    const form = e.target.form;
    if (!m || !form) return;
    (form.elements.namedItem("sujet") as HTMLInputElement).value = m.sujet;
    (form.elements.namedItem("corps") as HTMLTextAreaElement).value = m.corps;
  }
  return (
    <form action={action} className="panneau form">
      <h2 className="plein">Écrire un mail</h2>
      {dossierId && <input type="hidden" name="dossier_id" value={dossierId} />}
      {entrepriseId && <input type="hidden" name="entreprise_id" value={entrepriseId} />}
      <label>Modèle<select defaultValue="" onChange={appliquer}><option value="">Aucun</option>{MODELES.map((m) => <option key={m.nom}>{m.nom}</option>)}</select></label>
      <label>Envoyer le (heure de Paris, vide = tout de suite)<input name="envoyer_le" type="datetime-local" /></label>
      <label>À * (plusieurs : séparez par des virgules)<input name="destinataire" required defaultValue={destinataire} /></label>
      <label>Copie<input name="copie" /></label>
      <label className="plein">Objet *<input name="sujet" required /></label>
      <label className="plein">Message *<textarea name="corps" required rows={9} /></label>
      {etat?.erreur && <p className="plein message erreur">{etat.erreur}</p>}
      {etat?.message && <p className="plein message ok">{etat.message}</p>}
      <div className="plein"><button className="bouton principal" disabled={enCours}>Programmer</button></div>
    </form>
  );
}
