import Link from "next/link";
import FormEtat from "@/components/FormEtat";
import { FAMILLES, MODELES, nomRole } from "@/data/qualiopi";
import { AILLEURS } from "@/data/signatures";
import { moi } from "@/lib/auth";
import { ajouterJours, aujourdhuiParis } from "@/lib/dates";
import { dateFr } from "@/lib/format";
import { signataireDe } from "@/lib/qualiopi/parcours";
import { COLONNES_SESSION, type SessionQ } from "@/lib/qualiopi/suivi";
import { viserFeuille } from "../actions";
import { garde } from "../garde";

type D = { id: string; modele: string | null; statut: string; groupe: string | null; session_id: string | null };
type S = { id: string; titre: string; groupe: string | null; jeton: string; signataire_nom: string; signataire_email: string; expire_le: string };

export default async function Signatures({ searchParams }: PageProps<"/qualiopi/signatures">) {
  const q = await searchParams, sb = await garde(), m = await moi(), sid = typeof q.session === "string" && /^[0-9a-f-]{36}$/i.test(q.session) ? q.session : null, jour = aujourdhuiParis(), maintenant = new Date().toISOString();
  const lire = () => { const r = sb.from("documents_qualiopi").select("id, modele, statut, groupe, session_id").not("modele", "is", null).neq("statut", "annule"); return (sid ? r.eq("session_id", sid) : r).order("id"); };
  const docs: D[] = [];
  for (let i = 0; i < 10; i++) { const { data } = await lire().range(i * 1000, i * 1000 + 999); docs.push(...((data ?? []) as D[])); if ((data?.length ?? 0) < 1000) break; }
  const [{ data: sessions }, { data: sg }, { data: ses }] = await Promise.all([
    sb.from("sessions").select("id, intitule, date_debut").order("date_debut", { ascending: false }).limit(200),
    sb.from("signatures").select("id, titre, groupe, jeton, signataire_nom, signataire_email, expire_le").eq("statut", "en_attente").order("expire_le").limit(1000),
    sid ? sb.from("sessions").select(COLONNES_SESSION).eq("id", sid).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const s = ses as unknown as SessionQ | null, parGroupe = new Map(docs.flatMap((d) => (d.groupe ? [[d.groupe, d] as const] : [])));
  const attendues = ((sg ?? []) as S[]).filter((x) => !sid || (x.groupe && parGroupe.has(x.groupe)));
  const aMoi = ((sg ?? []) as S[]).filter((x) => x.signataire_email.toLowerCase() === m.email.toLowerCase() && x.expire_le > maintenant);
  const personnes = [...Map.groupBy(attendues, (x) => `${x.signataire_nom}|${x.signataire_email}`.toLowerCase()).values()];
  const visa = s ? await signataireDe(sb, s) : null, { data: seances } = s ? await sb.from("seances").select("date").eq("session_id", s.id).lt("date", `${jour.slice(0, 7)}-01`).order("date", { ascending: false }).limit(1000) : { data: null };
  const mois = [...new Set((seances ?? []).map((x) => x.date.slice(0, 7) as string))], modeles = Object.entries(MODELES).filter(([, x]) => x.signent?.length);
  const etat = (cle: string) => { const l = docs.filter((d) => d.modele === cle), signes = l.filter((d) => d.statut === "archive").length; return { signes, cours: l.length - signes }; };
  return (
    <>
      <div className="entete">
        <div><div className="surtitre"><Link href={`/qualiopi${sid ? `?session=${sid}` : ""}`}>Documents Qualiopi</Link></div><h1>Qui signe quoi</h1><p>Chacun signe pour lui-même, avec son lien personnel, sur téléphone ou ordinateur. La date est toujours celle de la vraie signature.</p></div>
        <div className="barre"><Link className="bouton principal" href={`/qualiopi/nouveau${sid ? `?session=${sid}` : ""}#libre`}>Faire signer un PDF</Link></div>
      </div>
      <form className="barre">
        <select name="session" defaultValue={sid ?? ""} aria-label="Session" style={{ width: "auto", flex: "0 1 420px" }}><option value="">Toutes les sessions</option>{(sessions ?? []).map((x) => <option key={x.id} value={x.id}>{x.intitule} · {dateFr(x.date_debut)}</option>)}</select>
        <button className="bouton">Afficher</button>
      </form>
      <section className="panneau"><h2>À signer par vous ({aMoi.length})</h2>
        {aMoi.length ? <table><tbody>{aMoi.map((x) => <tr key={x.id}><td><b>{x.titre}</b><br /><span className="discret">au nom de {x.signataire_nom}</span></td><td><a className="bouton principal petit" href={`/signer/${x.jeton}?retour=1`}>Lire et signer</a></td></tr>)}</tbody></table> : <p className="vide">Rien à signer pour l&apos;adresse {m.email}.</p>}
        {aMoi.some((x) => x.signataire_nom.toLowerCase() !== m.nom.toLowerCase()) && <p className="discret">Votre adresse sert à plusieurs personnes : ne signez que les documents à votre nom.</p>}
      </section>
      <section className="panneau"><h2>Signatures attendues, par personne ({personnes.length})</h2>
        {personnes.length ? <div className="tableau"><table><tbody>{personnes.map((l) => <tr key={l[0].id}><td><b>{l[0].signataire_nom}</b><br /><span className="discret">{l[0].signataire_email}</span></td><td>{l.map((x) => { const d = x.groupe && parGroupe.get(x.groupe); return <div key={x.id}>{d ? <Link href={`/qualiopi/${d.id}`}>{x.titre}</Link> : <Link href="/signatures">{x.titre}</Link>} <span className={x.expire_le < maintenant ? "retard" : "discret"}>{x.expire_le < maintenant ? "lien expiré, à renvoyer" : `depuis le ${dateFr(ajouterJours(x.expire_le.slice(0, 10), -30))}`}</span></div>; })}</td></tr>)}</tbody></table></div> : <p className="vide">Aucune signature en attente.</p>}
        <p className="discret">Pour les documents Qualiopi, un rappel part tout seul tous les 3 jours, quatre fois au plus.</p>
      </section>
      {s && <section className="panneau"><h2>Faire viser l&apos;émargement du mois</h2>
        {mois.length ? <><p style={{ marginBottom: 12 }}>Le référent relit la feuille du mois et la signe. Les dates et les présences ne changent pas.</p>
          <FormEtat action={viserFeuille.bind(null, s.id)} bouton="Envoyer pour visa"><label>Mois<select name="mois">{mois.map((x) => <option key={x} value={x}>{new Date(`${x}-01T12:00:00Z`).toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}</option>)}</select></label><label>Référent qui vise<input name="nom" required defaultValue={visa?.nom ?? ""} /></label><label>Son e-mail<input name="email" type="email" required defaultValue={visa?.email ?? ""} /></label></FormEtat></> : <p className="vide">Aucun mois terminé avec des demi-journées.</p>}
      </section>}
      <section className="panneau"><h2>Documents prêts à signer en ligne ({modeles.length})</h2>
        <div className="tableau"><table><thead><tr><th>Document</th><th>Qui signe, dans l&apos;ordre</th><th>{s ? "Dans cette session" : "En tout"}</th><th /></tr></thead>{FAMILLES.map((f) => { const l = modeles.filter(([, x]) => x.famille === f); return l.length > 0 && <tbody key={f}><tr><th colSpan={4}>{f}</th></tr>{l.map(([k, x]) => { const e = etat(k); return (
          <tr key={k}><td><b>{x.nom}</b><br /><span className="discret">{x.quand}{x.indicateurs.length > 0 && `. Ind. ${x.indicateurs.join(", ")}`}</span></td>
            <td>{[...(x.membres ? [x.quiSigne ?? "Personnes ajoutées"] : []), ...x.signent!.map((r) => nomRole(r) + (r === "representant" ? " si mineur" : ""))].join(", puis ")}</td>
            <td>{e.signes > 0 && <span className="pastille ok">{e.signes} signé{e.signes > 1 ? "s" : ""}</span>} {e.cours > 0 && <span className="pastille warn">{e.cours} en cours</span>}{!e.signes && !e.cours && <span className="discret">aucun</span>}</td>
            <td><Link className="bouton petit" href={`/qualiopi/nouveau?modele=${k}${sid ? `&session=${sid}` : ""}`}>Préparer</Link></td></tr>); })}</tbody>; })}</table></div>
      </section>
      <section className="panneau"><h2>Signés dans un autre écran, ou hors du Cockpit</h2>
        <div className="tableau"><table><tbody>{AILLEURS.map((x) => <tr key={x.nom}><td><b>{x.nom}</b>{x.note && <><br /><span className="discret">{x.note}</span></>}</td><td>{x.qui}</td><td>{x.lien ? <Link href={x.lien}>{x.ou}</Link> : x.ou}</td></tr>)}</tbody></table></div>
      </section>
    </>
  );
}
