"use client";
import { useState } from "react";

/** Envoi immédiat d'une pièce (photo ou PDF, 4 Mo au plus) depuis le formulaire d'un document. */
export default function PieceJointe({ jeton, cle, titre, deja, route = "document" }: { jeton: string; cle: string; titre: string; deja: string[]; route?: "document" | "suivi" }) {
  const [noms, setNoms] = useState(deja), [etat, setEtat] = useState(""), [occupe, setOccupe] = useState(false);
  async function envoyer(f: File | undefined) {
    if (!f) return;
    if (f.size > 4 * 1024 * 1024) { setEtat("Ce fichier dépasse 4 Mo. Prenez une photo plus légère ou un PDF compressé."); return; }
    setOccupe(true); setEtat("");
    try {
      const r = await fetch(`/api/${route}/${jeton}?cle=${encodeURIComponent(cle)}&nom=${encodeURIComponent(f.name)}`, { method: "POST", body: f });
      const j = await r.json().catch(() => ({}));
      if (r.ok) setNoms([f.name]); else setEtat(j.erreur ?? "Le fichier n'est pas passé. Réessayez.");
    } catch { setEtat("Pas de connexion. Réessayez."); }
    setOccupe(false);
  }
  return (
    <div className="champDoc"><span>{titre}</span>
      <div className="barre">
        <label className="bouton petit">{occupe ? "Envoi…" : noms.length ? "Remplacer" : "Choisir un fichier"}<input type="file" className="cache" accept="application/pdf,image/jpeg,image/png" disabled={occupe} aria-label={titre} onChange={(e) => envoyer(e.target.files?.[0])} /></label>
        <span className={noms.length ? "" : "discret"}>{noms.length ? `Reçu : ${noms.join(", ")}` : "PDF ou photo, 4 Mo au plus"}</span>
      </div>
      {etat && <p className="message erreur" role="alert">{etat}</p>}
    </div>
  );
}
