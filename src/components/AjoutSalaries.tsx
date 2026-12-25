"use client";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import ChampsPdc from "./ChampsPdc";
import type { Etat } from "./FormEtat";

type Suite = { etat: Etat; ajoutes: number };

/** Ajout des salariés l'un après l'autre : une fiche, « Voulez-vous en ajouter un autre ? », une nouvelle fiche vide, etc. */
export default function AjoutSalaries({ action, nb, opco, partie, dernier }: {
  action: (e: Etat, f: FormData) => Promise<Etat>; nb: number; opco?: string; partie: "salarie" | "stagiaire";
  /** dernier salarié de la liste et ce qui manque encore dans sa fiche */
  dernier?: { nom: string; manque: string[] };
}) {
  const [ouvert, setOuvert] = useState(nb === 0);
  const [{ etat, ajoutes }, agir, attente] = useActionState(async (avant: Suite, f: FormData): Promise<Suite> => {
    const r = await action(avant.etat, f);
    if (!r?.ajoute) return { etat: r, ajoutes: avant.ajoutes };
    setOuvert(false);
    return { etat: r, ajoutes: avant.ajoutes + 1 };
  }, { etat: undefined, ajoutes: 0 });
  // la page raccourcit ou s'allonge d'un coup : on reste devant la question ou en haut de la nouvelle fiche
  const zone = useRef<HTMLDivElement>(null), avant = useRef(ouvert);
  useEffect(() => {
    if (avant.current !== ouvert) zone.current?.scrollIntoView({ block: ouvert ? "start" : "center" });
    avant.current = ouvert;
  }, [ouvert]);
  if (!ouvert) return (
    <div className="question" ref={zone}>
      {ajoutes > 0 && dernier && <>
        <p className="message ok" role="status">{dernier.nom} : enregistré.</p>
        {dernier.manque.length > 0 && <div className="message erreur" role="alert">Vous pouvez continuer, mais il faudra corriger sa fiche avant de valider :<ul className="liste">{dernier.manque.map((t) => <li key={t}>{t}</li>)}</ul></div>}
      </>}
      <p><b>{nb ? "Voulez-vous ajouter un autre salarié ?" : "Aucun salarié pour le moment."}</b></p>
      <div className="barre">
        <button type="button" className="bouton principal" onClick={() => setOuvert(true)}>{nb ? `Oui, ajouter le salarié n° ${nb + 1}` : "Ajouter un salarié"}</button>
        {nb > 0 && <a className="bouton" href="#convention">Non, c&apos;est tout : vérifier la demande</a>}
      </div>
    </div>
  );
  return (
    // envoi à la main : la fiche ne se vide pas si l'enregistrement échoue
    <div ref={zone}><form className="form question" key={ajoutes} onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); startTransition(() => agir(f)); }}>
      <h3 className="plein">Salarié n° {nb + 1}</h3>
      <ChampsPdc partie={partie} d={partie === "salarie" ? { rqth: "non" } : {}} opco={opco} />
      <div className="plein" style={{ display: "grid", gap: 8 }}>
        {etat?.erreur && !etat.ajoute && <p className="message erreur" role="alert">{etat.erreur}</p>}
        <div className="barre">
          <button className="bouton principal" disabled={attente}>{attente ? "Un instant…" : "Enregistrer ce salarié"}</button>
          {nb > 0 && <button type="button" className="bouton" onClick={() => setOuvert(false)}>Annuler</button>}
        </div>
      </div>
    </form></div>
  );
}
