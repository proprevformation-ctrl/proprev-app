import type { Role } from "@/data/qualiopi";
import { estChamp, estGrille, estLignes, type Reponses, type SectionPrete } from "@/lib/qualiopi/contenu";
import PieceJointe from "./PieceJointe";

/** Affiche un document : le texte pour tout le monde, les champs de `role` à remplir. `jeton` permet de joindre des fichiers. */
export default function ChampsQualiopi({ sections, role, r, pieces = [], jeton }: { sections: SectionPrete[]; role: Role; r: Reponses; pieces?: { cle: string; nom: string }[]; jeton?: string }) {
  return sections.filter((s) => !s.role || s.role === role).map((s, n) => (
    <section key={n} className="plein docSection">
      {s.titre && <h2>{s.titre}</h2>}
      {s.blocs.map((b, i) => {
        if (estGrille(b)) return b.options.length ? (
          <div key={i} className="questions">
            {b.l && <h3>{b.l}</h3>}
            {b.lignes.map((q, k) => (
              <fieldset key={k} className="question"><legend>{q}</legend>
                <div className="reponses">{b.options.map((o) => <label key={o} className="coche"><input type="radio" name={`${b.grille}.${k}`} value={o} defaultChecked={r[`${b.grille}.${k}`] === o} /> {o}</label>)}</div>
              </fieldset>
            ))}
          </div>
        ) : <ul key={i}>{b.lignes.map((x) => <li key={x}>{x}</li>)}</ul>;
        if (estLignes(b)) return (
          <div key={i} className="questions"><h3>{b.l}</h3>
            {Array.from({ length: b.n }, (_, x) => <div key={x} className="ligneSaisie">{b.colonnes.map((c, y) => <input key={y} name={`${b.lignes}.${x}.${y}`} defaultValue={r[`${b.lignes}.${x}.${y}`] ?? ""} placeholder={c} aria-label={`${b.l}, ligne ${x + 1} : ${c}`} maxLength={300} />)}</div>)}
          </div>
        );
        if (estChamp(b)) {
          const titre = `${b.l}${b.requis ? " *" : ""}`;
          if (b.type === "fichier") return jeton ? <PieceJointe key={i} jeton={jeton} cle={b.k} titre={titre} deja={pieces.filter((p) => p.cle === b.k).map((p) => p.nom)} /> : null;
          if (b.options) {
            const v = (r[b.k] ?? "").split("\n"), radio = b.type === "choix";
            return <fieldset key={i} className="question"><legend>{titre}</legend><div className="reponses">{b.options.map((o) => <label key={o} className="coche"><input type={radio ? "radio" : "checkbox"} name={b.k} value={o} defaultChecked={v.includes(o)} /> {o}</label>)}</div></fieldset>;
          }
          return (
            <label key={i} className="champDoc"><span>{titre}</span>
              {b.type === "long" ? <textarea name={b.k} defaultValue={r[b.k] ?? ""} maxLength={5000} rows={3} />
                : <input name={b.k} defaultValue={r[b.k] ?? ""} maxLength={400} type={b.type === "date" ? "date" : b.type === "email" ? "email" : "text"} inputMode={b.type === "nombre" ? "decimal" : undefined} />}
              {b.aide && <small className="discret">{b.aide}</small>}
            </label>
          );
        }
        if ("p" in b) return <p key={i}>{b.p}</p>;
        if ("ul" in b) return <ul key={i}>{b.ul.map((x) => <li key={x}>{x}</li>)}</ul>;
        if ("info" in b) return <dl key={i} className="fiche">{b.info.map(([a, c]) => <div key={a} style={{ display: "contents" }}><dt>{a}</dt><dd>{c}</dd></div>)}</dl>;
        return "tab" in b ? <div key={i} className="tableau"><table><thead><tr>{b.tab[0].map((x) => <th key={x}>{x}</th>)}</tr></thead><tbody>{b.tab.slice(1).map((l, y) => <tr key={y}>{l.map((x, z) => <td key={z}>{x}</td>)}</tr>)}</tbody></table></div> : null;
      })}
    </section>
  ));
}
