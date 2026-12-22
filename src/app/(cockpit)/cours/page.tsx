import Link from "next/link";
import { moi, peutEcrire } from "@/lib/auth";
import { supabaseServeur } from "@/lib/supabase/server";
import { creerCours } from "./actions";

export default async function Cours() {
  const m = await moi();
  const { data } = await (await supabaseServeur()).from("cours").select("id, titre, description, publie, lecons(count), session_cours(count)").order("titre");
  const nb = (x: unknown) => (x as { count: number }[])[0]?.count ?? 0;
  return (
    <>
      <div className="entete"><div><div className="surtitre">Formation</div><h1>Cours en ligne</h1></div><p>Créez un cours une fois, puis ajoutez-le à autant de sessions que vous voulez.</p></div>
      <div className="fiches">{(data ?? []).map((c) => (
        <Link key={c.id} href={`/cours/${c.id}`} className="panneau fiche"><b>{c.titre}</b>{c.description && <span>{c.description}</span>}<span className="discret">{nb(c.lecons)} leçon(s) · {nb(c.session_cours)} session(s)</span><span><span className={"pastille " + (c.publie ? "ok" : "warn")}>{c.publie ? "publié" : "brouillon"}</span></span></Link>
      ))}</div>
      {!data?.length && <p className="vide">Aucun cours.</p>}
      {peutEcrire(m.role, "tout") && <form action={creerCours} className="panneau form"><h2 className="plein">Nouveau cours</h2><label className="plein">Titre *<input name="titre" required /></label><label className="plein">Objectifs et contenu, en quelques lignes<textarea name="description" /></label><div className="plein"><button className="bouton principal">Créer le cours</button></div></form>}
    </>
  );
}
