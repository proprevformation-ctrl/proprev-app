"use client";
import { useEffect, useRef, useState } from "react";

export default function PadSignature({ jeton }: { jeton: string }) {
  const toile = useRef<HTMLCanvasElement>(null);
  const [trace, setTrace] = useState(false);
  const [accord, setAccord] = useState(false);
  const [etat, setEtat] = useState<"" | "envoi" | "ok" | "erreur">("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    const c = toile.current!;
    const ctx = c.getContext("2d")!;
    const ratio = window.devicePixelRatio || 1;
    c.width = c.clientWidth * ratio;
    c.height = c.clientHeight * ratio;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#10233f";
    let dessine = false;
    const pos = (e: PointerEvent) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const bas = (e: PointerEvent) => { dessine = true; const [x, y] = pos(e); ctx.beginPath(); ctx.moveTo(x, y); };
    const bouge = (e: PointerEvent) => { if (!dessine) return; const [x, y] = pos(e); ctx.lineTo(x, y); ctx.stroke(); setTrace(true); };
    const haut = () => { dessine = false; };
    c.addEventListener("pointerdown", bas);
    c.addEventListener("pointermove", bouge);
    window.addEventListener("pointerup", haut);
    return () => { c.removeEventListener("pointerdown", bas); c.removeEventListener("pointermove", bouge); window.removeEventListener("pointerup", haut); };
  }, []);

  function effacer() {
    const c = toile.current!;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    setTrace(false);
  }

  async function signer() {
    setEtat("envoi");
    const r = await fetch(`/api/signer/${jeton}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ signature: toile.current!.toDataURL("image/png"), accord }),
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok) { setEtat("ok"); setMsg("Merci, le document est signé. Une copie signée vous est envoyée par e-mail."); }
    else { setEtat("erreur"); setMsg(j.erreur ?? "La signature n'a pas pu être enregistrée. Réessayez."); }
  }

  if (etat === "ok") return <p className="message ok">{msg}</p>;
  return (
    <section className="panneau" style={{ display: "grid", gap: 12 }}>
      <h2>Votre signature</h2>
      <canvas ref={toile} style={{ width: "100%", height: 180, border: "1px dashed var(--line)", borderRadius: 8, background: "#fff", touchAction: "none" }} aria-label="Zone de signature : tracez votre signature avec la souris ou le doigt" />
      <div className="barre"><button type="button" className="bouton petit" onClick={effacer}>Effacer</button><span className="discret">Tracez votre signature avec la souris ou le doigt.</span></div>
      <label style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={accord} onChange={(e) => setAccord(e.target.checked)} style={{ width: "auto" }} /> J&apos;ai lu le document et je l&apos;accepte.</label>
      {etat === "erreur" && <p className="message erreur">{msg}</p>}
      <button className="bouton principal" disabled={!trace || !accord || etat === "envoi"} onClick={signer}>{etat === "envoi" ? "Enregistrement…" : "Signer le document"}</button>
    </section>
  );
}
