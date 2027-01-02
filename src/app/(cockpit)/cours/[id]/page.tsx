import Link from "next/link";
import { notFound } from "next/navigation";
import Lecture from "@/components/Lecture";
import { moi, peutEcrire } from "@/lib/auth";
import { duree, ecrireQuiz, TYPES_LECON } from "@/lib/cours";
import type { Lecon } from "@/lib/espace";
import { supabaseServeur } from "@/lib/supabase/server";
import { enregistrerLecon, modifierCours, supprimerLecon } from "../actions";

function Champs({ type, l, ordre }: { type: string; l?: Lecon; ordre: number }) {
  return <>
    <label className="plein">Titre *<input name="titre" required defaultValue={l?.titre} /></label>
    <label>Place dans le cours<input name="ordre" type="number" min={1} defaultValue={l?.ordre ?? ordre} /></label>
    <label>Durée moyenne (minutes) *<input name="duree_minutes" type="number" min={1} required defaultValue={l?.duree_minutes ?? 10} /></label>
    {type === "video" && <label className="plein">Adresse de la vidéo (YouTube, Vimeo ou autre) *<input name="url" type="url" required defaultValue={l?.url ?? ""} placeholder="https://" /></label>}
    {type === "document" && <label className="plein">{l ? "Remplacer le PDF" : "PDF *"} (4 Mo maximum)<input name="fichier" type="file" accept="application/pdf" required={!l} /></label>}
    {type === "quiz" && <>
      <label className="plein">Questions *<textarea name="quiz" required rows={12} defaultValue={ecrireQuiz(l?.questions ?? null)} placeholder={"Que faire en premier devant un accident ?\n* Protéger\n- Secourir\n- Alerter\n\nQuel numéro appeler ?\n* Le 112\n- Le 3949"} /></label>
      <p className="plein discret">Une question, puis un choix par ligne : étoile (*) pour une bonne réponse, tiret (-) pour une mauvaise. Une ligne qui commence par « &gt; » est l&apos;explication montrée après la réponse. Laissez une ligne vide entre deux questions.</p>
      <label>Score pour réussir (%)<input name="seuil" type="number" min={0} max={100} defaultValue={l?.seuil ?? 70} /></label>
    </>}
    <label className="plein">{type === "texte" ? "Contenu de la leçon *" : "Consigne ou explication"}<textarea name="contenu" required={type === "texte"} rows={type === "texte" ? 12 : 3} defaultValue={l?.contenu ?? ""} /></label>
  </>;
}

export default async function FicheCours({ params, searchParams }: PageProps<"/cours/[id]">) {
  const [{ id }, q] = await Promise.all([params, searchParams]);
  const m = await moi();
  const ecrire = peutEcrire(m.role, "tout");
  const sb = await supabaseServeur();
  const [{ data: c }, { data }] = await Promise.all([
    sb.from("cours").select("*").eq("id", id).maybeSingle(),
    sb.from("lecons").select("*").eq("cours_id", id).order("ordre").order("created_at"),
  ]);
  if (!c) notFound();
  const lecons = (data ?? []) as Lecon[];
  return (
    <>
      <div className="entete"><div><div className="surtitre"><Link href="/cours">Cours en ligne</Link></div><h1>{c.titre}</h1><p>{lecons.length > 0 && <>{lecons.length} leçon(s) · {duree(lecons.reduce((t, l) => t + l.duree_minutes * 60, 0))} · <Link href={`/cours/${id}/relecture`}>Relire tout le cours</Link></>}</p></div><span className={"pastille " + (c.publie ? "ok" : "warn")}>{c.publie ? "publié" : "brouillon, invisible pour les apprenants"}</span></div>
      {typeof q.erreur === "string" && <p className="message erreur">{q.erreur}</p>}
      {q.ok && <p className="message ok">Enregistré.</p>}
      {lecons.map((l) => (
        <details key={l.id} className="panneau"><summary><b>{l.ordre}. {l.titre}</b> <span className="discret">{TYPES_LECON[l.type]} · {l.duree_minutes} min{l.questions && ` · ${l.questions.length} question(s)`}</span></summary>
          {ecrire ? <>
            <form action={enregistrerLecon.bind(null, id, l.id, l.type)} className="form" style={{ marginTop: 12 }}><Champs type={l.type} l={l} ordre={l.ordre} /><div className="plein"><button className="bouton principal">Enregistrer</button></div></form>
            <form action={supprimerLecon.bind(null, id, l.id)} style={{ marginTop: 10 }}><button className="bouton petit danger">Supprimer la leçon</button></form>
          </> : l.contenu && <Lecture texte={l.contenu} />}
        </details>
      ))}
      {!lecons.length && <p className="vide">Ce cours n&apos;a pas encore de leçon.</p>}
      {ecrire && <section className="panneau"><h2>Ajouter une leçon</h2>
        {Object.entries(TYPES_LECON).map(([t, nom]) => (
          <details key={t} name="ajout" style={{ marginTop: 8 }}><summary>{nom}</summary><form action={enregistrerLecon.bind(null, id, null, t)} className="form" style={{ marginTop: 10 }}><Champs type={t} ordre={(lecons.at(-1)?.ordre ?? 0) + 1} /><div className="plein"><button className="bouton principal">Ajouter</button></div></form></details>
        ))}
      </section>}
      {ecrire && <form action={modifierCours.bind(null, id)} className="panneau form"><h2 className="plein">Réglages du cours</h2><label className="plein">Titre *<input name="titre" required defaultValue={c.titre} /></label><label className="plein">Objectifs et contenu<textarea name="description" defaultValue={c.description ?? ""} /></label><label className="coche plein"><input type="checkbox" name="publie" defaultChecked={c.publie} /> Publié : visible par les apprenants des sessions qui l&apos;utilisent</label><div className="plein"><button className="bouton principal">Enregistrer</button></div></form>}
    </>
  );
}
