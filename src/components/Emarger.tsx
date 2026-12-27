"use client";
import { useState } from "react";
import Pad from "./Pad";

type P = { cle: string; nom: string; role: "apprenant" | "formateur" };

/** Choisir son nom dans la liste (QR code, tablette) ou signer directement (lien personnel), puis signer. */
export default function Emarger({ seance, passe, jeton, personnes, retour, libelleRetour = "Retour" }: { seance: string; passe?: string; jeton?: string; personnes: P[]; retour?: string; libelleRetour?: string }) {
  const [choix, setChoix] = useState<P | null>(jeton ? personnes[0] : null);
  const [trace, setTrace] = useState<string | null>(null);
  const [signes, setSignes] = useState<string[]>([]);
  const [etat, setEtat] = useState<"" | "envoi" | "ok">("");
  const [erreur, setErreur] = useState("");
  const tablette = passe?.startsWith("tablette.");

  async function signer() {
    if (!choix || !trace) return;
    setEtat("envoi"); setErreur("");
    const r = await fetch("/api/emarger", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ seance, passe, jeton, personne: choix.cle, signature: trace }),
    }).catch(() => null);
    if (r?.ok) { setSignes((s) => [...s, choix.cle]); setEtat("ok"); return; }
    const j = await r?.json().catch(() => null);
    setErreur(j?.erreur ?? "Pas de réseau. Votre signature n'est pas enregistrée : réessayez."); setEtat("");
  }

  if (etat === "ok") return (
    <section className="panneau" style={{ display: "grid", gap: 12 }}>
      <p className="message ok"><b>C&apos;est signé.</b> Merci {choix?.nom}, votre signature est enregistrée.{choix?.role === "apprenant" && " Le formateur confirmera votre présence."}</p>
      {tablette && <button className="bouton principal" onClick={() => { setChoix(null); setTrace(null); setEtat(""); }}>Personne suivante</button>}
      {retour && <a className="bouton" href={retour}>{libelleRetour}</a>}
    </section>
  );
  if (!choix) {
    const reste = personnes.filter((p) => !signes.includes(p.cle));
    return (
      <section className="panneau" style={{ display: "grid", gap: 10 }}>
        <h2>Qui êtes-vous ?</h2>
        {reste.map((p) => <button key={p.cle} className="bouton choix" onClick={() => setChoix(p)}>{p.nom}{p.role === "formateur" && <span className="pastille info">formateur</span>}</button>)}
        {!reste.length && <p className="message ok">Tout le monde a signé.</p>}
        {reste.length > 0 && <p className="discret">Votre nom n&apos;est pas dans la liste ? Prévenez votre formateur.</p>}
        {retour && <a className="bouton" href={retour}>Retour</a>}
      </section>
    );
  }
  return (
    <section className="panneau" style={{ display: "grid", gap: 12 }}>
      <h2>{choix.nom}</h2>
      <Pad onChange={setTrace} />
      {erreur && <p className="message erreur">{erreur}</p>}
      <button className="bouton principal" disabled={!trace || etat === "envoi"} onClick={signer}>{etat === "envoi" ? "Enregistrement…" : "Je signe ma présence"}</button>
      {!jeton && <button className="bouton" onClick={() => { setChoix(null); setTrace(null); setErreur(""); }}>Ce n&apos;est pas moi</button>}
      <p className="discret">Signez seulement pour vous. L&apos;heure, l&apos;adresse IP et le type d&apos;appareil sont enregistrés comme preuve de présence pour le financeur.</p>
    </section>
  );
}
