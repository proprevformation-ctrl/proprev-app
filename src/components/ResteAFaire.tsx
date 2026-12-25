"use client";

export type Reste = { id: string; titre: string; details: string[] };

/** Tout ce qui manque, en rouge. Un clic descend à la fiche concernée et l'ouvre. */
export default function ResteAFaire({ titre, liste }: { titre: string; liste: Reste[] }) {
  return (
    <div className="message erreur">
      <b>{titre}</b>
      <ul className="liste">{liste.map((r, i) => (
        <li key={i}><a href={`#${r.id}`} onClick={() => { const e = document.getElementById(r.id); if (e instanceof HTMLDetailsElement) e.open = true; }}><b>{r.titre}</b></a> : {r.details.join(" ")}</li>
      ))}</ul>
    </div>
  );
}
