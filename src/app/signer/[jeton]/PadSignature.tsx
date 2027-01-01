"use client";
import Link from "next/link";
import { useState } from "react";
import Pad from "@/components/Pad";

export default function PadSignature({ jeton, plusieurs, equipe }: { jeton: string; plusieurs: boolean; equipe?: boolean }) {
  const [trace, setTrace] = useState<string | null>(null);
  const [accord, setAccord] = useState(false);
  const [etat, setEtat] = useState<"" | "envoi" | "ok" | "erreur">("");
  const [msg, setMsg] = useState("");

  async function signer() {
    setEtat("envoi");
    const r = await fetch(`/api/signer/${jeton}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ signature: trace, accord }),
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok) { setEtat("ok"); setMsg(plusieurs ? "Merci, votre signature est enregistrée. Vous recevrez la copie finale quand toutes les parties auront signé." : "Merci, le document est signé. Une copie signée vous est envoyée par e-mail."); }
    else { setEtat("erreur"); setMsg(j.erreur ?? "La signature n'a pas pu être enregistrée. Réessayez."); }
  }

  if (etat === "ok") return <><p className="message ok">{msg}</p>{equipe && <p><Link className="bouton principal" href="/qualiopi/signatures">Revenir à mes signatures</Link></p>}</>;
  return (
    <section className="panneau" style={{ display: "grid", gap: 12 }}>
      <h2>Votre signature</h2>
      <Pad onChange={setTrace} />
      <label style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={accord} onChange={(e) => setAccord(e.target.checked)} style={{ width: "auto" }} /> J&apos;ai lu le document et je l&apos;accepte.</label>
      {etat === "erreur" && <p className="message erreur">{msg}</p>}
      <button className="bouton principal" disabled={!trace || !accord || etat === "envoi"} onClick={signer}>{etat === "envoi" ? "Enregistrement…" : "Signer le document"}</button>
    </section>
  );
}
