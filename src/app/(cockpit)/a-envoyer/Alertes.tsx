"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { activerAlertes, arreterAlertes } from "./actions";

type Etat = "attente" | "impossible" | "iphone" | "bloque" | "eteint" | "allume";
const octets = (cle: string) => Uint8Array.from(atob(cle.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function lire(): Promise<Etat> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return /iPhone|iPad/.test(navigator.userAgent) ? "iphone" : "impossible";
  if (Notification.permission === "denied") return "bloque";
  const r = await navigator.serviceWorker.getRegistration("/");
  return Notification.permission === "granted" && (await r?.pushManager.getSubscription()) ? "allume" : "eteint";
}

/** Alertes de cet appareil. Le navigateur demande l'accord de la personne au moment du clic, jamais avant. */
export default function Alertes({ cle }: { cle: string }) {
  const [etat, setEtat] = useState<Etat>("attente"), [erreur, setErreur] = useState<string>(), [enCours, setEnCours] = useState(false);
  useEffect(() => { let la = true; lire().catch(() => "impossible" as const).then((e) => { if (la) setEtat(e); }); return () => { la = false; }; }, []);

  const faire = (f: () => Promise<void>) => async () => {
    setEnCours(true); setErreur(undefined);
    try { await f(); } catch (e) { console.error(e); setErreur("Cela n'a pas marché. Rechargez la page, puis réessayez."); }
    setEnCours(false);
  };
  const allumer = faire(async () => {
    if ((await Notification.requestPermission()) !== "granted") return setEtat(await lire());
    await navigator.serviceWorker.register("/sw.js");
    const r = await navigator.serviceWorker.ready, cleCockpit = octets(cle);
    await (await r.pushManager.getSubscription())?.unsubscribe(); // un ancien abonnement peut porter une autre clé
    const a = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cleCockpit });
    const { erreur: e } = await activerAlertes(a.toJSON());
    if (e) { await a.unsubscribe(); setErreur(e); } else setEtat("allume");
  });
  const eteindre = faire(async () => {
    const a = await (await navigator.serviceWorker.getRegistration("/"))?.pushManager.getSubscription();
    if (a) { await arreterAlertes(a.endpoint); await a.unsubscribe(); }
    setEtat("eteint");
  });

  if (etat === "attente") return null;
  return (
    <section className="panneau alertes">
      {etat === "allume" ? <><p><b>Alertes activées sur cet appareil.</b><br /><span className="discret">Une alerte arrive quand un mail est à envoyer, entre 8 h et 19 h.</span></p><button className="bouton petit" onClick={eteindre} disabled={enCours}>Arrêter</button></>
        : etat === "eteint" ? <><p><b>Être prévenu quand un mail est à envoyer</b><br /><span className="discret">Appuyez ici depuis votre téléphone, puis sur « Autoriser ». Même chose sur l&apos;ordinateur si vous voulez.</span></p><button className="bouton principal" onClick={allumer} disabled={enCours}>{enCours ? "Un instant…" : "Activer les alertes"}</button></>
        : etat === "bloque" ? <p><b>Les alertes sont bloquées sur cet appareil.</b><br /><span className="discret">Touchez l&apos;icône à gauche de l&apos;adresse du site, puis « Notifications », puis « Autoriser ». Rechargez ensuite la page.</span></p>
        : etat === "iphone" ? <p><b>Sur iPhone, installez d&apos;abord l&apos;application.</b><br /><span className="discret">Suivez <Link href="/application">ces trois étapes</Link>, ouvrez le Cockpit depuis son icône, puis revenez ici.</span></p>
        : <p className="discret">Ce navigateur ne permet pas les alertes. Ouvrez le Cockpit dans Chrome.</p>}
      {erreur && <p className="message erreur" role="alert">{erreur}</p>}
    </section>
  );
}
