"use client";
import { useState } from "react";

export default function CopierLien({ url, nom }: { url: string; nom: string }) {
  const [ok, setOk] = useState(false);
  return <button type="button" className="bouton petit" aria-label={`Copier le lien de ${nom}`} onClick={async () => { try { await navigator.clipboard.writeText(url); setOk(true); } catch { window.prompt("Copiez ce lien :", url); } }}>{ok ? "Copié" : "Copier le lien"}</button>;
}
