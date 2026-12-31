import Link from "next/link";
import { redirect } from "next/navigation";
import { after } from "next/server";
import FormEtat from "@/components/FormEtat";
import { moi } from "@/lib/auth";
import { driveBranche } from "@/lib/assistant/drive";
import { synchroniser } from "@/lib/assistant/synchro";
import { dateFr, dateHeureFr } from "@/lib/format";
import { supabaseServeur } from "@/lib/supabase/server";
import { retirerReference } from "./actions";
import Conversation from "./Conversation";
import { lireMessages, relierClaude, supprimerConversation } from "./echanges";
import { Question, RepondreDirection } from "./Formulaires";
import Reponse, { ETATS, type LigneQuestion } from "./Reponse";

export const maxDuration = 60;

export default async function Assistant({ searchParams }: PageProps<"/assistant">) {
  const m = await moi();
  if (m.role === "formateur") redirect("/");
  const direction = m.role === "direction";
  const sb = await supabaseServeur();
  const { c } = await searchParams;
  // les documents sont relus pendant que la personne écrit sa question
  after(() => synchroniser(45_000).catch((e: Error) => console.error("Assistant, mise à jour :", e.message)));

  // sans réponse de Claude au bout d'un jour, la question revient à la direction
  const hier = new Date(new Date().getTime() - 864e5).toISOString();
  const [{ data: attente }, { data: historique }, { data: etat }, { data: docs }, { data: equipe }, { data: agents }, { data: fils }, { data: reveil }] = await Promise.all([
    direction ? sb.from("assistant_questions").select("*").or(`statut.in.(a_confirmer,direction),and(statut.eq.en_attente,created_at.lt.${hier})`).order("created_at").limit(50) : Promise.resolve({ data: [] }),
    sb.from("assistant_questions").select("*").eq("auteur", m.id).order("created_at", { ascending: false }).limit(20),
    sb.from("assistant_etat").select("*").eq("id", 1).maybeSingle(),
    sb.from("assistant_documents").select("id, titre, lien, modifie_le, probleme, source").neq("source", "outil").order("titre").limit(1000),
    sb.from("profils").select("id, nom"),
    sb.rpc("agents_claude_etat").maybeSingle<{ relie: boolean }>(),
    direction ? sb.from("conversations").select("id, titre, updated_at").order("updated_at", { ascending: false }).limit(30) : Promise.resolve({ data: [] }),
    direction ? sb.rpc("etat_reveil").maybeSingle<{ relie: boolean; erreur: string | null }>() : Promise.resolve({ data: null }),
  ]);
  const ouverte = fils?.find((x) => x.id === c) ?? null;
  const aValider = (attente ?? []) as LigneQuestion[];
  const miennes = (historique ?? []) as LigneQuestion[];
  const nom = (id: string) => equipe?.find((p) => p.id === id)?.nom ?? "—";
  const drive = (docs ?? []).filter((d) => d.source === "drive");
  const references = (docs ?? []).filter((d) => d.source === "direction");

  return (
    <>
      <div className="entete">
        <div><div className="surtitre">Outils</div><h1>Assistant</h1></div>
        <p>{direction
          ? "Parlez avec Claude, une IA. Il cherche dans les fiches du Cockpit, vos documents et la mémoire du projet. Vérifiez ses réponses avant une décision importante."
          : "Il cherche dans les documents de Proprev et vous montre les passages. Claude, une IA, rédige ensuite une réponse avec ses sources. En cas de doute, la question part à la direction."}</p>
      </div>
      {direction ? (
        <>
          <div className="barre">
            {ouverte && <Link className="bouton petit" href="/assistant">Nouvelle conversation</Link>}
            {ouverte && <details><summary>Supprimer</summary><form action={supprimerConversation.bind(null, ouverte.id)}><button className="bouton petit danger">Effacer cette conversation et ses fichiers</button></form></details>}
          </div>
          <Conversation key={ouverte?.id ?? "nouvelle"} id={ouverte?.id ?? null} depart={ouverte ? await lireMessages(ouverte.id) : []} relie={reveil?.relie ?? false} erreurReveil={reveil?.erreur ?? null} />
          {fils && fils.length > 0 && (
            <section className="panneau">
              <h2>Mes conversations</h2>
              <ul className="liste">{fils.map((x) => <li key={x.id}><Link href={`/assistant?c=${x.id}`} aria-current={x.id === ouverte?.id ? "page" : undefined}>{x.titre}</Link> <span className="discret">{dateHeureFr(x.updated_at)}</span></li>)}</ul>
            </section>
          )}
          <details className="panneau" open={!reveil?.relie}>
            <summary>{reveil?.relie ? "Claude est relié : il se réveille à chaque message" : "Relier Claude pour qu'il réponde aussitôt"}</summary>
            <FormEtat action={relierClaude} bouton={reveil?.relie ? "Remplacer" : "Relier"}>
              <label>Adresse (Fire URL)<input name="adresse" required autoComplete="off" placeholder="https://api.anthropic.com/v1/claude_code/routines/…/fire" /></label>
              <label>Jeton (Token)<input name="jeton" type="password" required autoComplete="off" /></label>
            </FormEtat>
          </details>
        </>
      ) : <Question />}

      {(!direction || miennes.length > 0) && <section className="panneau" aria-live="polite">
        <h2>{direction ? "Mes anciennes questions" : "Mes questions"}</h2>
        {miennes.length ? miennes.map((q, i) => (
          <details key={q.id} className="ligne-question" open={!direction && i === 0}>
            <summary>{q.question} <span className={`pastille ${ETATS[q.statut]?.[1] ?? ""}`}>{ETATS[q.statut]?.[0]}</span> <span className="discret">{dateFr(q.created_at)}</span></summary>
            <Reponse q={q} auteur relie={agents?.relie ?? false} />
          </details>
        )) : <p className="vide">Aucune question pour l&apos;instant.</p>}
      </section>}

      {aValider.length > 0 && (
        <section className="panneau">
          <h2>À valider par vous ({aValider.length})</h2>
          <div style={{ display: "grid", gap: 22 }}>{aValider.map((q) => (
            <article key={q.id} style={{ display: "grid", gap: 8 }}>
              <p><b>{q.question}</b><br /><span className="discret">{nom(q.auteur)} · {dateHeureFr(q.created_at)} · {q.statut === "en_attente" ? "Sans réponse depuis plus d'un jour." : q.motif}</span></p>
              {(q.sources.length > 0 || q.extraits.length > 0) && <details><summary>Ce que l&apos;assistant a trouvé</summary><Reponse q={q} /></details>}
              <RepondreDirection id={q.id} brouillon={q.reponse} />
            </article>
          ))}</div>
        </section>
      )}

      <section className="panneau">
        <h2>Documents utilisés</h2>
        <p>Boîte à outils et veille du Cockpit{driveBranche() ? <>, et {drive.length} fichier(s) du dossier Drive.</> : ". Le dossier Drive n'est pas encore relié."}
          {etat?.fin && <span className="discret"> Dernière mise à jour complète : {dateHeureFr(etat.fin)}.</span>}</p>
        {etat?.erreur && <p className="message alerte" style={{ marginTop: 10 }}>Mise à jour incomplète. {etat.erreur}</p>}
        {drive.length > 0 && (
          <details style={{ marginTop: 10 }} open={direction && drive.some((d) => d.probleme)}>
            <summary>Fichiers du Drive</summary>
            <table><tbody>{[...drive].sort((a, b) => Number(Boolean(b.probleme)) - Number(Boolean(a.probleme))).map((d) => (
              <tr key={d.id}><td><a href={d.lien ?? "#"} target="_blank" rel="noreferrer">{d.titre}</a>{d.probleme && <><br /><span className="bientot">{d.probleme}</span></>}</td><td>{dateFr(d.modifie_le)}</td></tr>
            ))}</tbody></table>
          </details>
        )}
        {references.length > 0 && (
          <details style={{ marginTop: 10 }}>
            <summary>Réponses de la direction réutilisées ({references.length})</summary>
            <table><tbody>{references.map((d) => (
              <tr key={d.id}><td>{d.titre}</td><td>{dateFr(d.modifie_le)}</td>
                {direction && <td><form action={retirerReference.bind(null, d.id)}><button className="bouton petit danger">Retirer</button></form></td>}</tr>
            ))}</tbody></table>
          </details>
        )}
      </section>
    </>
  );
}
