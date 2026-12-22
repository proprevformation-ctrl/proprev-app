"use client";
import { useActionState } from "react";
import { poserQuestion, repondreDirection } from "./actions";

export function Question() {
  const [etat, action, enCours] = useActionState(poserQuestion, undefined);
  return (
    <section className="panneau">
      <form action={action} style={{ display: "grid", gap: 10 }}>
        <label htmlFor="question"><b>Votre question</b></label>
        <textarea id="question" name="question" required maxLength={2000} rows={3} key={etat?.erreur ? "garder" : etat?.id}
          defaultValue={etat?.erreur ? etat.question : ""} placeholder="Exemple : quelles pièces faut-il pour un plan de développement des compétences ?" />
        <div className="barre">
          <button className="bouton principal" disabled={enCours}>Demander</button>
          <span className="discret" role="status">{enCours ? "Recherche dans les documents…" : "N'écrivez pas de donnée personnelle (nom d'élève, numéro de sécurité sociale)."}</span>
        </div>
      </form>
      {etat?.erreur && <p className="message erreur" role="alert" style={{ marginTop: 10 }}>{etat.erreur}</p>}
    </section>
  );
}

export function RepondreDirection({ id, brouillon }: { id: string; brouillon: string | null }) {
  const [etat, action, enCours] = useActionState(repondreDirection.bind(null, id), undefined);
  return (
    <form action={action} style={{ display: "grid", gap: 8 }}>
      <label htmlFor={`r-${id}`}>Votre réponse</label>
      <textarea id={`r-${id}`} name="reponse" required rows={3} defaultValue={brouillon ?? ""} />
      <label className="barre"><input type="checkbox" name="reference" style={{ width: "auto" }} /> L&apos;assistant pourra réutiliser cette réponse pour toute l&apos;équipe</label>
      <div><button className="bouton principal" disabled={enCours}>Répondre</button></div>
      {etat?.erreur && <p className="message erreur" role="alert">{etat.erreur}</p>}
    </form>
  );
}
