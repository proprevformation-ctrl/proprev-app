"use client";
import { startTransition, useActionState, type ReactNode } from "react";

export type Etat = { message?: string; erreur?: string; /** une fiche vient d'être créée */ ajoute?: boolean } | undefined;

/** Formulaire qui affiche le résultat de son action. `version` change après un enregistrement : les champs reprennent alors les valeurs enregistrées. */
export default function FormEtat({ action, bouton, version, principal, danger, className = "form", children, secondaire, garder }: {
  action: (e: Etat, f: FormData) => Promise<Etat>; bouton: string; version?: string; principal?: boolean; danger?: boolean; className?: string; children?: ReactNode;
  /** second bouton : enregistre sans vérifier que tout est rempli (intention=brouillon) */
  secondaire?: string;
  /** garde la saisie telle quelle si l'enregistrement échoue */
  garder?: boolean;
}) {
  const [etat, agir, attente] = useActionState(action, undefined);
  return (
    <form className={className} {...(garder ? { onSubmit: (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter); /* sans le bouton cliqué, « sans lancer » lancerait */ startTransition(() => agir(f)); } } : { action: agir })}>
      <div key={version} style={{ display: "contents" }}>{children}</div>
      <div className="plein" style={{ display: "grid", gap: 8 }}>
        {etat?.message && <p className="message ok" role="status">{etat.message}</p>}
        {etat?.erreur && <p className="message erreur" role="alert" style={{ whiteSpace: "pre-line" }}>{etat.erreur}</p>}
        <div className="barre">
          <button className={"bouton" + (principal ? " principal" : "") + (danger ? " danger" : "")} disabled={attente}>{attente ? "Un instant…" : bouton}</button>
          {secondaire && <button className="bouton" name="intention" value="brouillon" formNoValidate disabled={attente}>{secondaire}</button>}
        </div>
      </div>
    </form>
  );
}
