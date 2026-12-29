"use client";
import { useEffect, useSyncExternalStore } from "react";

type Invite = Event & { prompt: () => Promise<unknown> };
let invite: Invite | null = null;
const abonnes = new Set<() => void>();
const prevenir = () => abonnes.forEach((f) => f());

/** Présent sur toutes les pages : Chrome ne propose l'installation qu'une fois, au chargement. */
export function Preparation() {
  useEffect(() => {
    if (process.env.NODE_ENV === "production") navigator.serviceWorker?.register("/sw.js").catch(() => {});
    const garder = (e: Event) => { e.preventDefault(); invite = e as Invite; prevenir(); };
    const faite = () => { invite = null; prevenir(); };
    window.addEventListener("beforeinstallprompt", garder);
    window.addEventListener("appinstalled", faite);
    return () => { window.removeEventListener("beforeinstallprompt", garder); window.removeEventListener("appinstalled", faite); };
  }, []);
  return null;
}

const abonner = (f: () => void) => { abonnes.add(f); return () => { abonnes.delete(f); }; };
const lire = () => {
  if (window.matchMedia("(display-mode: standalone)").matches) return "installee";
  if (invite) return "prete";
  return /iPhone|iPad/.test(navigator.userAgent) ? "iphone" : "manuel";
};

export function Installer() {
  const etat = useSyncExternalStore(abonner, lire, () => "attente");
  if (etat === "installee") return <p className="message ok">L&apos;application est installée et ouverte sur cet appareil.</p>;
  if (etat === "prete") return <button className="bouton principal" onClick={async () => { const i = invite; invite = null; await i?.prompt(); prevenir(); }}>Installer l&apos;application</button>;
  if (etat === "iphone") return (
    <ol className="liste">
      <li>Ouvrez cette page dans <b>Safari</b>.</li>
      <li>Touchez le bouton <b>Partager</b> (un carré avec une flèche vers le haut).</li>
      <li>Touchez <b>Sur l&apos;écran d&apos;accueil</b>, puis <b>Ajouter</b>.</li>
    </ol>
  );
  return (
    <ol className="liste">
      <li>Sur le téléphone, ouvrez <b>proprev-app.vercel.app</b> dans <b>Chrome</b> et connectez-vous.</li>
      <li>Touchez les <b>trois points</b> en haut à droite.</li>
      <li>Touchez <b>Ajouter à l&apos;écran d&apos;accueil</b>, puis <b>Installer</b>.</li>
    </ol>
  );
}
