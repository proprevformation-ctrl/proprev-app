"use client";
import { useEffect, useRef, useState } from "react";

export type EtapeSuivie = { id: string; titre: string; etat: "fait" | "reste" | "attente"; detail: string };

/** Étapes d'une longue fiche : la barre reste à l'écran, un clic descend à la partie voulue, et chaque case dit ce qui reste à faire. */
export default function BarreEtapes({ etapes, nom }: { etapes: EtapeSuivie[]; nom: string }) {
  const barre = useRef<HTMLElement>(null), [vue, setVue] = useState<string | undefined>(etapes[0]?.id), ids = etapes.map((e) => e.id).join();

  useEffect(() => {
    const nav = barre.current;
    if (!nav) return;
    const racine = document.documentElement, rail = document.querySelector<HTMLElement>(".rail"), parties = ids.split(",");
    // sur téléphone le menu reste en haut de l'écran : la barre se pose dessous
    const mesurer = () => {
      const haut = rail && rail.offsetWidth >= window.innerWidth - 20 ? rail.offsetHeight : 0;
      racine.style.setProperty("--haut-etapes", `${haut}px`);
      racine.style.scrollPaddingTop = `${haut + nav.offsetHeight + 12}px`;
    };
    const suivre = () => {
      const limite = nav.getBoundingClientRect().bottom + 40;
      const passees = parties.filter((id) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= limite);
      setVue(passees.at(-1) ?? parties[0]);
    };
    const tout = () => { mesurer(); suivre(); };
    tout();
    const taille = new ResizeObserver(tout);
    taille.observe(nav);
    if (rail) taille.observe(rail);
    window.addEventListener("scroll", suivre, { passive: true });
    window.addEventListener("resize", tout);
    return () => {
      taille.disconnect();
      window.removeEventListener("scroll", suivre);
      window.removeEventListener("resize", tout);
      racine.style.removeProperty("--haut-etapes");
      racine.style.scrollPaddingTop = "";
    };
  }, [ids]);

  // sur téléphone la barre défile de côté : la case de la partie lue reste visible
  useEffect(() => {
    const ol = barre.current?.querySelector("ol"), a = ol?.querySelector<HTMLElement>("[aria-current]");
    if (ol && a) ol.scrollTo({ left: a.offsetLeft - (ol.clientWidth - a.offsetWidth) / 2 });
  }, [vue]);

  return (
    <nav className="barreEtapes" ref={barre} aria-label={nom}>
      <ol>{etapes.map((e, i) => (
        <li key={e.id}><a href={`#${e.id}`} className={e.etat} aria-current={vue === e.id ? "location" : undefined}>
          <b>{i + 1}. {e.titre}</b><span>{e.etat === "fait" && "✓ "}{e.detail}</span>
        </a></li>
      ))}</ol>
    </nav>
  );
}
