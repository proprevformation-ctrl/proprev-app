import type { ReactNode } from "react";
import { decouper } from "@/lib/activites";
import Activite from "./Activite";
import ImageCours from "./ImageCours";

const LIEN = /^\[([^\]\n]+)\]\((https:\/\/[^\s()]+)\)$/;
/** Gras et liens https (« [texte](https://…) ») seulement : tout le reste est affiché tel quel, jamais interprété comme du HTML. */
const ligne = (t: string): ReactNode[] => t.split(/(\*\*[^*\n]+\*\*|\[[^\]\n]+\]\(https:\/\/[^\s()]+\))/).map((x, i) => {
  if (/^\*\*.+\*\*$/.test(x)) return <strong key={i}>{x.slice(2, -2)}</strong>;
  const m = LIEN.exec(x);
  return m ? <a key={i} href={m[2]} target="_blank" rel="noopener noreferrer">{m[1]}</a> : x;
});
const cases = (l: string) => l.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

function blocs(texte: string): ReactNode[] {
  // une liste collée au paragraphe qui la précède devient un bloc à part
  return texte.replace(/^(?!- )(.*\S.*)\n(?=- )/gm, "$1\n\n").split(/\n\s*\n/).filter((b) => b.trim()).map((b, i) => {
    const l = b.replace(/^\n+|\s+$/g, "").split("\n");
    if (l.length === 1 && l[0].startsWith("### ")) return <h3 key={i}>{ligne(l[0].slice(4))}</h3>;
    if (l.length === 1 && l[0].startsWith("## ")) return <h2 key={i}>{ligne(l[0].slice(3))}</h2>;
    if (l.length > 2 && l.every((x) => x.startsWith("|")) && /^\|[\s:|-]+\|$/.test(l[1])) return (
      <div key={i} className="tableau"><table><thead><tr>{cases(l[0]).map((c, j) => <th key={j}>{ligne(c)}</th>)}</tr></thead>
        <tbody>{l.slice(2).map((r, k) => <tr key={k}>{cases(r).map((c, j) => <td key={j}>{ligne(c)}</td>)}</tr>)}</tbody></table></div>
    );
    if (l.every((x) => x.startsWith("> "))) return <p key={i} className="encadre">{ligne(l.map((x) => x.slice(2)).join("\n"))}</p>;
    if (l.every((x) => x.startsWith("- "))) return <ul key={i}>{l.map((x, j) => <li key={j}>{ligne(x.slice(2))}</li>)}</ul>;
    if (l.every((x) => /^\d+\. /.test(x))) return <ol key={i} start={parseInt(l[0])}>{l.map((x, j) => <li key={j}>{ligne(x.replace(/^\d+\. /, ""))}</li>)}</ol>;
    return <p key={i}>{ligne(l.join("\n"))}</p>;
  });
}

/**
 * Texte d'une leçon avec une mise en forme simple : titres (##), listes (-, 1.), tableaux (|), encadrés (>), gras (**), liens vers les sources ([texte](https://…)),
 * correction à ouvrir (« :::correction »), activités (« :::tri », voir src/lib/activites.ts) et images (« ![légende](nom) »).
 * Un texte sans ces signes garde ses retours à la ligne.
 */
export default function Lecture({ texte }: { texte: string }) {
  return <div className="lecture">{decouper(texte).parties.map((p, i) =>
    p.genre === "activite" ? <Activite key={i} a={p.activite} />
      : p.genre === "image" ? <ImageCours key={i} nom={p.nom} legende={p.legende} priorite={i === 0} />
        : p.genre === "correction" ? <details key={i}><summary><b>Voir la correction</b></summary><div>{blocs(p.texte)}</div></details>
          : <div key={i} style={{ display: "contents" }}>{blocs(p.texte)}</div>)}</div>;
}
