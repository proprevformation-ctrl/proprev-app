"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";

type Lien = { href: string; label: string; /** ce qui attend, affiché à côté du nom */ nombre?: number } | { groupe: string };
const DESSINS = {
  accueil: "M3 11 12 4l9 7M5 10v10h5v-6h4v6h5V10",
  dossiers: "M3 7V5h6l2 2h10v12H3z",
  sessions: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 15l3 2 5-4",
  taches: "M4 6l2 2 3-3M4 13l2 2 3-3M4 20l2 1 3-3M13 7h7M13 14h7M13 20h7",
  menu: "M4 6h16M4 12h16M4 18h16",
  fermer: "M6 6l12 12M18 6 6 18",
};
type Raccourci = { href: string; label: string; icone: keyof typeof DESSINS };

const Icone = ({ nom }: { nom: keyof typeof DESSINS }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={DESSINS[nom]} /></svg>;

/** Menu complet à gauche sur ordinateur ; sur téléphone, une barre en bas avec quatre raccourcis et le bouton Menu. */
export default function Nav({ liens, barre, children }: { liens: Lien[]; barre: Raccourci[]; children: ReactNode }) {
  const chemin = usePathname();
  // le menu est ouvert pour une page donnée : changer de page le ferme
  const [ouvertSur, setOuvertSur] = useState<string | null>(null);
  const ouvert = ouvertSur === chemin;
  const bouton = useRef<HTMLButtonElement>(null);
  const ici = (href: string) => (href === "/" ? chemin === "/" : chemin === href || chemin.startsWith(href + "/")) ? "page" as const : undefined;

  useEffect(() => {
    if (!ouvert) return;
    const touche = (e: KeyboardEvent) => { if (e.key === "Escape") { setOuvertSur(null); bouton.current?.focus(); } };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [ouvert]);

  return (
    <>
      <div id="menu" className={"menu" + (ouvert ? " ouvert" : "")}>
        <nav className="nav" aria-label="Sections">
          {liens.map((l) =>
            "groupe" in l ? (
              <div key={l.groupe} className="groupe">{l.groupe}</div>
            ) : (
              <Link key={l.href} href={l.href} aria-current={ici(l.href)} onClick={() => setOuvertSur(null)}>{l.label}{!!l.nombre && <span className="nombre">{l.nombre}<span className="cache"> en attente</span></span>}</Link>
            ),
          )}
        </nav>
        {children}
      </div>
      <nav className="barreBasse" aria-label="Raccourcis">
        {barre.map((r) => (
          <Link key={r.href} href={r.href} aria-current={ouvert ? undefined : ici(r.href)} onClick={() => setOuvertSur(null)}><Icone nom={r.icone} />{r.label}</Link>
        ))}
        <button ref={bouton} type="button" aria-expanded={ouvert} aria-controls="menu" onClick={() => setOuvertSur(ouvert ? null : chemin)}>
          <Icone nom={ouvert ? "fermer" : "menu"} />{ouvert ? "Fermer" : "Menu"}
        </button>
      </nav>
    </>
  );
}
