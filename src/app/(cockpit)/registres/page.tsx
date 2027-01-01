import Link from "next/link";
import FormEtat from "@/components/FormEtat";
import { estRegistre, NIVEAUX, REGISTRES, type Registre } from "@/data/registres";
import { aujourdhuiParis } from "@/lib/dates";
import { dateFr, dateHeureFr } from "@/lib/format";
import { COLONNES_FICHE, type Fiche } from "@/lib/registres/moteur";
import { defEtape, dernierePeriode, ETATS_ETAPE, etatEtape, finPeriode, nomPeriode, prochaine } from "@/lib/registres/regles";
import { confirmerPeriode } from "./actions";
import { garde } from "./garde";

export default async function Registres({ searchParams }: PageProps<"/registres">) {
  const q = await searchParams, { m, sb } = await garde(), r: Registre = estRegistre(q.r) ? q.r : "absence", d = REGISTRES[r], closes = q.voir === "closes";
  const [{ data: fiches, error }, { data: ouvertes }, { data: resp }, { data: verifs }] = await Promise.all([
    (() => { const x = sb.from("fiches_registre").select(COLONNES_FICHE).eq("registre", r); return (closes ? x.not("clos_le", "is", null) : x.is("clos_le", null)).order("recu_le", { ascending: false }).limit(300); })(),
    sb.from("fiches_registre").select("registre, a_verifier, etapes_registre(etape, echeance, fait_le, reponses)").is("clos_le", null).limit(1000),
    sb.from("responsables_registre").select("role, profil_id, profils(nom)"),
    d.periode ? sb.from("verifications_registre").select("periode, nom, nombre, confirme_le, profil_id").eq("registre", r).order("confirme_le", { ascending: false }).limit(12) : Promise.resolve({ data: null }),
  ]);
  if (error) throw new Error(error.message);
  const toutes = (ouvertes ?? []) as unknown as Fiche[], retards = (x: Registre) => toutes.filter((f) => f.registre === x && f.etapes_registre.some((e) => etatEtape(e) === "retard")).length;
  const roles = [r, `${r}_suppleant`], choisis = (resp ?? []).filter((x) => roles.includes(x.role)), acces = !d.confidentiel || choisis.some((x) => x.profil_id === m.id);
  const periode = d.periode && dernierePeriode(d.periode, aujourdhuiParis()), faite = periode && verifs?.find((v) => v.periode === periode && v.profil_id === m.id);
  const l = (fiches ?? []) as unknown as Fiche[];
  return (
    <>
      <div className="entete">
        <div><div className="surtitre">Qualiopi</div><h1>Registres et délais</h1><p>Chaque fiche a ses étapes et ses dates limites. Le Cockpit prévient la personne responsable avant le retard.</p></div>
        <div className="barre">{acces && <Link className="bouton principal" href={`/registres/nouveau?r=${r}`}>Ouvrir une fiche</Link>}<Link className="bouton" href="/registres/reglages">Réglages</Link></div>
      </div>
      <nav className="kpis" aria-label="Registres">{(Object.keys(REGISTRES) as Registre[]).map((k) => {
        const n = toutes.filter((f) => f.registre === k).length, t = retards(k);
        return <Link key={k} className={"kpi " + (t ? "crit" : n ? "warn" : "ok")} href={`/registres?r=${k}`} aria-current={k === r ? "page" : undefined} style={k === r ? { borderColor: "var(--accent)" } : undefined}><b>{n}</b><span>{REGISTRES[k].nom}{t ? `, ${t} en retard` : ""}</span></Link>;
      })}</nav>
      <section className="panneau">
        <div className="barre" style={{ justifyContent: "space-between", marginBottom: 12 }}><h2>{d.nom}{closes ? " : fiches clôturées" : ""}</h2>
          <div className="barre">{acces && <Link className="bouton petit" href={closes ? `/registres?r=${r}` : `/registres?r=${r}&voir=closes`}>{closes ? "Fiches ouvertes" : "Fiches clôturées"}</Link>}<a className="bouton petit" href={`/registres/pdf?r=${r}`} target="_blank">{d.confidentiel ? "Registre sans nom, pour l'auditeur" : "Registre en PDF"}</a></div></div>
        {d.confidentiel && <p className="discret" style={{ marginBottom: 12 }}>{choisis.length ? `Registre confidentiel : ${acces ? "vous le voyez comme responsable" : `seules ces personnes voient les fiches : ${choisis.map((x) => (x.profils as unknown as { nom: string }).nom).join(", ")}`}.` : "Personne n'est encore choisi pour ce registre : le formulaire en ligne reste fermé. La direction choisit dans Réglages."}</p>}
        {acces && (l.length ? <div className="tableau"><table><thead><tr><th>Fiche</th><th>Personne</th><th>{closes ? "Clôture" : "Prochaine étape"}</th><th>État</th></tr></thead><tbody>{l.map((f) => {
          const e = prochaine(f.etapes_registre), etat = e && etatEtape(e), rep = f.etapes_registre.some((x) => x.etape === "mention" && x.fait_par?.includes("lien personnel"));
          return (
            <tr key={f.id}><td><Link href={`/registres/${f.id}`}><b>{f.reference}</b></Link><br /><span className="discret">{dateHeureFr(f.recu_le)}</span></td>
              <td>{f.nom ?? (d.confidentiel ? "Sans nom" : "—")}<br /><span className="discret">{r === "absence" ? `${f.donnees.signal?.split("\n").join(", ")} du ${dateFr(f.donnees.date)}` : f.donnees.qualite ?? f.donnees.type ?? f.donnees.nature?.split("\n").join(", ")}{f.sessions ? ` · ${f.sessions.intitule}` : ""}</span></td>
              <td>{closes ? dateHeureFr(f.clos_le) : f.a_verifier ? "Dire si c'est une absence" : <>{e && defEtape(r, e.etape)?.l}{e?.echeance && <><br /><span className={etat === "retard" ? "retard" : etat === "bientot" ? "bientot" : "discret"}>avant le {dateHeureFr(e.echeance)}</span></>}</>}</td>
              <td>{r === "absence" && f.niveau > 1 && <span className="pastille warn">{NIVEAUX[f.niveau]}</span>} {rep && !closes && <span className="pastille info">réponse reçue</span>} {f.accord === "desaccord" && !closes && <span className="pastille crit">pas d&apos;accord</span>} {closes ? <span className="pastille ok">clôturée</span> : f.a_verifier ? <span className="pastille warn">à vérifier</span> : etat && <span className={"pastille " + ETATS_ETAPE[etat][1]}>{ETATS_ETAPE[etat][0]}</span>}</td></tr>
          );
        })}</tbody></table></div> : <p className="vide">{closes ? "Aucune fiche clôturée." : "Aucune fiche ouverte."}</p>)}
      </section>
      {periode && <section className="panneau"><h2>Vérification {d.periode === "mois" ? "du mois" : "du trimestre"}</h2>
        {!!verifs?.length && <table><tbody>{verifs.map((v) => <tr key={v.periode + v.profil_id}><td>{nomPeriode(v.periode)}</td><td>{v.nombre ? `${v.nombre} fiche(s)` : `${d.neant} au ${dateFr(finPeriode(v.periode))}`}</td><td className="discret">confirmé par {v.nom} le {dateHeureFr(v.confirme_le)}</td></tr>)}</tbody></table>}
        {acces && !faite && <FormEtat action={confirmerPeriode.bind(null, r, periode)} bouton={`Confirmer : ${nomPeriode(periode)}`} className=""><p style={{ margin: "10px 0" }}>Relisez le registre, puis confirmez. Le Cockpit écrit le nombre de fiches que vous voyez, ou « {d.neant?.toLowerCase()} ».</p></FormEtat>}
      </section>}
    </>
  );
}
