"use client";
import { useRef, useState, type ReactNode } from "react";
import { bonCalcul, melanger, nombre, TYPES_ACTIVITE, type Activite as A, type TypeActivite } from "@/lib/activites";

const SIGNES: Record<TypeActivite, string> = { cartes: "🃏", tri: "🗂️", ordre: "🔢", vraifaux: "⚖️", calcul: "🧮", choix: "🧭" };
type P<T extends TypeActivite> = { a: Extract<A, { type: T }> };

/** Retour immédiat, annoncé aux lecteurs d'écran. */
const Retour = ({ bon, children }: { bon: boolean; children: ReactNode }) => <p className={"retour " + (bon ? "ok" : "non")}><b>{bon ? "Juste." : "Pas tout à fait."}</b> {children}</p>;
const Bilan = ({ justes, total, recommencer }: { justes: number; total: number; recommencer: () => void }) => (
  <div className="bilan" role="status"><span className="etoiles" aria-hidden>{justes === total ? "★★★" : justes >= total * 0.6 ? "★★☆" : "★☆☆"}</span>
    <b>{justes} sur {total}</b> {justes === total ? "Sans faute, bravo !" : justes >= total * 0.6 ? "Bien joué." : "Relisez la leçon, puis rejouez."}
    <button type="button" className="bouton petit" onClick={recommencer}>Rejouer</button></div>
);
const Points = ({ n, total }: { n: number; total: number }) => <p className="discret">{n} sur {total}</p>;

function Cartes({ a }: P<"cartes">) {
  const [vues, setVues] = useState<number[]>([]), [ouvertes, setOuvertes] = useState<number[]>([]);
  const tourner = (i: number) => { setOuvertes((o) => o.includes(i) ? o.filter((x) => x !== i) : [...o, i]); setVues((v) => v.includes(i) ? v : [...v, i]); };
  return <>
    <p className="discret">Cherchez la réponse dans votre tête, puis retournez la carte.</p>
    <div className="jeuCartes">{a.cartes.map((c, i) => { const o = ouvertes.includes(i); return (
      <button type="button" key={i} className={"carteJeu" + (o ? " ouverte" : "")} aria-expanded={o} onClick={() => tourner(i)}>
        <span>{c.recto}</span>{o ? <b>{c.verso}</b> : <small>Retourner</small>}
      </button>); })}</div>
    <p className="discret" role="status">{vues.length === a.cartes.length ? "Toutes les cartes sont vues. Refaites un tour sans regarder !" : `${vues.length} carte(s) vue(s) sur ${a.cartes.length}`}</p>
  </>;
}

/** Une question à la fois : sert au tri et au vrai ou faux. */
function UneParUne({ items, options, explication }: { items: { texte: string; bonne: number; apres?: string }[]; options: string[]; explication?: string }) {
  const [n, setN] = useState(0), [rep, setRep] = useState<number | null>(null), [justes, setJustes] = useState(0);
  const suite = useRef<HTMLDivElement>(null);
  const x = items[n];
  if (!x) return <>
    <Bilan justes={justes} total={items.length} recommencer={() => { setN(0); setRep(null); setJustes(0); }} />
    {explication && <p>{explication}</p>}
  </>;
  return <div ref={suite} tabIndex={-1} className="uneParUne">
    <Points n={n + 1} total={items.length} />
    <p className="aTrier">{x.texte}</p>
    <div className="options" role="group" aria-label="Votre réponse">{options.map((o, j) => (
      <button type="button" key={j} className={"bouton" + (rep === null ? "" : j === x.bonne ? " juste" : j === rep ? " faux" : "")} disabled={rep !== null} onClick={() => { setRep(j); if (j === x.bonne) setJustes(justes + 1); }}>{o}</button>
    ))}</div>
    <div aria-live="polite">{rep !== null && <><Retour bon={rep === x.bonne}>{x.apres ?? (rep === x.bonne ? "" : `Réponse : ${options[x.bonne]}.`)}</Retour>
      <button type="button" className="bouton principal" onClick={() => { setN(n + 1); setRep(null); suite.current?.focus(); }}>{n + 1 < items.length ? "Suivant" : "Voir mon résultat"}</button></>}</div>
  </div>;
}

