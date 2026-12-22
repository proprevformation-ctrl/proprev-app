import Link from "next/link";
import { redirect } from "next/navigation";
import { SUJETS } from "@/data/communication";
import { moi } from "@/lib/auth";
import { dateFr } from "@/lib/format";
import { couvertureFormateurs, nomSujet } from "@/lib/communication/agents";
import { supabaseServeur } from "@/lib/supabase/server";
import { creerFiche, effacerDemande, suivreDemande } from "./actions";

const TYPES = { formateur: ["Formateurs", "/rejoindre/formateur"], candidat: ["Candidats à l'alternance", "/rejoindre/alternant"], entreprise: ["Entreprises", "/rejoindre/entreprise"] } as const;
type Type = keyof typeof TYPES;
const STATUTS: Record<string, [string, string]> = { nouveau: ["Nouveau", "warn"], contacte: ["Contacté", "info"], retenu: ["Retenu", "ok"], ecarte: ["Écarté", ""] };
const FICHE: Record<Type, string> = { formateur: "Créer la fiche formateur", candidat: "Créer la fiche apprenant", entreprise: "Créer l'entreprise et l'affaire" };

export default async function Vivier({ searchParams }: PageProps<"/vivier">) {
  const m = await moi();
  if (m.role === "formateur") redirect("/");
  const { type: t } = await searchParams;
  const type: Type = typeof t === "string" && Object.hasOwn(TYPES, t) ? (t as Type) : "formateur";
  const sb = await supabaseServeur();
  const [{ data: liste }, { data: nouveaux }, couverture] = await Promise.all([
    sb.from("candidatures").select("*").eq("type", type).order("created_at", { ascending: false }).limit(300),
    sb.from("candidatures").select("type").eq("statut", "nouveau"),
    couvertureFormateurs(sb),
  ]);
  return (
    <>
      <div className="entete">
        <div><div className="surtitre">Clients</div><h1>Vivier</h1></div>
        <p>Les personnes qui ont rempli un formulaire après avoir vu un post. Rappelez, notez, puis créez la fiche en un clic.</p>
      </div>
      <nav className="barre" aria-label="Type de demande">
        {(Object.keys(TYPES) as Type[]).map((k) => {
          const n = (nouveaux ?? []).filter((x) => x.type === k).length;
          return <Link key={k} href={`/vivier?type=${k}`} className={"bouton" + (k === type ? " principal" : "")} aria-current={k === type ? "page" : undefined}>{TYPES[k][0]}{n ? ` (${n} à rappeler)` : ""}</Link>;
        })}
        <a className="bouton" href={TYPES[type][1]} target="_blank" rel="noopener">Voir le formulaire public</a>
      </nav>

      {type === "formateur" && (
        <section className="panneau">
          <h2>Formateurs par formation</h2>
          <table><tbody>{SUJETS.map((s) => (
            <tr key={s.code}><td>{s.nom}</td><td className="n">{couverture[s.code] ? couverture[s.code] : <span className="pastille crit">aucun dans le vivier</span>}</td></tr>
          ))}</tbody></table>
        </section>
      )}

      {(liste ?? []).map((c) => {
        const [l, k] = STATUTS[c.statut];
        return (
          <details key={c.id} className="panneau post" open={c.statut === "nouveau"}>
            <summary><span className={"pastille " + k}>{l}</span> <b>{c.nom}</b>{c.societe && ` · ${c.societe}`}{c.ville && ` · ${c.ville}`} · {dateFr(c.created_at)}</summary>
            <dl className="fiche">
              <dt>E-mail</dt><dd><a href={`mailto:${c.email}`}>{c.email}</a></dd>
              {c.telephone && <><dt>Téléphone</dt><dd><a href={`tel:${c.telephone.replace(/[^\d+]/g, "")}`}>{c.telephone}</a></dd></>}
              {!!c.sujets.length && <><dt>Formations</dt><dd>{c.sujets.map(nomSujet).join(", ")}</dd></>}
              {c.experience && <><dt>Expérience</dt><dd style={{ whiteSpace: "pre-wrap" }}>{c.experience}</dd></>}
              {c.message && <><dt>Message</dt><dd style={{ whiteSpace: "pre-wrap" }}>{c.message}</dd></>}
              {c.source && <><dt>Vient de</dt><dd>{c.source === "linkedin" ? "LinkedIn" : "Facebook"}</dd></>}
            </dl>
            <form action={suivreDemande.bind(null, c.id)} className="form">
              <label>Suivi<select name="statut" defaultValue={c.statut}>{Object.entries(STATUTS).map(([v, [n]]) => <option key={v} value={v}>{n}</option>)}</select></label>
              <label className="plein">Notes<textarea name="notes" rows={2} defaultValue={c.notes ?? ""} /></label>
              <div className="plein barre">
                <button className="bouton principal">Enregistrer</button>
                {c.fiche_creee ? <span className="pastille ok">fiche créée</span>
                  : (type === "entreprise" || m.role !== "commercial") && <button className="bouton" formAction={creerFiche.bind(null, c.id)}>{FICHE[type]}</button>}
                <button className="bouton danger" formAction={effacerDemande.bind(null, c.id)}>Effacer ses données</button>
              </div>
            </form>
          </details>
        );
      })}
      {!liste?.length && <p className="vide">Aucune demande pour l&apos;instant. Elles arrivent ici dès qu&apos;une personne remplit le formulaire.</p>}
    </>
  );
}
