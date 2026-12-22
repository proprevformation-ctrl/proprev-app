"use client";
import { useEffect } from "react";

/** Signale au serveur, toutes les 30 secondes, que la leçon est affichée à l'écran. */
export default function Temps({ jeton, lecon }: { jeton: string; lecon: string }) {
  useEffect(() => {
    const battre = () => {
      if (document.visibilityState !== "visible") return;
      fetch(`/api/espace/${jeton}/temps`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lecon }), keepalive: true }).catch(() => {});
    };
    battre();
    const t = setInterval(battre, 30_000);
    return () => clearInterval(t);
  }, [jeton, lecon]);
  return null;
}
