import Link from "next/link";
import { redirect } from "next/navigation";
import { ListeEtapes } from "@/components/SuiteAuto";
import { moi, peutEcrire } from "@/lib/auth";
import { dateFr } from "@/lib/format";
import { etapes, type Etape, type Faits } from "@/lib/suite/etapes";
import { lireFaits } from "@/lib/suite/moteur";
import { supabaseServeur } from "@/lib/supabase/server";

type Vue = { f: Faits; l: Etape[] };
const titre = (f: Faits) => `${f.x.donnees.denomination ?? "Client à préciser"} · ${f.x.donnees.intitule ?? "Formation à préciser"}`;

/** Une ligne par dossier : ce qui attend une personne d'abord, puis ce qui avance tout seul. */
export default async function Automatique() {
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) redirect("/");
  const sb = await supabaseServeur();
  const [{ data: suites, error }, { data: attente }] = await Promise.all([
    sb.from("suites").select("dossier_id, actif").is("terminee_le", null).order("created_at", { ascending: false }).limit(80),
    sb.from("demandes_pdc").select("id, donnees->>denomination, donnees->>intitule, donnees->>debut, dossiers!inner(statut, suites(dossier_id))").is("dossiers.suites", null).in("dossiers.statut", ["a_preparer", "depose", "en_analyse", "accorde", "realise"]).order("created_at", { ascending: false }).limit(30),
  ]);
  if (error) throw new Error(error.message);
  const vues: Vue[] = [];
  for (let i = 0; i < suites.length; i += 8) vues.push(...(await Promise.all(suites.slice(i, i + 8).map((s) => lireFaits(sb, s.dossier_id)))).flatMap((f) => (f ? [{ f, l: etapes(f) }] : [])));
  const pauses = vues.filter((v) => !v.f.suite!.actif), actifs = vues.filter((v) => v.f.suite!.actif), aFaire = actifs.filter((v) => v.l.some((e) => e.etat === "action")), seuls = actifs.filter((v) => !aFaire.includes(v));
  const Dossier = ({ v, ouvert }: { v: Vue; ouvert?: boolean }) => (
    <details className="panneau" open={ouvert}>
      <summary><b>{titre(v.f)}</b>{v.f.x.donnees.debut && <span className="discret"> · du {dateFr(v.f.x.donnees.debut)} au {dateFr(v.f.x.donnees.fin)}</span>} <span className="discret">· {v.l.filter((e) => e.etat === "fait").length} sur {v.l.length} étapes faites</span></summary>
      <div style={{ marginTop: 12 }}><ListeEtapes liste={v.l.map((e) => (e.lien?.startsWith("#") ? { ...e, lien: `/dossiers/pdc/${v.f.x.id}${e.lien}` } : e))} /><p style={{ marginTop: 10 }}><Link href={`/dossiers/pdc/${v.f.x.id}`}>Ouvrir le dossier</Link></p></div>
    </details>
  );
  return (
    <>
      <div className="entete"><div><div className="surtitre">Formation</div><h1>Dossiers automatiques</h1><p>Du contrat à la facture. Le Cockpit fait avancer chaque dossier et vous dit seulement ce qui a besoin de vous.</p></div><Link className="bouton principal" href="/dossiers/nouveau">Nouveau dossier</Link></div>
      <div className="kpis">
        <div className={"kpi " + (aFaire.length ? "warn" : "ok")}><b>{aFaire.length}</b><span>dossiers qui vous attendent</span></div>
        <div className="kpi"><b>{seuls.length}</b><span>dossiers qui avancent tout seuls</span></div>
        {pauses.length > 0 && <div className="kpi"><b>{pauses.length}</b><span>dossiers en pause</span></div>}
      </div>
      {aFaire.length > 0 && <><h2>Ce qui vous attend</h2><section className="panneau"><table><tbody>{aFaire.flatMap((v) => v.l.filter((e) => e.etat === "action").map((e) => (
        <tr key={v.f.x.id + e.cle}><td><b>{e.titre}</b> : {e.detail}<br /><span className="discret">{titre(v.f)}</span></td><td className="n">{e.lien && <Link className="bouton petit principal" href={e.lien.startsWith("#") ? `/dossiers/pdc/${v.f.x.id}${e.lien}` : e.lien}>Y aller</Link>}</td></tr>
      )))}</tbody></table></section></>}
      {actifs.length > 0 && <><h2>Tous les dossiers en marche</h2>{[...aFaire, ...seuls].map((v) => <Dossier key={v.f.x.id} v={v} ouvert={actifs.length === 1} />)}</>}
      {pauses.length > 0 && <><h2>En pause</h2>{pauses.map((v) => <Dossier key={v.f.x.id} v={v} />)}</>}
      {!vues.length && <p className="message ok">Aucun dossier automatique pour le moment. Ouvrez une demande, puis cliquez sur « Lancer l&apos;automatique ».</p>}
      {(attente ?? []).length > 0 && <section className="panneau"><h2>Pas encore lancés</h2><table><tbody>{(attente as unknown as { id: string; denomination: string | null; intitule: string | null; debut: string | null }[]).map((d) => (
        <tr key={d.id}><td><Link href={`/dossiers/pdc/${d.id}#automatique`}><b>{d.denomination ?? "Client à préciser"}</b></Link><br /><span className="discret">{d.intitule ?? "Formation à préciser"}</span></td><td>{d.debut ? dateFr(d.debut) : ""}</td></tr>
      ))}</tbody></table></section>}
    </>
  );
}
