"use client";
import { useState } from "react";
import type { Champ, Donnees } from "@/data/alternance";
import { BLOCS_DEMANDE, BLOCS_ENTREPRISE, BLOCS_PARTICULIER, BLOCS_SALARIE, BLOCS_STAGIAIRE } from "@/data/pdc";
import { erreursChamps, estRequis } from "@/lib/alternance/controles";

const PARTIES = { opco: BLOCS_DEMANDE, entreprise: BLOCS_ENTREPRISE, particulier: BLOCS_PARTICULIER, salarie: BLOCS_SALARIE, stagiaire: BLOCS_STAGIAIRE };
const OUINON = { oui: "Oui", non: "Non" };
const court = (c: Champ) => c.type === "date" || c.type === "heure";

/**
 * Champs d'une demande PDC, selon qui paie : OPCO, société ou particulier. Chaque erreur s'affiche en rouge sous sa case, dès qu'on la quitte, et n'empêche jamais d'enregistrer.
 * `dejaEnregistre` : la fiche a déjà été enregistrée, les oublis se voient tout de suite.
 */
export default function ChampsPdc({ partie, d, opco, dejaEnregistre = false }: { partie: keyof typeof PARTIES; d: Donnees; opco?: string; dejaEnregistre?: boolean }) {
  const [v, setV] = useState<Donnees>(d), [vus, setVus] = useState<ReadonlySet<string>>(new Set()), [modifie, setModifie] = useState(false);
  const blocs = PARTIES[partie], tout = opco ? { ...v, opco } : v, erreurs = erreursChamps(blocs, tout);
  return (
    <>
      {blocs.map((b) => (
        <fieldset key={b.titre} className="form bloc plein">
          <legend>{b.titre}</legend>
          {b.aide && <p className="discret plein">{b.aide}</p>}
          {b.champs.map((c) => {
            const requis = estRequis(c, tout), valeur = v[c.k] ?? "", options = c.options ?? (c.type === "ouinon" ? OUINON : null);
            const faux = erreurs.filter((e) => e.k === c.k).map((e) => e.t), montrer = dejaEnregistre || vus.has(c.k);
            const rouge = !montrer ? [] : requis && !valeur.trim() ? ["À remplir."] : faux;
            const props = {
              name: c.k, value: valeur, "aria-invalid": rouge.length ? true : undefined, "aria-required": requis || undefined,
              "aria-describedby": [c.aide && `aide-${c.k}`, rouge.length && `erreur-${c.k}`].filter(Boolean).join(" ") || undefined,
              onChange: (e: { target: { value: string } }) => { setV({ ...v, [c.k]: e.target.value }); setModifie(true); },
              onBlur: () => setVus((x) => (x.has(c.k) ? x : new Set(x).add(c.k))),
            };
            return (
              <label key={c.k} className={c.type === "long" ? "plein" : undefined}>
                {/* une case date ou heure ne peut pas contenir de texte : le mot va à côté du titre */}
                <span>{c.l}{requis ? " *" : court(c) ? " (facultatif)" : ""}</span>
                {options ? (
                  <select {...props}><option value="">{requis ? "À choisir" : "Facultatif"}</option>{Object.entries(options).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                ) : c.type === "long" ? <textarea {...props} maxLength={8000} placeholder={requis ? undefined : "Facultatif"} />
                  : <input {...props} maxLength={c.max ?? 200} placeholder={requis ? undefined : "Facultatif"} type={c.type === "date" ? "date" : c.type === "heure" ? "time" : "text"} inputMode={c.type === "nombre" ? "decimal" : c.type === "email" ? "email" : undefined} />}
                {rouge.length > 0 && <small id={`erreur-${c.k}`} className="faute">{rouge.join(" ")}</small>}
                {c.aide && <small id={`aide-${c.k}`} className="discret">{c.aide}</small>}
              </label>
            );
          })}
        </fieldset>
      ))}
      {modifie && <p className="discret plein" role="status">Pas encore enregistré : cliquez sur le bouton ci-dessous.</p>}
    </>
  );
}
