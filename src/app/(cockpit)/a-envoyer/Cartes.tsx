"use client";
import Link from "next/link";
import { createContext, startTransition, useActionState, useContext, useState, type FormEvent, type ReactNode } from "react";
import type { Etat } from "@/components/FormEtat";
import type { Mail } from "@/lib/agents/regles";
import { ecarter, envoyer, envoyerGroupe } from "./actions";

type Base = { id: string; titre: string; pourquoi: string; urgent: boolean; lien?: { href: string; label: string } };

const Dire = createContext<(m: string) => void>(() => {});
/** La carte disparaît une fois le mail parti : la confirmation s'affiche au-dessus de la liste. */
export function Liste({ children }: { children: ReactNode }) {
  const [message, dire] = useState("");
  return <Dire value={dire}><p className={message ? "message ok confirme" : "cache"} role="status">{message}</p>{children}</Dire>;
}

function Carte({ x, action, bouton, children }: { x: Base; action: (e: Etat, f: FormData) => Promise<Etat>; bouton: string; children: ReactNode }) {
  const dire = useContext(Dire);
  const [etat, agir, enCours] = useActionState(async (e: Etat, f: FormData) => { const r = await action(e, f); dire(r?.message ?? ""); return r; }, undefined);
  // la saisie reste en place si l'envoi échoue
  const envoi = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = new FormData(e.currentTarget); startTransition(() => agir(f)); };
  return (
    <article className="panneau envoi">
      <h3>{x.titre} {x.urgent && <span className="pastille warn">à faire vite</span>}</h3>
      <p className="discret">{x.pourquoi}{x.lien && <> <Link href={x.lien.href}>{x.lien.label}</Link></>}</p>
      <form onSubmit={envoi} style={{ display: "grid", gap: 12 }}>
        {children}
        {etat?.erreur && <p className="message erreur" role="alert">{etat.erreur}</p>}
        <div className="barre">
          <button className="bouton principal" disabled={enCours}>{enCours ? "Envoi…" : bouton}</button>
          <button type="button" className="bouton" onClick={() => startTransition(async () => { await ecarter(x.id); dire("Retiré de la liste. Ce mail ne part pas."); })} disabled={enCours}>Ne pas envoyer</button>
        </div>
      </form>
    </article>
  );
}

export function CarteMail({ x, mail, ia }: { x: Base; mail: Mail; ia: boolean }) {
  return (
    <Carte x={x} action={envoyer.bind(null, x.id)} bouton="Envoyer">
      <div className="apercu"><p><span className="discret">À</span> {mail.destinataire}</p><p><span className="discret">Objet</span> {mail.sujet}</p>{ia && <p><span className="pastille warn">écrit par l&apos;IA, à relire</span></p>}</div>
      <details>
        <summary>Lire ou corriger le message</summary>
        <div className="form" style={{ marginTop: 10 }}>
          <label>À<input name="destinataire" defaultValue={mail.destinataire} /></label>
          <label>Objet<input name="sujet" defaultValue={mail.sujet} /></label>
          <label className="plein">Message<textarea name="corps" rows={14} defaultValue={mail.corps} /></label>
        </div>
      </details>
    </Carte>
  );
}

export function CarteGroupe({ x, personnes, entreprise }: { x: Base; personnes: { id: string; nom: string; detail: string }[]; /** le document va à l'employeur */ entreprise: boolean }) {
  const n = personnes.length;
  return (
    <Carte x={x} action={envoyerGroupe.bind(null, x.id)} bouton={n > 1 ? `Envoyer aux ${n}` : "Envoyer"}>
      <p>{entreprise ? "L'employeur de chaque personne" : "Chaque personne"} reçoit un mail avec son lien pour répondre en ligne. Rappel tout seul tous les 3 jours, 4 au plus.</p>
      <details>
        <summary>{n > 1 ? `Voir les ${n} personnes, ou en retirer` : personnes[0]?.nom}</summary>
        <div className="personnes" style={{ marginTop: 10 }}>{personnes.map((p) => <label key={p.id} className="coche"><input type="checkbox" name="apprenant" value={p.id} defaultChecked /> <span>{p.nom} <span className="discret">{p.detail}</span></span></label>)}</div>
      </details>
    </Carte>
  );
}
