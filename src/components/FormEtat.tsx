"use client";
import { useActionState, type ReactNode } from "react";

export type Etat = { message?: string; erreur?: string } | undefined;

/** Formulaire qui affiche le résultat de son action. `version` change après un enregistrement : les champs reprennent alors les valeurs enregistrées. */
export default function FormEtat({ action, bouton, version, principal, danger, className = "form", children, secondaire }: {
  action: (e: Etat, f: FormData) => Promise<Etat>; bouton: string; version?: string; principal?: boolean; danger?: boolean; className?: string; children?: ReactNode;
  /** second bouton : enregistre sans vérifier que tout est rempli (intention=brouillon) */
  secondaire?: string;
}) {
  const [etat, agir, attente] = useActionState(action, undefined);
  return (
    <form action={agir} className={className}>
      <div key={version} style={{ display: "contents" }}>{children}</div>
      <div className="plein" style={{ display: "grid", gap: 8 }}>
        {etat?.erreur && <p className="message erreur" role="alert" style={{ whiteSpace: "pre-line" }}>{etat.erreur}</p>}
        {etat?.message && <p className="message ok" role="status">{etat.message}</p>}
        <div className="barre">
          <button className={"bouton" + (principal ? " principal" : "") + (danger ? " danger" : "")} disabled={attente}>{attente ? "Un instant…" : bouton}</button>
          {secondaire && <button className="bouton" name="intention" value="brouillon" formNoValidate disabled={attente}>{secondaire}</button>}
        </div>
      </div>
    </form>
  );
}