function Ordre({ a }: P<"ordre">) {
  const depart = melanger(a.etapes, a.etapes.join());
  const [pris, setPris] = useState<number[]>([]), [erreurs, setErreurs] = useState(0), [faux, setFaux] = useState<number | null>(null);
  const fini = pris.length === a.etapes.length;
  const choisir = (i: number) => { if (i === pris.length) { setPris([...pris, i]); setFaux(null); } else { setErreurs(erreurs + 1); setFaux(i); } };
  return <>
    {!fini && <p className="discret">Touchez les étapes dans le bon ordre.</p>}
    {pris.length > 0 && <ol className="rangees">{pris.map((i) => <li key={i}>{a.etapes[i]}</li>)}</ol>}
    <div className="options colonne1">{depart.filter((i) => !pris.includes(i)).map((i) => <button type="button" key={i} className={"bouton" + (faux === i ? " faux" : "")} onClick={() => choisir(i)}>{a.etapes[i]}</button>)}</div>
    <div aria-live="polite">{faux !== null && <p className="retour non">Une autre étape vient avant celle-ci.</p>}</div>
    {fini && <><div className="bilan" role="status"><span className="etoiles" aria-hidden>{erreurs === 0 ? "★★★" : erreurs < 3 ? "★★☆" : "★☆☆"}</span><b>Ordre retrouvé</b> {erreurs ? `avec ${erreurs} essai(s) en trop.` : "du premier coup, bravo !"}<button type="button" className="bouton petit" onClick={() => { setPris([]); setErreurs(0); }}>Rejouer</button></div>{a.explication && <p>{a.explication}</p>}</>}
  </>;
}

function Calcul({ a }: P<"calcul">) {
  const [v, setV] = useState<string[]>(a.items.map(() => "")), [essais, setEssais] = useState<number[]>(a.items.map(() => 0)), [ok, setOk] = useState<boolean[]>(a.items.map(() => false));
  const verifier = (i: number) => { const n = nombre(v[i]); if (n === null) return; setEssais(essais.map((x, k) => k === i ? x + 1 : x)); setOk(ok.map((x, k) => k === i ? bonCalcul(n, a.items[i].reponse) : x)); };
  return <div className="calculs">{a.items.map((x, i) => (
    <form key={i} onSubmit={(e) => { e.preventDefault(); verifier(i); }}>
      <label><span>{x.question}</span><span className="saisie"><input inputMode="decimal" autoComplete="off" value={v[i]} disabled={ok[i]} onChange={(e) => setV(v.map((y, k) => k === i ? e.target.value : y))} /> {x.unite}</span></label>
      {!ok[i] && <button className="bouton" disabled={nombre(v[i]) === null}>Vérifier</button>}
      <div aria-live="polite">{essais[i] > 0 && <Retour bon={ok[i]}>{ok[i] || essais[i] > 1 ? x.explication : "Reprenez votre calcul, puis réessayez."}</Retour>}</div>
    </form>
  ))}{ok.every(Boolean) && <div className="bilan" role="status"><span className="etoiles" aria-hidden>★★★</span><b>Défi réussi.</b></div>}</div>;
}

function Choix({ a }: P<"choix">) {
  const ordre = melanger(a.options, a.situation), [vus, setVus] = useState<number[]>([]);
  const dernier = vus.at(-1);
  return <>
    <p className="situation">{a.situation}</p>
    <div className="options colonne1" role="group" aria-label="Votre décision">{ordre.map((i) => <button type="button" key={i} className={"bouton" + (vus.includes(i) ? a.options[i].bon ? " juste" : " faux" : "")} aria-pressed={dernier === i} onClick={() => setVus([...vus.filter((x) => x !== i), i])}>{a.options[i].texte}</button>)}</div>
    <div aria-live="polite">{dernier !== undefined && <><p className={"retour " + (a.options[dernier].bon ? "ok" : "non")}><b>Ce qui se passe :</b> {a.options[dernier].suite}</p>
      <p className="discret">{a.options[dernier].bon ? "Essayez aussi les autres décisions pour voir leurs conséquences." : "Essayez une autre décision."}</p></>}</div>
  </>;
}

export default function Activite({ a }: { a: A }) {
  return (
    <section className={"activite " + a.type} aria-label={`${TYPES_ACTIVITE[a.type]} : ${a.consigne}`}>
      <header><span className="signe" aria-hidden>{SIGNES[a.type]}</span><div><small>{TYPES_ACTIVITE[a.type]}</small><h3>{a.consigne}</h3></div></header>
      {a.type === "cartes" && <Cartes a={a} />}
      {a.type === "tri" && <UneParUne options={a.categories} explication={a.explication} items={melanger(a.items, a.consigne).map((i) => ({ texte: a.items[i].texte, bonne: a.items[i].categorie }))} />}
      {a.type === "vraifaux" && <UneParUne options={["Vrai", "Faux"]} items={a.items.map((x) => ({ texte: x.texte, bonne: x.vrai ? 0 : 1, apres: x.explication }))} />}
      {a.type === "ordre" && <Ordre a={a} />}
      {a.type === "calcul" && <Calcul a={a} />}
      {a.type === "choix" && <Choix a={a} />}
    </section>
  );
}
