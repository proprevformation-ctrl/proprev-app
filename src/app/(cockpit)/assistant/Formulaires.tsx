"use client";
import { useActionState } from "react";
import { demanderDirection, poserQuestion, repondreDirection } from "./actions";
import Reponse from "./Reponse";

export function Question({ branche }: { branche: boolean }) {
  const [etat, action, enCours] = useActionState(poserQuestion, undefined);
  const r = etat?.resultat;
  return (
    <section className="panneau" style={{ display: "grid", gap: 14 }}>
      <form action={action} style={{ display: "grid", gap: 10 }}>
        <label htmlFor="question"><b>Votre question</b></label>
        <textarea id="question" name="question" required maxLength={2000} rows={3} disabled={!branche} key={etat?.erreur ? "garder" : r?.id}
          defaultValue={etat?.erreur ? etat.question : ""} placeholder="Exemple : quelles pièces faut-il pour un plan de développement des compétences ?" />
        <div className="barre">
          <button className="bouton principal" disabled={!branche || enCours}>Demander</button>
          <span className="discret" role="status">{enCours ? "Je relis les documents, cela prend jusqu'à une minute…" : "N'écrivez pas de donnée personnelle (nom d'élève, numéro de sécurité sociale)."}</span>
        </div>
      </form>
      {etat?.erreur && <p className="message erreur" role="alert">{etat.erreur}</p>}
      {r && !enCours && (
        <div aria-live="polite" style={{ display: "grid", gap: 10 }}>
          <p className="discret">{etat.question}</p>
          <Reponse {...r} />
          {r.statut === "repondu" && <form action={demanderDirection.bind(null, r.id)}><button className="bouton petit">J&apos;ai un doute, demander à la direction</button></form>}
        </div>
      )}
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
