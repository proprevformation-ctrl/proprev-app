import Link from "next/link";
import { notFound } from "next/navigation";
import { demarche } from "@/data/demarches";
import veille from "@/data/veille.json";
import { moi, peutEcrire } from "@/lib/auth";
import { dateFr } from "@/lib/format";
import { supabaseServeur } from "@/lib/supabase/server";
import { lancerDemarche } from "../actions";

const REPERES = { debut: "le premier jour", fin: "le dernier jour", lancement: "le lancement" };

function quand(jours: number, repere: keyof typeof REPERES) {
  if (jours === 0) return `Au plus tard ${REPERES[repere]}`;
  return `${Math.abs(jours)} j ${jours < 0 ? "avant" : "après"} ${REPERES[repere]}`;
}

export default async function FicheDemarche({ params }: PageProps<"/boite-a-outils/[code]">) {
  const { code } = await params;
  const d = demarche(code);
  if (!d) notFound();
  const m = await moi();
  const sb = await supabaseServeur();
  const [{ data: entreprises }, { data: organismes }, { data: equipe }] = await Promise.all([
    sb.from("entreprises").select("id, nom").order("nom").limit(1000),
    sb.from("organismes").select("id, nom").order("nom"),
    sb.from("profils").select("id, nom").eq("actif", true).order("nom"),
  ]);
  const actus = veille.actualites.filter((a) => (a.demarches as string[]).includes(code));
  const avecDebut = d.etapes.some((e) => e.repere === "debut");
  const avecFin = d.etapes.some((e) => e.repere === "fin");
  return (
    <>
      <div className="entete">
        <div><div className="surtitre"><Link href="/boite-a-outils">Boîte à outils</Link></div><h1>{d.titre}</h1><p>{d.resume}</p></div>
        <span className={"pastille " + (d.fiabilite === "officiel" ? "ok" : "warn")}>
          {d.fiabilite === "officiel" ? "Source officielle lue" : "À confirmer auprès du financeur"} · {dateFr(d.verifieLe)}
        </span>
      </div>
      {d.code === "bpf" && peutEcrire(m.role, "tout") && <p><Link className="bouton principal" href="/bpf">Préparer le BPF dans le Cockpit</Link></p>}
      {d.attention && <div className="message alerte"><b>Attention :</b> {d.attention}</div>}
      {actus.map((a) => (
        <div key={a.titre} className="message alerte"><b>{dateFr(a.date)} : {a.titre}.</b> {a.action} <a href={a.source.url} target="_blank" rel="noreferrer">Source</a></div>
      ))}
      <div className="grille2">
        <section className="panneau">
          <h2>L&apos;essentiel</h2>
          <dl className="essentiel">
            <dt>Qui dépose</dt><dd>{d.quiDepose}</dd>
            <dt>Délai</dt><dd>{d.delai}</dd>
            {d.montant && <><dt>Montant</dt><dd>{d.montant}</dd></>}
          </dl>
        </section>
        <section className="panneau">
          <h2>Pièces à réunir</h2>
          <ul>{d.pieces.map((p) => <li key={p}>{p}</li>)}</ul>
        </section>
      </div>
      {d.conditions && (
        <section className="panneau">
          <h2>À vérifier avant de vous lancer</h2>
          <ul>{d.conditions.map((c) => <li key={c}>{c}</li>)}</ul>
        </section>
      )}
      <section className="panneau">
        <h2>Étapes</h2>
        <p className="discret" style={{ marginBottom: 10 }}>Ces dates sont conseillées, pour garder une marge. Le délai légal ou officiel est indiqué dans « L&apos;essentiel ».</p>
        <table><tbody>{d.etapes.map((e) => <tr key={e.titre}><td>{e.titre}</td><td className="discret">{quand(e.jours, e.repere)}</td></tr>)}</tbody></table>
      </section>
      {peutEcrire(m.role, "tout") && (
        <form action={lancerDemarche.bind(null, d.code)} className="panneau form">
          <h2 className="plein">Lancer cette démarche</h2>
          <label>{d.famille === "organisme" ? "Organisme client (vide si c'est pour vous)" : "Entreprise cliente"}
            <select name="entreprise_id" defaultValue=""><option value="">Aucune</option>{(entreprises ?? []).map((e) => <option key={e.id} value={e.id}>{e.nom}</option>)}</select>
          </label>
          <label>{d.famille === "organisme" ? "Votre structure" : "Organisme qui porte la formation"}
            <select name="organisme_id" defaultValue=""><option value="">À préciser</option>{(organismes ?? []).map((o) => <option key={o.id} value={o.id}>{o.nom}</option>)}</select>
          </label>
          {avecDebut && <label>Premier jour de formation *<input name="date_debut" type="date" required /></label>}
          {avecFin && <label>Dernier jour de formation *<input name="date_fin" type="date" required /></label>}
          <label>Responsable
            <select name="responsable" defaultValue={m.id}>{(equipe ?? []).map((e) => <option key={e.id} value={e.id}>{e.nom}</option>)}</select>
          </label>
          <div className="plein"><button className="bouton principal">Créer le dossier et ses {d.etapes.length} tâches</button></div>
        </form>
      )}
      <p className="discret">Sources : {d.sources.map((s, i) => <span key={s.url}>{i > 0 && " · "}<a href={s.url} target="_blank" rel="noreferrer">{s.nom}</a></span>)}</p>
    </>
  );
}
