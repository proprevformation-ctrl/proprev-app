"use client";
import { useActionState, useState } from "react";
import { AGENTS, sujetsDe, type Reseau } from "@/data/communication";
import { controlerPost } from "@/lib/communication/controles";
import { ecrirePost, enregistrerPost, marquerPublie, preparer, refuserPost } from "./actions";

const OUVRIR: Record<Reseau, string> = { linkedin: "https://www.linkedin.com/feed/", facebook: "https://www.facebook.com/" };

function Retour({ etat }: { etat?: { message?: string; erreur?: string } }) {
  if (etat?.erreur) return <p className="plein message erreur" role="alert">{etat.erreur}</p>;
  if (etat?.message) return <p className="plein message ok" role="status">{etat.message}</p>;
  return null;
}

export function BoutonPreparer() {
  const [etat, action, enCours] = useActionState(preparer, undefined);
  return <form action={action} className="barre"><button className="bouton principal" disabled={enCours}>{enCours ? "Rédaction en cours…" : "Préparer la semaine prochaine"}</button><Retour etat={etat} /></form>;
}

export function NouveauPost({ defaut }: { defaut: string }) {
  const [etat, action, enCours] = useActionState(ecrirePost, undefined);
  const [cible, setCible] = useState<string>(AGENTS[0].cible);
  const agent = AGENTS.find((a) => a.cible === cible)!;
  return (
    <form action={action} className="form">
      <label>Agent<select name="cible" value={cible} onChange={(e) => setCible(e.target.value)}>{AGENTS.map((a) => <option key={a.cible} value={a.cible}>{a.nom}</option>)}</select></label>
      <label>Sujet<select name="sujet" key={cible}>{sujetsDe(agent).map((s) => <option key={s.code} value={s.code}>{s.nom}</option>)}</select></label>
      <label>Publier le (heure de Paris)<input type="datetime-local" name="prevue_le" required defaultValue={defaut} /></label>
      <Retour etat={etat} />
      <div className="plein"><button className="bouton" disabled={enCours}>{enCours ? "Rédaction en cours…" : "Rédiger pour LinkedIn et Facebook"}</button></div>
    </form>
  );
}

export type Post = { id: string; reseau: Reseau; texte: string; quand: string; statut: string; erreur: string | null; avertissement?: string };

export function EditeurPost({ post, peutValider, envoiAuto }: { post: Post; peutValider: boolean; envoiAuto: boolean }) {
  const [etat, action, enCours] = useActionState(enregistrerPost.bind(null, post.id), undefined);
  const [texte, setTexte] = useState(post.texte);
  const [copie, setCopie] = useState(false);
  const alertes = controlerPost(texte, post.reseau);
  const aLaMain = (post.statut === "valide" && !envoiAuto) || post.statut === "erreur";
  return (
    <form action={action} className="form">
      <label className="plein">Texte ({texte.length} caractères)<textarea name="texte" rows={11} value={texte} onChange={(e) => setTexte(e.target.value)} /></label>
      <label>Publier le (heure de Paris)<input type="datetime-local" name="prevue_le" required defaultValue={post.quand} /></label>
      {post.avertissement && <p className="plein message alerte">{post.avertissement}</p>}
      {alertes.map((a) => <p key={a.detail} className={"plein message " + (a.niveau === "bloquant" ? "erreur" : "alerte")}>{a.detail}</p>)}
      {post.erreur && <p className="plein message erreur">{post.erreur}</p>}
      <Retour etat={etat} />
      <div className="plein barre">
        {peutValider && <button className="bouton principal" name="geste" value="valider" disabled={enCours || alertes.some((a) => a.niveau === "bloquant")}>{post.statut === "erreur" ? "Valider et réessayer" : "Valider"}</button>}
        <button className="bouton" name="geste" value="brouillon" disabled={enCours}>Garder en brouillon</button>
        {aLaMain && peutValider && <>
          <button type="button" className="bouton" onClick={async () => { await navigator.clipboard.writeText(texte); setCopie(true); window.open(OUVRIR[post.reseau], "_blank", "noopener"); }}>{copie ? "Texte copié : collez-le" : "Copier et ouvrir la page"}</button>
          <button className="bouton" formAction={marquerPublie.bind(null, post.id)}>C&apos;est publié</button>
        </>}
        <button className="bouton danger" formAction={refuserPost.bind(null, post.id)}>Refuser</button>
      </div>
    </form>
  );
}
