import Link from "next/link";
import FormEtat from "@/components/FormEtat";
import { ETATS_DOC, INDICATEURS, MODELES } from "@/data/qualiopi";
import { ajouterJours, aujourdhuiParis } from "@/lib/dates";
import { dateFr } from "@/lib/format";
import { programmerParcours } from "./actions";
import { garde } from "./garde";

type D = { id: string; modele: string | null; titre: string; indicateurs: number[]; statut: string; envoyer_le: string | null; erreur: string | null; expire_le: string | null; archive_le: string | null; updated_at: string; participants_qualiopi: { nom: string | null; role: string; envoye_le: string | null; recu_le: string | null; reponses: Record<string, string> }[] };

export default async function Qualiopi({ searchParams }: PageProps<"/qualiopi">) {
  const q = await searchParams, sb = await garde(), session = typeof q.session === "string" && /^[0-9a-f-]{36}$/i.test(q.session) ? q.session : null, etat = typeof q.etat === "string" ? q.etat : null;
  const lire = () => { const r = sb.from("documents_qualiopi").select("id, modele, titre, indicateurs, statut, envoyer_le, erreur, expire_le, archive_le, updated_at, participants_qualiopi(nom, role, envoye_le, recu_le, reponses)").neq("statut", "annule"); return (session ? r.eq("session_id", session) : r).order("updated_at", { ascending: false }); };
  // la base rend 1 000 lignes au plus à la fois
  const docs: D[] = [];
  for (let i = 0; i < 10; i++) { const { data } = await lire().range(i * 1000, i * 1000 + 999); docs.push(...((data ?? []) as unknown as D[])); if ((data?.length ?? 0) < 1000) break; }
  const { data: sessions } = await sb.from("sessions").select("id, intitule, date_debut").order("date_debut", { ascending: false }).limit(200);
  const jour = aujourdhuiParis(), bientot = ajouterJours(jour, 30);
  const aFaire = docs.filter((d) => d.statut === "a_traiter" || d.statut === "brouillon" || (d.erreur && d.statut !== "programme")), attente = docs.filter((d) => ["envoye", "en_signature"].includes(d.statut)), programmes = docs.filter((d) => d.statut === "programme"), archives = docs.filter((d) => d.statut === "archive");
  const perimes = archives.filter((d) => d.expire_le && d.expire_le <= bientot);
  const compte = (n: number, l: D[]) => l.filter((d) => d.indicateurs.includes(n)).length;
  const liste = etat === "programme" ? programmes.toSorted((a, b) => (a.envoyer_le ?? "").localeCompare(b.envoyer_le ?? "")) : etat === "attente" ? attente : aFaire;
  const lien = (p: Record<string, string | null>) => `/qualiopi?${new URLSearchParams(Object.entries({ session, ...p }).filter((x): x is [string, string] => !!x[1]))}`;

  // synthèse des avis : un questionnaire compté quand il est parti
  const avis = Object.entries(MODELES).filter(([, m]) => m.satisfaction).flatMap(([cle, m]) => {
    const l = docs.filter((d) => d.modele === cle).flatMap((d) => d.participants_qualiopi.filter((p) => p.role !== "proprev" && p.envoye_le)), recus = l.filter((p) => p.recu_le);
    const grille = m.sections.flatMap((s) => s.blocs).find((b) => "grille" in b && b.grille === "notes") as { lignes: string[] } | undefined;
    const notes = (i: number) => recus.map((p) => Number(p.reponses[`notes.${i}`])).filter((n) => n >= 1);
    const moyennes = (grille?.lignes ?? []).map((t, i) => { const n = notes(i); return { t: t.replace("{organisme}", "l'organisme"), n: n.length, m: n.reduce((a, b) => a + b, 0) / (n.length || 1) }; }).filter((x) => x.n);
    if (!l.length) return [];
    const total = moyennes.reduce((t, x) => t + x.n, 0);
    return [{ cle, nom: m.nom, partis: l.length, recus: recus.length, moyenne: total ? moyennes.reduce((t, x) => t + x.m * x.n, 0) / total : null, bas: moyennes.toSorted((a, b) => a.m - b.m)[0] }];
  });

  return (
    <>
      <div className="entete">
        <div><div className="surtitre">Formation</div><h1>Documents Qualiopi</h1><p>Créer, envoyer, faire remplir, faire signer. Chaque document fini se range seul dans son indicateur.</p></div>
        <div className="barre"><Link className="bouton principal" href={`/qualiopi/nouveau${session ? `?session=${session}` : ""}`}>Créer un document</Link><Link className="bouton" href={`/qualiopi/signatures${session ? `?session=${session}` : ""}`}>Signatures</Link><Link className="bouton" href="/qualiopi/tests">Tests de positionnement</Link><Link className="bouton" href="/qualiopi/archives">Archives et dossier d&apos;audit</Link><Link className="bouton" href={`/qualiopi/reglages${session ? `?session=${session}` : ""}`}>Réglages</Link></div>
      </div>
      <form className="barre">
        <select name="session" defaultValue={session ?? ""} aria-label="Session" style={{ width: "auto", flex: "0 1 420px" }}><option value="">Toutes les sessions</option>{(sessions ?? []).map((s) => <option key={s.id} value={s.id}>{s.intitule} · {dateFr(s.date_debut)}</option>)}</select>
        <button className="bouton">Afficher</button>
      </form>
      <div className="kpis">
        <Link className={"kpi " + (aFaire.length ? "warn" : "ok")} href={lien({})}><b>{aFaire.length}</b><span>à terminer par vous</span></Link>
        <Link className="kpi" href={lien({ etat: "attente" })}><b>{attente.length}</b><span>envoyés, réponse ou signature attendue</span></Link>
        <Link className="kpi" href={lien({ etat: "programme" })}><b>{programmes.length}</b><span>programmés, partiront seuls</span></Link>
        <Link className="kpi ok" href="/qualiopi/archives"><b>{archives.length}</b><span>archivés</span></Link>
        {perimes.length > 0 && <Link className="kpi crit" href="/qualiopi/archives?expire=1"><b>{perimes.length}</b><span>pièces périmées ou qui expirent sous 30 jours</span></Link>}
      </div>
      <section className="panneau">
        <h2>{etat === "programme" ? "Envois programmés" : etat === "attente" ? "En attente d'une réponse ou d'une signature" : "À terminer par vous"}</h2>
        {liste.length ? <table><tbody>{liste.slice(0, 100).map((d) => (
          <tr key={d.id}><td><Link href={`/qualiopi/${d.id}`}><b>{d.titre}</b></Link>{d.erreur && <><br /><span className="retard">{d.erreur}</span></>}</td>
            <td>{d.statut === "programme" ? `part le ${dateFr(d.envoyer_le)}` : d.statut === "envoye" ? <span className="discret">attend {d.participants_qualiopi.filter((p) => p.envoye_le && !p.recu_le && p.role !== "proprev").map((p) => p.nom).join(", ")}</span> : <span className="discret">modifié le {dateFr(d.updated_at)}</span>}</td>
            <td><span className={"pastille " + ETATS_DOC[d.statut][1]}>{ETATS_DOC[d.statut][0]}</span></td></tr>
        ))}</tbody></table> : <p className="vide">Rien ici pour le moment.</p>}
        {liste.length > 100 && <p className="discret">Les 100 premiers sur {liste.length}. Choisissez une session pour réduire la liste.</p>}
      </section>
      {session && <section className="panneau">
        <h2>Programmer tout le parcours de cette session</h2>
        <p style={{ marginBottom: 12 }}>En un clic, le Cockpit prépare pour chaque inscrit la convocation, le positionnement, les questionnaires et l&apos;enquête à 6 mois. Chacun part à sa date, avec des rappels. Vous pouvez recommencer après une nouvelle inscription : rien n&apos;est créé en double.</p>
        <FormEtat action={programmerParcours.bind(null, session)} bouton="Programmer le parcours" principal>
          <label className="coche plein"><input type="checkbox" name="alternance" /> Session en apprentissage : ajouter les missions en entreprise et les questionnaires d&apos;intégration</label>
        </FormEtat>
      </section>}
      <section className="panneau">
        <h2>Les 33 indicateurs</h2>
        <p className="discret" style={{ marginBottom: 12 }}>Nombre de documents archivés. Cela montre où il n&apos;y a encore aucune preuve ; cela ne dit pas si la preuve suffit.</p>
        <div className="indicateurs">{Object.entries(INDICATEURS).map(([n, l]) => { const a = compte(+n, archives), c = compte(+n, docs) - a; return (
          <Link key={n} href={`/qualiopi/archives?indicateur=${n}`}><b>{n}</b><span>{l}</span><span className={"pastille " + (a ? "ok" : c ? "warn" : "crit")}>{a || (c ? `${c} en cours` : "aucun")}</span></Link>
        ); })}</div>
      </section>
      {avis.length > 0 && <section className="panneau"><h2>Synthèse des avis</h2>
        <div className="tableau"><table><thead><tr><th>Questionnaire</th><th className="n">Réponses</th><th className="n">Note moyenne sur 4</th><th>Point le moins bien noté</th></tr></thead><tbody>{avis.map((a) => (
          <tr key={a.cle}><td>{a.nom}</td><td className="n">{a.recus} sur {a.partis}<br />{Math.round((a.recus / a.partis) * 100)} %</td><td className="n">{a.moyenne?.toFixed(1).replace(".", ",") ?? "—"}</td><td>{a.bas && a.bas.m < 4 ? `${a.bas.t} (${a.bas.m.toFixed(1).replace(".", ",")})` : "—"}</td></tr>
        ))}</tbody></table></div></section>}
    </>
  );
}
