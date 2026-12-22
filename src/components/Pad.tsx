"use client";
import { useEffect, useRef } from "react";

/** Zone de signature au doigt ou à la souris. Rend l'image PNG à chaque trait terminé, ou null si effacée. */
export default function Pad({ onChange }: { onChange: (png: string | null) => void }) {
  const toile = useRef<HTMLCanvasElement>(null);
  const rappel = useRef(onChange);
  useEffect(() => { rappel.current = onChange; });

  useEffect(() => {
    const c = toile.current!;
    const ctx = c.getContext("2d")!;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    c.width = c.clientWidth * ratio;
    c.height = c.clientHeight * ratio;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#10233f";
    let dessine = false, trace = false;
    const pos = (e: PointerEvent) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const bas = (e: PointerEvent) => { dessine = true; const [x, y] = pos(e); ctx.beginPath(); ctx.moveTo(x, y); };
    const bouge = (e: PointerEvent) => { if (!dessine) return; const [x, y] = pos(e); ctx.lineTo(x, y); ctx.stroke(); trace = true; };
    const haut = () => { if (dessine && trace) rappel.current(c.toDataURL("image/png")); dessine = false; };
    c.addEventListener("pointerdown", bas);
    c.addEventListener("pointermove", bouge);
    window.addEventListener("pointerup", haut);
    window.addEventListener("pointercancel", haut);
    return () => {
      c.removeEventListener("pointerdown", bas); c.removeEventListener("pointermove", bouge);
      window.removeEventListener("pointerup", haut); window.removeEventListener("pointercancel", haut);
    };
  }, []);

  function effacer() {
    const c = toile.current!;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    onChange(null);
  }

  return (
    <>
      <canvas ref={toile} className="pad" aria-label="Zone de signature : tracez votre signature avec le doigt ou la souris" />
      <div className="barre"><button type="button" className="bouton petit" onClick={effacer}>Effacer</button><span className="discret">Signez avec le doigt ou la souris.</span></div>
    </>
  );
}
