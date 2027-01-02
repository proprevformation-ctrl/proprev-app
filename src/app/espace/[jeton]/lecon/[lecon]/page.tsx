import Link from "next/link";
import Lecture from "@/components/Lecture";
import { lecteurVideo, TYPES_LECON, urlHttps } from "@/lib/cours";
import { leconAutorisee } from "@/lib/espace";
import { supabaseAdmin } from "@/lib/supabase/admin";
import Quiz from "./Quiz";
import Temps from "./Temps";
import { terminerLecon } from "./actions";

export default async function PageLecon({ params }: PageProps<"/espace/[jeton]/lecon/[lecon]">) {
  const { jeton, lecon } = await params;
  const { acces, lecon: l } = await leconAutorisee(jeton, lecon);
  const admin = supabaseAdmin();
  const apprenant = acces.type === "apprenant";
  const [{ data: p }, { data: toutes }, { data: doc }] = await Promise.all([
    apprenant ? admin.from("progression").select("termine_le, score").eq("apprenant_id", acces.id).eq("lecon_id", l.id).maybeSingle() : Promise.resolve({ data: null }),
    admin.from("lecons").select("id").eq("cours_id", l.cours_id).order("ordre").order("created_at"),
    l.type === "document" && l.fichier ? admin.storage.from("documents").createSignedUrl(l.fichier, 3600) : Promise.resolve({ data: null }),
  ]);
  const rang = toutes?.findIndex((x) => x.id === l.id) ?? -1, total = toutes?.length ?? 0;
  const suivante = rang < 0 ? undefined : toutes?.[rang + 1]?.id, precedente = toutes?.[rang - 1]?.id;
  const lecteur = l.type === "video" && l.url ? lecteurVideo(l.url) : null;
  const lien = urlHttps(l.url);
  return (
    <>
      <div><div className="surtitre"><Link href={`/espace/${jeton}`}>Mon espace</Link> · {l.cours.titre}</div><h1>{l.titre}</h1><p className="discret">{TYPES_LECON[l.type]} · environ {l.duree_minutes} min{rang >= 0 && ` · leçon ${rang + 1} sur ${total}`}</p>
        {rang >= 0 && <div className="jauge" aria-hidden><i style={{ width: `${((rang + 1) / total) * 100}%` }} /></div>}</div>
      {apprenant && <Temps jeton={jeton} lecon={l.id} />}
      <section className="panneau" style={{ display: "grid", gap: 14 }}>
        {lecteur && <iframe className="video" src={lecteur} title={l.titre} allow="fullscreen; encrypted-media; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />}
        {l.type === "video" && !lecteur && lien && <p><a className="bouton principal" href={lien} target="_blank" rel="noreferrer">Ouvrir la vidéo</a></p>}
        {doc?.signedUrl && <>
          <iframe src={doc.signedUrl} title={l.titre} style={{ width: "100%", height: "75vh", border: "1px solid var(--line)", borderRadius: 8, background: "#fff" }} />
          <p><a href={doc.signedUrl} target="_blank" rel="noreferrer">Ouvrir le document en grand</a></p>
        </>}
        {l.contenu && <Lecture texte={l.contenu} />}
        {l.type === "quiz" && <Quiz jeton={jeton} lecon={l.id} seuil={l.seuil} questions={(l.questions ?? []).map((q) => ({ enonce: q.enonce, choix: q.choix.map((c) => c.texte), plusieurs: q.choix.filter((c) => c.juste).length > 1 }))} />}
      </section>
      <div className="barre">
        {p?.termine_le ? <span className="pastille ok">Leçon terminée{p.score != null && ` · ${p.score} %`}</span>
          : apprenant && l.type !== "quiz" && <form action={terminerLecon.bind(null, jeton, l.id)}><button className="bouton principal">J&apos;ai terminé cette leçon</button></form>}
        {suivante && <Link className={"bouton" + (p?.termine_le ? " principal" : "")} href={`/espace/${jeton}/lecon/${suivante}`}>Leçon suivante</Link>}
        {precedente && <Link className="bouton" href={`/espace/${jeton}/lecon/${precedente}`}>Leçon précédente</Link>}
      </div>
    </>
  );
}
