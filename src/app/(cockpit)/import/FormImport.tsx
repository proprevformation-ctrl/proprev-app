"use client";
import { startTransition, useActionState } from "react";
import { importer } from "./actions";

export default function FormImport() {
  const [etat, action, enCours] = useActionState(importer, undefined);
  // Envoi à la main : un <form action> viderait le fichier choisi entre la vérification et l'import.
  function envoyer(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    startTransition(() => action(f));
  }
  return (
    <>
      <form onSubmit={envoyer} className="panneau form">
        <label className="plein">Fichier Excel<input name="fichier" type="file" accept=".xlsx,.xls,.ods" /></label>
        <details className="plein"><summary>Ou coller du texte</summary>
          <textarea name="texte" aria-label="Texte à importer" rows={8} placeholder={"# Entreprises\nNom | SIRET | OPCO\nExemple SARL | 12345678900011 | AKTO"} />
        </details>
        <div className="plein barre">
          <button className="bouton principal" name="mode" value="verifier" disabled={enCours}>Vérifier sans rien écrire</button>
          <button className="bouton" name="mode" value="importer" disabled={enCours || !etat?.bilan || etat.fait}>Importer</button>
          {enCours && <span className="discret" role="status">Lecture en cours…</span>}
        </div>
      </form>
      {etat?.erreur && <p className="message erreur" role="alert">{etat.erreur}</p>}
      {etat?.bilan && (
        <section className="panneau" aria-live="polite">
          <h2>{etat.fait ? "Import terminé" : "Ce qui va être importé"}</h2>
          <table>
            <thead><tr><th>Feuille</th><th className="n">À créer</th><th className="n">À compléter</th><th className="n">Déjà à jour</th></tr></thead>
            <tbody>{etat.bilan.map((b) => <tr key={b.feuille}><td>{b.feuille}</td><td className="n">{b.crees}</td><td className="n">{b.completes}</td><td className="n">{b.inchanges}</td></tr>)}</tbody>
          </table>
          <p className="discret" style={{ marginTop: 10 }}>{etat.liens} inscription(s) d&apos;apprenants dans des dossiers.</p>
          {etat.refus?.length ? <><h2 style={{ marginTop: 18 }}>Lignes à corriger ({etat.refus.length})</h2>
            <table><tbody>{etat.refus.map((r, i) => <tr key={i}><td>{r.feuille}, ligne {r.ligne}</td><td>{r.raison}</td></tr>)}</tbody></table></> : <p className="message ok" style={{ marginTop: 10 }}>Aucune ligne refusée.</p>}
        </section>
      )}
    </>
  );
}
