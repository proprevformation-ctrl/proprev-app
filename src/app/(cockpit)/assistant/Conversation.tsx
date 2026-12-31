"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Message, Piece } from "@/lib/assistant/conversation";
import { envoyer, lireMessages } from "./echanges";

const MAX = 4 * 1024 * 1024;
const TYPES = "image/png,image/jpeg,image/webp,application/pdf,.docx,.xlsx";
const lienPiece = (p: Piece) => `/assistant/piece?chemin=${encodeURIComponent(p.chemin)}`;
const heure = (iso: string) => new Date(iso).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Paris" });

/** Conversation avec Claude : texte, captures collées, fichiers déposés. */
export default function Conversation({ id, depart, relie, erreurReveil }: { id: string | null; depart: Message[]; relie: boolean; erreurReveil: string | null }) {
  const [messages, setMessages] = useState(depart), [texte, setTexte] = useState(""), [pieces, setPieces] = useState<Piece[]>([]);
  const [depots, setDepots] = useState(0), [envoi, setEnvoi] = useState(false), [erreur, setErreur] = useState(""), [survol, setSurvol] = useState(false);
  const router = useRouter(), fil = useRef<HTMLDivElement>(null), saisie = useRef<HTMLTextAreaElement>(null);
  const attend = messages.some((m) => m.statut !== "repondu");

  useEffect(() => { if (fil.current) fil.current.scrollTop = fil.current.scrollHeight; }, [messages]);
  useEffect(() => {
    if (!id || !attend) return;
    const t = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      // une coupure passagère ne vide pas l'écran : on réessaie au tour suivant
      lireMessages(id).then((lus) => setMessages((avant) => (JSON.stringify(avant) === JSON.stringify(lus) ? avant : lus))).catch(() => {});
    }, 4000);
    return () => clearInterval(t);
  }, [id, attend]);

  async function deposer(fichiers: File[]) {
    setErreur("");
    if (pieces.length + depots + fichiers.length > 6) { setErreur("6 fichiers au plus par message."); return; }
    setDepots((n) => n + fichiers.length);
    await Promise.all(fichiers.map(async (f) => {
      try {
        if (f.size > MAX) throw new Error(`« ${f.name} » dépasse 4 Mo.`);
        const r = await fetch(`/assistant/piece?nom=${encodeURIComponent(f.name)}`, { method: "POST", body: f });
        const j = await r.json();
        if (!r.ok) throw new Error(j.erreur);
        setPieces((p) => [...p, j as Piece]);
      } catch (e) {
        setErreur(e instanceof Error && e.message ? e.message : "Le fichier n'est pas passé. Réessayez.");
      }
      setDepots((n) => n - 1);
    }));
  }

  async function partir() {
    if (envoi || depots || (!texte.trim() && !pieces.length)) return;
    setEnvoi(true); setErreur("");
    try {
      const r = await envoyer({ conversation: id, question: texte, pieces });
      if ("erreur" in r) setErreur(r.erreur);
      else {
        setTexte(""); setPieces([]);
        if (id) setMessages(await lireMessages(id)); else router.push(`/assistant?c=${r.conversation}`);
      }
    } catch { setErreur("Pas de connexion. Votre message est toujours là : réessayez."); }
    setEnvoi(false);
    saisie.current?.focus();
  }

  return (
    <section className={"panneau conversation" + (survol ? " survol" : "")} aria-label="Conversation"
      onDragOver={(e) => { e.preventDefault(); setSurvol(true); }} onDragLeave={() => setSurvol(false)}
      onDrop={(e) => { e.preventDefault(); setSurvol(false); if (e.dataTransfer.files.length) deposer([...e.dataTransfer.files]); }}>
      <div className="fil" ref={fil} role="log" aria-live="polite" tabIndex={0} aria-label="Messages">
        {!messages.length && <p className="vide">Posez une question sur un candidat, une entreprise, une session ou un dossier. Vous pouvez coller une capture d&apos;écran avec Ctrl + V.</p>}
        {messages.map((m) => (
          <div key={m.id} className="echange">
            <div className="bulle moi">
              {m.question && <p>{m.question}</p>}
              {m.pieces.map((p) => (
                <a key={p.chemin} href={lienPiece(p)} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element -- image privée, servie avec les droits de la personne */}
                  {p.type.startsWith("image/") ? <img src={lienPiece(p)} alt={p.nom} loading="lazy" /> : p.nom}
                </a>
              ))}
              <small>{heure(m.created_at)}</small>
            </div>
            {m.statut === "repondu" ? (
              <div className="bulle claude">
                <p>{m.reponse}</p>
                {m.sources.length > 0 && <ul>{m.sources.map((s, i) => <li key={i}>{!s.lien ? s.titre : s.lien.startsWith("/") ? <Link href={s.lien}>{s.titre}</Link> : <a href={s.lien} target="_blank" rel="noreferrer">{s.titre}</a>}</li>)}</ul>}
              </div>
            ) : <div className="bulle claude attente"><p>{!relie || erreurReveil ? "Message enregistré. Réponse au prochain passage de Claude, en semaine et en journée." : m.statut === "en_cours" ? "Claude cherche et prépare sa réponse…" : "Message envoyé, Claude arrive…"}</p></div>}
          </div>
        ))}
      </div>
      {erreurReveil && <p className="message alerte">{erreurReveil}</p>}
      <form onSubmit={(e) => { e.preventDefault(); partir(); }}>
        {(pieces.length > 0 || depots > 0) && (
          <ul className="jointes">
            {pieces.map((p) => <li key={p.chemin}>{p.nom} <button type="button" aria-label={`Retirer ${p.nom}`} onClick={() => setPieces((l) => l.filter((x) => x !== p))}>×</button></li>)}
            {depots > 0 && <li role="status">Envoi du fichier…</li>}
          </ul>
        )}
        <textarea ref={saisie} value={texte} rows={3} maxLength={8000} aria-label="Votre message" placeholder="Exemple : c'est qui, cette personne ?"
          onChange={(e) => setTexte(e.target.value)}
          onPaste={(e) => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); deposer(f); } }}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); partir(); } }} />
        <div className="barre">
          <button className="bouton principal" disabled={envoi || depots > 0 || (!texte.trim() && !pieces.length)}>{envoi ? "Envoi…" : "Envoyer"}</button>
          <label className="bouton">Joindre un fichier<input type="file" className="cache" multiple accept={TYPES} onChange={(e) => { deposer([...(e.target.files ?? [])]); e.target.value = ""; }} /></label>
          <span className="discret">Image, PDF, Word ou Excel, 4 Mo au plus.</span>
        </div>
        {erreur && <p className="message erreur" role="alert">{erreur}</p>}
      </form>
    </section>
  );
}
