"use client";
import { useState } from "react";
import { POSTES, type Poste } from "@/data/delegues";

type C = { id: string; nom: string; message: string | null };
const octets = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/** Bulletin de vote. Il est chiffré ici, dans l'appareil de l'élève, avant de partir. */
export default function VoterDelegues({ cle, postes, envoyer }: { cle: string; postes: { poste: Poste; candidats: C[] }[]; envoyer: (bulletin: string) => Promise<{ ok: boolean; erreur?: string }> }) {
  const [choix, setChoix] = useState<Partial<Record<Poste, string>>>({}), [etat, setEtat] = useState<"" | "relire" | "envoi" | "ok">(""), [erreur, setErreur] = useState("");
  const complet = postes.every((p) => choix[p.poste] !== undefined);
  const nom = (p: (typeof postes)[number]) => choix[p.poste] === "" ? "vote blanc" : p.candidats.find((c) => c.id === choix[p.poste])?.nom;
  async function voter() {
    setEtat("envoi"); setErreur("");
    try {
      const k = await crypto.subtle.importKey("spki", octets(cle), { name: "RSA-OAEP", hash: "SHA-256" }, false, ["encrypt"]);
      const clair = new TextEncoder().encode(JSON.stringify(Object.fromEntries(postes.map((p) => [p.poste, choix[p.poste] || null]))));
      const r = await envoyer(btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.encrypt({ name: "RSA-OAEP" }, k, clair)))));
      if (r.ok) { setEtat("ok"); return; }
      setErreur(r.erreur ?? "Votre vote n'est pas enregistré. Réessayez.");
    } catch { setErreur("Pas de réseau. Rechargez la page pour voir si votre vote est enregistré."); }
    setEtat("relire");
  }
  if (etat === "ok") return <p className="message ok" role="status"><b>A voté !</b> Votre vote est enregistré. Votre choix reste secret.</p>;
  if (etat) return (
    <div style={{ display: "grid", gap: 12 }}>
      <h3>Vérifiez votre vote</h3>
      {postes.map((p) => <p key={p.poste}>{POSTES[p.poste]} : <b>{nom(p)}</b></p>)}
      <p className="discret">Après, vous ne pourrez plus changer.</p>
      {erreur && <p className="message erreur" role="alert">{erreur}</p>}
      <div className="barre"><button className="bouton principal" disabled={etat === "envoi"} onClick={voter}>{etat === "envoi" ? "Un instant…" : "Je vote"}</button><button className="bouton" disabled={etat === "envoi"} onClick={() => { setErreur(""); setEtat(""); }}>Changer</button></div>
    </div>
  );
  return (
    <div style={{ display: "grid", gap: 18 }}>
      {postes.map((p) => <fieldset key={p.poste} className="reponses" style={{ border: 0, padding: 0, margin: 0, display: "grid", gap: 8 }}>
        <legend style={{ fontWeight: 700, marginBottom: 8 }}>{POSTES[p.poste]}</legend>
        {[...p.candidats, { id: "", nom: "Vote blanc", message: null }].map((c) => <label key={c.id} className="coche"><input type="radio" name={p.poste} checked={choix[p.poste] === c.id} onChange={() => setChoix((x) => ({ ...x, [p.poste]: c.id }))} /><span>{c.nom}{c.message && <><br /><span className="discret">{c.message}</span></>}</span></label>)}
      </fieldset>)}
      <button className="bouton principal" disabled={!complet} onClick={() => setEtat("relire")}>Continuer</button>
    </div>
  );
}
