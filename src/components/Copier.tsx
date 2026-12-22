"use client";
import { useState } from "react";

export default function Copier({ texte, nom }: { texte: string; nom: string }) {
  const [etat, setEtat] = useState("Copier");
  return (
    <button type="button" className="bouton petit" aria-label={`Copier : ${nom}`} onClick={async () => {
      try { await navigator.clipboard.writeText(texte); setEtat("Copié"); } catch { setEtat("Échec"); }
      setTimeout(() => setEtat("Copier"), 1500);
    }}>{etat}</button>
  );
}
