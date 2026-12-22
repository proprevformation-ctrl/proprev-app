import { dateFr } from "@/lib/format";
import type { Source } from "@/lib/assistant/verdict";

export const ETATS: Record<string, [string, string]> = {
  repondu: ["Réponse sourcée", "ok"], a_confirmer: ["À confirmer par la direction", "warn"], direction: ["Transmise à la direction", "info"],
  traite: ["Réponse de la direction", "ok"], precision: ["À préciser", ""],
};

type Props = { statut: string; reponse: string | null; motif: string | null; sources: Source[]; reponseDirection?: string | null; sansEtat?: boolean };

export default function Reponse({ statut, reponse, motif, sources, reponseDirection, sansEtat }: Props) {
  const [libelle, ton] = ETATS[statut] ?? [statut, ""];
  return (
    <div className="reponse">
      {!sansEtat && <p><span className={`pastille ${ton}`}>{libelle}</span></p>}
      {reponseDirection && <p className="texte"><b>{reponseDirection}</b></p>}
      {statut === "a_confirmer" && <p className="message alerte">Attendez l&apos;avis de la direction avant d&apos;agir. {motif}</p>}
      {statut === "direction" && <p>Je ne suis pas certain de la réponse, donc je ne vous en donne pas. La direction a votre question. {motif}</p>}
      {reponse && !reponseDirection && <p className="texte">{reponse}</p>}
      {reponse && reponseDirection && <details><summary>Ce que l&apos;assistant avait trouvé</summary><p className="texte">{reponse}</p></details>}
      {sources.length > 0 && (
        <details open={statut !== "traite"}>
          <summary>Sources ({sources.length})</summary>
          <ul className="sources">{sources.map((s, i) => (
            <li key={i}>
              {s.lien ? <a href={s.lien} target="_blank" rel="noreferrer">{s.titre}</a> : <b>{s.titre}</b>}
              {s.modifie_le && <span className="discret"> · {dateFr(s.modifie_le)}</span>}
              <br /><q>{s.extrait}</q>
            </li>
          ))}</ul>
        </details>
      )}
    </div>
  );
}
