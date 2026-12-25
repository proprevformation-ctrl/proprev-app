import type { Bloc, Donnees } from "@/data/alternance";

const OUINON = { oui: "Oui", non: "Non" };

/** Affiche les champs d'une partie du contrat. `strict` rend obligatoires les champs toujours demandés. */
export default function ChampsAlternance({ blocs, d, strict = false }: { blocs: Bloc[]; d: Donnees; strict?: boolean }) {
  return blocs.map((b) => (
    <fieldset key={b.titre} className="form bloc plein">
      <legend>{b.titre}</legend>
      {b.aide && <p className="discret plein">{b.aide}</p>}
      {b.champs.map((c) => {
        const options = c.options ?? (c.type === "ouinon" ? OUINON : null), requis = strict && c.requis === true;
        const aide = c.aide ? `aide-${c.k}` : undefined;
        return (
          <label key={c.k} className={c.type === "long" ? "plein" : undefined}>
            <span>{c.l}{c.requis === true && " *"}</span>
            {options ? (
              <select name={c.k} defaultValue={d[c.k] ?? ""} required={requis} aria-describedby={aide}>
                <option value="">À choisir</option>
                {Object.entries(options).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            ) : c.type === "long" ? (
              <textarea name={c.k} defaultValue={d[c.k] ?? ""} required={requis} maxLength={8000} aria-describedby={aide} />
            ) : (
              <input name={c.k} defaultValue={d[c.k] ?? ""} required={requis} maxLength={c.max ?? 200} aria-describedby={aide}
                type={c.type === "date" ? "date" : c.type === "email" ? "email" : c.type === "heure" ? "time" : "text"} inputMode={c.type === "nombre" ? "decimal" : undefined} />
            )}
            {c.aide && <small id={aide} className="discret">{c.aide}</small>}
          </label>
        );
      })}
    </fieldset>
  ));
}
