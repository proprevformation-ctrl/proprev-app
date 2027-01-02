import Link from "next/link";
import { notFound } from "next/navigation";
import Lecture from "@/components/Lecture";
import { moi } from "@/lib/auth";
import { duree, TYPES_LECON } from "@/lib/cours";
import type { Lecon } from "@/lib/espace";
import { supabaseServeur } from "@/lib/supabase/server";

/** Tout le cours sur une page, bonnes réponses visibles : pour la personne qui le relit avant la publication. */
export default async function Relecture({ params }: PageProps<"/cours/[id]/relecture">) {
  const { id } = await params;
  await moi();
  const sb = await supabaseServeur();
  const [{ data: c }, { data }] = await Promise.all([
    sb.from("cours").select("titre, description").eq("id", id).maybeSingle(),
    sb.from("lecons").select("*").eq("cours_id", id).order("ordre").order("created_at"),
  ]);
  if (!c) notFound();
  const lecons = (data ?? []) as Lecon[];
  return (
    <>
      <div><div className="surtitre"><Link href={`/cours/${id}`}>Retour au cours</Link> · relecture</div><h1>{c.titre}</h1>{c.description && <p>{c.description}</p>}<p className="discret">{lecons.length} leçon(s) · {duree(lecons.reduce((t, l) => t + l.duree_minutes * 60, 0))}</p></div>
      {lecons.map((l) => (
        <section key={l.id} className="panneau" style={{ display: "grid", gap: 14 }}>
          <div><h2>{l.ordre}. {l.titre}</h2><p className="discret">{TYPES_LECON[l.type]} · {l.duree_minutes} min{l.type === "quiz" && ` · réussi à partir de ${l.seuil} %`}</p></div>
          {l.contenu && <Lecture texte={l.contenu} />}
          {l.questions?.map((q, i) => (
            <div key={i}><b>{i + 1}. {q.enonce}</b>
              <ul>{q.choix.map((x, j) => <li key={j}>{x.texte} {x.juste && <span className="pastille ok">bonne réponse</span>}</li>)}</ul>
              {q.explication && <p className="discret">{q.explication}</p>}
            </div>
          ))}
        </section>
      ))}
    </>
  );
}
