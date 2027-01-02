import Link from "next/link";
import { moi, peutEcrire } from "@/lib/auth";
import { supabaseServeur } from "@/lib/supabase/server";
import { chargerCours, creerCours } from "./actions";

export default async function Cours({ searchParams }: PageProps<"/cours">) {
  const q = await searchParams;
  const m = await moi();
  const { data } = await (await supabaseServeur()).from("cours").select("id, titre, description, publie, lecons(count), session_cours(count)").order("titre");
  const nb = (x: unknown) => (x as { count: number }[])[0]?.count ?? 0;
  return (
    <>
      <div className="entete"><div><div className="surtitre">Formation</div><h1>Cours en ligne</h1></div><p>Créez un cours une fois, puis ajoutez-le à autant de sessions que vous voulez.</p></div>
      {typeof q.erreur === "string" && <p className="message erreur">{q.erreur}</p>}
      <div className="fiches">{(data ?? []).map((c) => (
        <Link key={c.id} href={`/cours/${c.id}`} className="panneau fiche"><b>{c.titre}</b>{c.description && <span>{c.description}</span>}<span className="discret">{nb(c.lecons)} leçon(s) · {nb(c.session_cours)} session(s)</span><span><span className={"pastille " + (c.publie ? "ok" : "warn")}>{c.publie ? "publié" : "brouillon"}</span></span></Link>
      ))}</div>
      {!data?.length && <p className="vide">Aucun cours.</p>}
      {peutEcrire(m.role, "tout") && <form action={creerCours} className="panneau form"><h2 className="plein">Nouveau cours</h2><label className="plein">Titre *<input name="titre" required /></label><label className="plein">Objectifs et contenu, en quelques lignes<textarea name="description" /></label><div className="plein"><button className="bouton principal">Créer le cours</button></div></form>}
      {peutEcrire(m.role, "tout") && <form action={chargerCours} className="panneau form"><h2 className="plein">Charger un cours préparé</h2><label className="plein">Fichier du cours (.md ou .txt) *<input name="fichier" type="file" accept=".md,.txt,text/plain,text/markdown" required /></label><p className="plein discret">Le cours arrive en brouillon, avec toutes ses leçons et ses quiz. Les apprenants ne le voient pas tant que vous ne cochez pas « Publié ».</p><div className="plein"><button className="bouton principal">Charger en brouillon</button></div></form>}
    </>
  );
}
