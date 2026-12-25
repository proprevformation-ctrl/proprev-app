"use client";
import { useState } from "react";

const CHAMPS = [["prenom", "Prénom *"], ["nom", "Nom *"], ["email", "E-mail"], ["venu_par", "Candidat venu par"]] as const;
type Ligne = { id: number } & Record<(typeof CHAMPS)[number][0], string>;
const vide = (id: number): Ligne => ({ id, prenom: "", nom: "", email: "", venu_par: "" });

/** Un ou plusieurs alternants pour la même société. Les réponses restent affichées si l'envoi signale une erreur. */
export default function Alternants({ max = 10 }: { max?: number }) {
  const [lignes, setLignes] = useState([vide(0)]);
  const changer = (id: number, k: string, v: string) => setLignes((l) => l.map((x) => (x.id === id ? { ...x, [k]: v } : x)));
  return (
    <>
      {lignes.map((x, i) => (
        <fieldset key={x.id} className="form bloc plein">
          <legend>Alternant {i + 1}</legend>
          {CHAMPS.map(([k, l]) => <label key={k}>{l}<input name={k} type={k === "email" ? "email" : "text"} required={k === "nom" || k === "prenom"} maxLength={120} value={x[k]} onChange={(e) => changer(x.id, k, e.target.value)} /></label>)}
          {lignes.length > 1 && <div className="plein"><button type="button" className="bouton petit" onClick={() => setLignes((l) => l.filter((y) => y.id !== x.id))}>Retirer cet alternant</button></div>}
        </fieldset>
      ))}
      {lignes.length < max && <div className="plein"><button type="button" className="bouton" onClick={() => setLignes((l) => [...l, vide(Math.max(...l.map((y) => y.id)) + 1)])}>Ajouter un alternant</button></div>}
    </>
  );
}
