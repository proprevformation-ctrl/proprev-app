import Image from "next/image";
import Link from "next/link";
import { images } from "@/lib/activites";
import { duree, etapes, recompenses, TYPES_LECON } from "@/lib/cours";

type L = { id: string; titre: string; type: string; duree_minutes: number; commence: boolean; termine: boolean; score: number | null };
/** Photo d'ouverture des cours GOTRM, d'après le numéro de module dans leur titre. */
const COUVERTURES = ["tacho", "euro", "palettes", "tableur", "electrique", "livraison", "signature"];

/** Un cours vu par l'apprenant : progression, points, badges et chemin des étapes. */
export default function Parcours({ jeton, titre, description, apprenant, ouvert, lecons }: { jeton: string; titre: string; description: string | null; apprenant: boolean; ouvert: boolean; lecons: L[] }) {
  const finies = lecons.filter((l) => l.termine).length, prochaine = lecons.find((l) => !l.termine) ?? lecons[0];
  const { points, grade, badges } = recompenses(lecons);
  const photo = COUVERTURES[Number(/^GOTRM à distance (\d)/.exec(titre)?.[1]) - 1];
  const chemin = etapes(lecons);
  return (
    <article className="parcours">
      <div className="couverture">
        {photo && images[photo] && <Image src={`/cours-images/${photo}.webp`} alt="" width={1200} height={675} sizes="(max-width: 860px) 100vw, 820px" />}
        <div><h3>{titre}</h3><p>{lecons.length} leçon(s) · environ {duree(lecons.reduce((t, l) => t + l.duree_minutes * 60, 0))}</p></div>
      </div>
      {photo && images[photo] && <p className="discret">Photo : <a href={images[photo].source} target="_blank" rel="noreferrer">{images[photo].auteur}</a>, {images[photo].licence}, recadrée</p>}
      {description && <p>{description}</p>}
      {apprenant && lecons.length > 0 && <>
        <div className="jauge" role="progressbar" aria-label={`Avancement : ${titre}`} aria-valuenow={finies} aria-valuemin={0} aria-valuemax={lecons.length}><i style={{ width: `${(finies / lecons.length) * 100}%` }} /></div>
        <div className="bilanParcours"><p><b>{grade}</b><span className="discret">{finies} leçon(s) sur {lecons.length}</span></p><p><b>{points}</b><span className="discret">points</span></p>
          <Link className="bouton principal" href={`/espace/${jeton}/lecon/${prochaine.id}`}>{finies === 0 ? "Commencer" : finies === lecons.length ? "Revoir le cours" : "Continuer"}</Link></div>
        <ul className="badges">{badges.map((b) => <li key={b.nom} className={b.obtenu ? "obtenu" : ""}><span aria-hidden>{b.obtenu ? b.signe : "🔒"}</span><b>{b.nom}</b><small>{b.obtenu ? "obtenu" : b.regle}</small></li>)}</ul>
      </>}
      <details className="chemin" open={ouvert}><summary><b>Les étapes du parcours</b></summary>
        <ol>{chemin.map((e) => { const fait = e.lecons.every((l) => l.termine); return (
          <li key={e.lecons[0].id} className={fait ? "fait" : e.lecons.some((l) => l.id === prochaine.id) && apprenant ? "ici" : ""}>
            <span className="borne" aria-hidden>{fait ? "✓" : e.numero ?? "•"}</span>
            <div><b>{e.titre}</b>{fait && <span className="cache">étape terminée</span>}
              <ul>{e.lecons.map((l) => <li key={l.id}><Link href={`/espace/${jeton}/lecon/${l.id}`}>{e.lecons.length > 1 ? l.titre.replace(/^\d+\. /, "") : TYPES_LECON[l.type]}</Link> <span className="discret">{l.duree_minutes} min</span>{l.termine ? <span className="pastille ok">terminé{l.score != null && ` · ${l.score} %`}</span> : l.commence && <span className="pastille warn">commencé</span>}</li>)}</ul></div>
          </li>); })}</ol>
      </details>
    </article>
  );
}
