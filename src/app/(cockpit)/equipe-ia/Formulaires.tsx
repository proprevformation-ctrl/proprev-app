"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import Copier from "@/components/Copier";
import type { Mail, Note, Tache } from "@/lib/agents/regles";
import type { Fiche } from "@/lib/annuaire";
import { ajouterProspects, creerCleClaude, demanderRedaction, lancerAgents, refuserProposition, validerProposition } from "./actions";

export type Proposition = {
  id: string; agent: string; titre: string; pourquoi: string; priorite: number; redige_par: string;
  dossier_id: string | null; entreprise_id: string | null;
} & ({ type: "mail"; contenu: Mail } | { type: "tache"; contenu: Tache } | { type: "note"; contenu: Note });
type Personne = { id: string; nom: string };

function Retour({ etat }: { etat: { message?: string; erreur?: string } | undefined }) {
  if (etat?.erreur) return <p className="plein message erreur" role="alert">{etat.erreur}</p>;
  if (etat?.message) return <p className="plein message ok" role="status">{etat.message}</p>;
  return null;
}

export function CarteProposition({ p, agent, equipe }: { p: Proposition; agent: string; equipe: Personne[] }) {
  const [etat, valider, enCours] = useActionState(validerProposition.bind(null, p.id), undefined);
  const mail = p.type === "mail";
  return (
    <article className="panneau proposition">
      <div className="barre">
        {p.priorite === 1 && <span className="pastille crit">urgent</span>}
        <span className="pastille info">{agent}</span>
        <span className="pastille">{mail ? "mail à envoyer" : p.type === "note" ? "fiche à relire" : "tâche à créer"}</span>
        {p.redige_par === "claude" && <span className="pastille warn">écrit par l&apos;IA, à relire</span>}
      </div>
      <h3>{p.titre}</h3>
      <p className="discret">
        {p.pourquoi}
        {p.dossier_id ? <> <Link href={`/dossiers/${p.dossier_id}`}>Voir le dossier</Link></> : p.entreprise_id && <> <Link href={`/entreprises/${p.entreprise_id}`}>Voir l&apos;entreprise</Link></>}
      </p>
      <form action={valider} className="form">
        {p.type === "mail" ? (
          <details className="plein">
            <summary>Lire et corriger le mail pour {p.contenu.destinataire || "(destinataire à choisir)"}</summary>
            <div className="form" style={{ marginTop: 10 }}>
              <label>À<input name="destinataire" defaultValue={p.contenu.destinataire} /></label>
              <label>Objet<input name="sujet" defaultValue={p.contenu.sujet} /></label>
              <label className="plein">Message<textarea name="corps" rows={12} defaultValue={p.contenu.corps} /></label>
            </div>
          </details>
        ) : p.type === "note" ? (
          <details className="plein">
            <summary>Lire et corriger la fiche</summary>
            <label style={{ marginTop: 10 }}>Fiche<textarea name="texte" rows={14} defaultValue={p.contenu.texte} /></label>
          </details>
        ) : (
          <details className="plein">
            <summary>{p.contenu.titre}</summary>
            <div className="form" style={{ marginTop: 10 }}>
            <label className="plein">Tâche<input name="titre" defaultValue={p.contenu.titre} /></label>
            <label>Échéance<input name="echeance" type="date" defaultValue={p.contenu.echeance ?? ""} /></label>
            <label>Pour<select name="responsable" defaultValue={p.contenu.responsable ?? ""}>
              <option value="">Moi</option>{equipe.map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}
            </select></label>
            </div>
          </details>
        )}
        <Retour etat={etat} />
        <div className="plein barre">
          <button className="bouton principal" disabled={enCours}>{mail ? "Valider et envoyer" : p.type === "note" ? "Ajouter à la fiche entreprise" : "Créer la tâche"}</button>
          <button className="bouton danger" formAction={refuserProposition.bind(null, p.id)} disabled={enCours}>Refuser</button>
        </div>
      </form>
    </article>
  );
}

