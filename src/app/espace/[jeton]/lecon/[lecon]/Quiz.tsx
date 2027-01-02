"use client";
import { useState, useTransition } from "react";
import { repondreQuiz } from "./actions";

type Q = { enonce: string; choix: string[]; plusieurs: boolean };
type R = Awaited<ReturnType<typeof repondreQuiz>>;

export default function Quiz({ jeton, lecon, seuil, questions }: { jeton: string; lecon: string; seuil: number; questions: Q[] }) {
  const [rep, setRep] = useState<number[][]>(questions.map(() => []));
  const [res, setRes] = useState<R | null>(null);
  const [enCours, lancer] = useTransition();
  const note = res && "score" in res ? res : null;
  const cocher = (i: number, j: number, oui: boolean) => setRep((r) => r.map((x, k) => k !== i ? x : questions[i].plusieurs ? (oui ? [...x, j] : x.filter((n) => n !== j)) : [j]));
  return (
    <form className="quiz" onSubmit={(e) => { e.preventDefault(); lancer(async () => setRes(await repondreQuiz(jeton, lecon, rep))); }}>
      {questions.map((q, i) => (
        <fieldset key={i} disabled={!!note}>
          <legend><b>{i + 1}. {q.enonce}</b> {q.plusieurs && <span className="discret">(plusieurs réponses)</span>}</legend>
          {q.choix.map((c, j) => <label key={j} className="coche"><input type={q.plusieurs ? "checkbox" : "radio"} name={`q${i}`} checked={rep[i].includes(j)} onChange={(e) => cocher(i, j, e.target.checked)} /> {c}</label>)}
          {note && <span><span className={"pastille " + (note.justes![i] ? "ok" : "crit")}>{note.justes![i] ? "juste" : "à revoir"}</span>{note.explications![i] && <> {note.explications![i]}</>}</span>}
        </fieldset>
      ))}
      {!note && <p className="discret">{rep.filter((r) => r.length).length} réponse(s) sur {questions.length}</p>}
      {res && "erreur" in res && <p className="message erreur">{res.erreur}</p>}
      {note ? <>
        <p className={"message " + (note.reussi ? "ok" : "alerte")} role="status"><b>{note.score} %.</b> {note.reussi ? "Bravo, le quiz est réussi." : `Il faut ${seuil} % pour réussir. Relisez les leçons et recommencez.`}</p>
        <button type="button" className="bouton" onClick={() => { setRes(null); setRep(questions.map(() => [])); }}>Recommencer</button>
      </> : <button className="bouton principal" disabled={enCours || rep.some((r) => !r.length)}>{enCours ? "Correction…" : "Valider mes réponses"}</button>}
    </form>
  );
}
