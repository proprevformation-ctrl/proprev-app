import { dateFr } from "@/lib/format";
import type { Source } from "@/lib/assistant/verdict";
import { choisirSuite } from "./actions";

export const ETATS: Record<string, [string, string]> = {
  en_attente: ["Réponse en préparation", "info"], trouve: ["Réponse trouvée", "ok"],
  repondu: ["Réponse sourcée", "ok"], a_confirmer: ["À confirmer par la direction", "warn"], direction: ["Transmise à la direction", "info"],
  traite: ["Réponse de la direction", "ok"], precision: ["À préciser", ""],
};

export type Extrait = { titre: string; lien: string | null; texte: string; modifie_le: string | null };
export type LigneQuestion = {
  id: string; auteur: string; question: string; statut: string; reponse: string | null; motif: string | null;
  sources: Source[]; extraits: Extrait[]; reponse_direction: string | null; created_at: string;
};

function Liste({ elements }: { elements: { titre: string; lien: string | null; modifie_le: string | null; texte: string }[] }) {
  return (
    <ul className="sources">{elements.map((s, i) => (
      <li key={i}>
        {s.lien ? <a href={s.lien} target="_blank" rel="noreferrer">{s.titre}</a> : <b>{s.titre}</b>}
        {s.modifie_le && <span className="discret"> · {dateFr(s.modifie_le)}</span>}
        <blockquote>{s.texte}</blockquote>
      </li>
    ))}</ul>
  );
}

/** Contenu d'une question. `auteur` : la personne connectée peut choisir la suite. */
export default function Reponse({ q, auteur = false, relie = true }: { q: LigneQuestion; auteur?: boolean; relie?: boolean }) {
  const attente = q.statut === "en_attente";
  return (
    <div className="reponse">
      {q.reponse_direction && <p className="texte"><b>{q.reponse_direction}</b></p>}
      {q.statut === "a_confirmer" && auteur && <p className="message alerte">Attendez l&apos;avis de la direction avant d&apos;agir. {q.motif}</p>}
      {q.statut === "direction" && auteur && <p>La réponse n&apos;est pas certaine, donc l&apos;assistant n&apos;en donne pas. La direction a votre question. {q.motif}</p>}
      {q.reponse && !q.reponse_direction && <p className="texte">{q.reponse}</p>}
      {q.reponse && q.reponse_direction && <details><summary>Ce que l&apos;assistant avait trouvé</summary><p className="texte">{q.reponse}</p></details>}
      {q.sources.length > 0 && <details open={!q.reponse_direction}><summary>Sources ({q.sources.length})</summary><Liste elements={q.sources.map((s) => ({ ...s, texte: s.extrait }))} /></details>}
      {q.sources.length === 0 && q.extraits.length > 0 && (
        <details open={attente || q.statut === "trouve"}>
          <summary>Passages les plus proches dans vos documents ({q.extraits.length})</summary>
          <Liste elements={q.extraits} />
        </details>
      )}
      {attente && !q.extraits.length && <p>Aucun document ne parle de ce sujet avec ces mots.</p>}
      {attente && auteur && <p className="discret">Ces passages sont recopiés tels quels. {relie ? "Claude rédige une réponse à son prochain passage, en semaine et en journée ; vous recevrez un mail. Si c'est pressé, demandez à la direction." : "Claude n'est pas encore relié : si les passages ne suffisent pas, demandez à la direction."}</p>}
      {auteur && (
        <div className="barre">
          {attente && q.extraits.length > 0 && <form action={choisirSuite.bind(null, q.id, "trouve")}><button className="bouton petit">J&apos;ai ma réponse</button></form>}
          {["en_attente", "trouve", "repondu", "precision"].includes(q.statut) && <form action={choisirSuite.bind(null, q.id, "direction")}><button className="bouton petit">Demander à la direction</button></form>}
        </div>
      )}
    </div>
  );
}