export function CleClaude({ relie }: { relie: boolean }) {
  const [etat, setEtat] = useState<{ cle?: string; erreur?: string }>({});
  const [enCours, setEnCours] = useState(false);
  if (etat.cle) return (
    <div className="message ok" role="status">
      <p>Voici la clé. Elle ne s&apos;affichera plus : copiez-la maintenant, et ne l&apos;envoyez à personne.</p>
      <p className="barre" style={{ marginTop: 8 }}><code style={{ overflowWrap: "anywhere" }}>{etat.cle}</code> <Copier texte={etat.cle} nom="la clé" /></p>
    </div>
  );
  return (
    <>
      <button type="button" className="bouton" disabled={enCours} onClick={async () => { setEnCours(true); setEtat(await creerCleClaude()); setEnCours(false); }}>
        {relie ? "Remplacer la clé" : "Créer la clé"}
      </button>
      {etat.erreur && <p className="message erreur" role="alert">{etat.erreur}</p>}
    </>
  );
}

export function BoutonPassage() {
  const [etat, action, enCours] = useActionState(lancerAgents, undefined);
  return (
    <form action={action} style={{ display: "grid", gap: 8 }}>
      <button className="bouton" disabled={enCours}>{enCours ? "Les agents travaillent…" : "Faire passer les agents maintenant"}</button>
      <Retour etat={etat} />
    </form>
  );
}

export function FormRedaction({ dossiers, entreprises, differe }: { dossiers: Personne[]; entreprises: Personne[]; differe: boolean }) {
  const [etat, action, enCours] = useActionState(demanderRedaction, undefined);
  return (
    <form action={action} className="form">
      <label className="plein">Que doit dire le mail ?
        <textarea name="consigne" required maxLength={2000} rows={3} style={{ minHeight: 80 }} placeholder="ex. Proposer une formation SST pour 8 personnes en mars et demander leurs disponibilités" />
      </label>
      <label>À propos de<select name="cible" defaultValue="">
        <option value="">Rien de précis</option>
        <optgroup label="Dossiers">{dossiers.map((d) => <option key={d.id} value={`dossier:${d.id}`}>{d.nom}</option>)}</optgroup>
        <optgroup label="Entreprises">{entreprises.map((e) => <option key={e.id} value={`entreprise:${e.id}`}>{e.nom}</option>)}</optgroup>
      </select></label>
      <p className="discret">N&apos;écrivez pas d&apos;information sensible : santé, handicap, n° de sécurité sociale, coordonnées bancaires.</p>
      <Retour etat={etat} />
      <div className="plein"><button className="bouton principal" disabled={enCours}>{enCours ? "Un instant…" : differe ? "Demander le brouillon" : "Écrire le brouillon"}</button></div>
    </form>
  );
}

export function ListeProspects({ fiches, total, offre }: { fiches: (Fiche & { connu: boolean })[]; total: number; offre: string }) {
  const [etat, action, enCours] = useActionState(ajouterProspects.bind(null, offre), undefined);
  if (!fiches.length) return <p className="vide">Aucune entreprise trouvée avec ces critères.</p>;
  return (
    <form action={action} style={{ display: "grid", gap: 12 }}>
      <p>{total.toLocaleString("fr-FR")} entreprises trouvées. Cochez celles à appeler.</p>
      <div className="tableau"><table>
        <thead><tr><th></th><th>Entreprise</th><th>Adresse</th><th>Dirigeant</th><th>SIRET</th></tr></thead>
        <tbody>{fiches.map(({ connu, ...f }) => (
          <tr key={f.siret}>
            <td>{!connu && <input type="checkbox" name="fiche" value={JSON.stringify(f)} aria-label={`Choisir ${f.nom}`} style={{ width: "auto" }} />}</td>
            <td><b>{f.nom}</b>{connu && <> <span className="pastille ok">déjà dans le Cockpit</span></>}</td>
            <td>{f.adresse ?? f.ville ?? "—"}</td><td>{f.dirigeant ?? "—"}</td><td>{f.siret}</td>
          </tr>
        ))}</tbody>
      </table></div>
      <Retour etat={etat} />
      <div><button className="bouton principal" disabled={enCours}>Ajouter les entreprises cochées à appeler</button></div>
    </form>
  );
}
