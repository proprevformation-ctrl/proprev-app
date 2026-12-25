import Link from "next/link";
import { INDICATEURS } from "@/data/qualiopi";
import { ajouterJours, aujourdhuiParis } from "@/lib/dates";
import { dateFr } from "@/lib/format";
import { garde } from "../garde";
import Depot from "./Depot";

export default async function Archives({ searchParams }: PageProps<"/qualiopi/archives">) {
  const q = await searchParams, sb = await garde(), texte = (k: string) => (typeof q[k] === "string" ? (q[k] as string) : ""), session = /^[0-9a-f-]{36}$/i.test(texte("session")) ? texte("session") : "", ind = Number(texte("indicateur")) || 0, mot = texte("q").trim(), jour = aujourdhuiParis();
  let r = sb.from("documents_qualiopi").select("id, titre, indicateurs, archive_le, expire_le, modele, sessions(intitule)", { count: "exact" }).eq("statut", "archive");
  if (session) r = r.eq("session_id", session);
  if (ind) r = r.contains("indicateurs", [ind]);
  if (mot) r = r.ilike("titre", `%${mot.replace(/[%_\\]/g, "\\$&")}%`);
  if (texte("expire")) r = r.lte("expire_le", ajouterJours(jour, 30));
  if (texte("sans")) r = r.eq("indicateurs", "{}");
  const [{ data, count }, { data: sessions }] = await Promise.all([r.order("archive_le", { ascending: false }).limit(300), sb.from("sessions").select("id, intitule, date_debut").order("date_debut", { ascending: false }).limit(200)]);
  const p = new URLSearchParams(Object.entries({ session, indicateur: ind ? String(ind) : "" }).filter(([, v]) => v));
  return (
    <>
      <div className="entete"><div><div className="surtitre"><Link href="/qualiopi">Documents Qualiopi</Link></div><h1>Archives et dossier d&apos;audit</h1><p>Chaque version archivée est figée, avec son empreinte et sa date.</p></div>
        <a className="bouton principal" href={`/qualiopi/export${p.size ? `?${p}` : ""}`}>Télécharger le dossier d&apos;audit{ind ? ` (indicateur ${ind})` : ""}</a></div>
      <form className="barre">
        <input type="search" name="q" defaultValue={mot} placeholder="Chercher un nom, un document" aria-label="Chercher" />
        <select name="indicateur" defaultValue={ind || ""} aria-label="Indicateur" style={{ width: "auto", flex: "0 1 260px" }}><option value="">Tous les indicateurs</option>{Object.entries(INDICATEURS).map(([n, l]) => <option key={n} value={n}>{n}. {l}</option>)}</select>
        <select name="session" defaultValue={session} aria-label="Session" style={{ width: "auto", flex: "0 1 260px" }}><option value="">Toutes les sessions</option>{(sessions ?? []).map((s) => <option key={s.id} value={s.id}>{s.intitule} · {dateFr(s.date_debut)}</option>)}</select>
        <button className="bouton">Chercher</button><Link className="bouton" href="/qualiopi/archives?sans=1">Sans indicateur</Link>
      </form>
      <Depot sessions={(sessions ?? []).map((s) => ({ id: s.id, nom: `${s.intitule} · ${dateFr(s.date_debut)}` }))} session={session} />
      <div className="tableau"><table><thead><tr><th>Document</th><th>Indicateurs</th><th>Session</th><th>Archivé le</th></tr></thead><tbody>{(data ?? []).map((d) => (
        <tr key={d.id}><td><Link href={`/qualiopi/${d.id}`}><b>{d.titre}</b></Link>{d.expire_le && <><br /><span className={d.expire_le < jour ? "retard" : "discret"}>{d.expire_le < jour ? "périmé depuis le" : "valable jusqu'au"} {dateFr(d.expire_le)}</span></>}</td><td>{d.indicateurs.join(", ") || <span className="pastille warn">à classer</span>}</td><td>{(d.sessions as unknown as { intitule: string } | null)?.intitule ?? "—"}</td><td>{dateFr(d.archive_le)}</td></tr>
      ))}</tbody></table></div>
      {!data?.length && <p className="vide">Aucun document archivé ici.</p>}
      {(count ?? 0) > 300 && <p className="discret">Les 300 plus récents sur {count}. Précisez la recherche pour voir les autres.</p>}
    </>
  );
}
