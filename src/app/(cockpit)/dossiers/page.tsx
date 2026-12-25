import Link from "next/link";
import CalendrierDossiers from "@/components/CalendrierDossiers";
import { moi } from "@/lib/auth";
import { aEtape, classer, ETAPES, filtrer, libelle, moisVoisin, nbPersonnes, NOMS_TYPES, nomMois, nomOpco, parStatut, personnes, TYPES_ORDRE, type Promotion } from "@/lib/classement";
import { aujourdhuiParis } from "@/lib/dates";
import { adresse, lireDossiers, lireParametres } from "@/lib/dossiersListe";
import { dateFr, euros, STATUTS_DOSSIER } from "@/lib/format";
import { supabaseServeur } from "@/lib/supabase/server";

const COULEUR: Record<string, string> = { refuse: "crit", annule: "crit", en_analyse: "warn", depose: "warn", a_preparer: "", accorde: "info", realise: "info", facture: "ok", paye: "ok" };
/** Au-delà, les sous-dossiers s'affichent fermés pour garder une page courte. */
const OUVERTS = 40;

const dates = (p: { debut: string | null; fin: string | null }) => (!p.debut ? "" : p.debut === p.fin ? dateFr(p.debut) : `${dateFr(p.debut)} au ${dateFr(p.fin)}`);
const nb = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;

export default async function Dossiers({ searchParams }: PageProps<"/dossiers">) {
  const params = await searchParams;
  const { f, vue, mois } = lireParametres(params);
  const m = await moi();
  const tous = await lireDossiers(await supabaseServeur());
  const vus = filtrer(tous, f), classes = classer(vus);
  const parType = filtrer(tous, { ...f, type: undefined, groupe: undefined }), parEtape = filtrer(tous, { ...f, statut: "tous" });
  // chaque lien garde les autres choix en cours ; l'étape seulement si elle a été choisie
  const courant = { statut: params.statut ? f.statut : undefined, type: f.type, q: f.q, groupe: f.groupe, vue: vue === "liste" ? undefined : vue, mois: vue === "liste" ? undefined : mois };
  const vers = (p: Record<string, string | undefined>) => adresse("/dossiers", { ...courant, ...p });
  const fichier = (format: string, p: Record<string, string | undefined> = {}) => adresse("/dossiers/export", { ...courant, statut: f.statut, format, ...p });
  const telecharge = m.role !== "formateur";
  const pas = vue === "annee" ? 12 : 1;
  const nomGroupe = f.groupe ? classes[0]?.groupes.flatMap((g) => [g, ...g.promotions]).find((x) => x.cle === f.groupe)?.nom : null;

  const lignes = (p: Promotion, parOpco: boolean) => p.dossiers.map((d) => {
    const qui = personnes(d), ref = d.reference || d.numero_financeur;
    return (
      <tr key={d.id}>
        <td><Link href={`/dossiers/${d.id}`}><b>{qui.length ? qui.join(", ") : libelle(d)}</b></Link>{!!qui.length && ref && <><br /><span className="discret">{ref}</span></>}</td>
        <td>{d.entreprises?.nom ?? "—"}</td>
        <td>{parOpco ? d.numero_financeur ?? "—" : <>{d.financeur || d.entreprises?.opco ? nomOpco(d) : "—"}<br /><span className="discret">{d.numero_financeur ?? ""}</span></>}</td>
        <td>{dates({ debut: d.date_debut, fin: d.date_fin ?? d.date_debut }) || "—"}</td>
        <td><span className={"pastille " + (COULEUR[d.statut] ?? "")}>{STATUTS_DOSSIER[d.statut]}</span></td>
        <td className="n">{euros(d.montant_accorde)}</td>
      </tr>
    );
  });

  return (
    <>
      <div className="entete">
        <div><div className="surtitre">Formation</div><h1>Dossiers et financements</h1></div>
        <Link className="bouton principal" href="/dossiers/nouveau">Nouveau dossier</Link>
      </div>

      <nav className="kpis" aria-label="Type de financement">
        {TYPES_ORDRE.map((t) => ({ t, l: parType.filter((d) => d.type === t) })).filter(({ t, l }) => l.length || t === f.type || ["alternance", "contrat_pro", "pdc"].includes(t)).map(({ t, l }) => (
          <Link key={t} className={`kpi type t-${t}`} aria-current={f.type === t ? "true" : undefined} href={vers({ type: f.type === t ? undefined : t, groupe: undefined })}>
            <b>{l.length}</b><span>{NOMS_TYPES[t]}<br />{nb(nbPersonnes(l), "personne")}</span>
          </Link>
        ))}
      </nav>

      <nav className="onglets" aria-label="Étape du dossier">
        {Object.entries(ETAPES).map(([s, nom]) => (
          <Link key={s} href={vers({ statut: s })} aria-current={f.statut === s ? "true" : undefined}>{nom} <small>{parEtape.filter((d) => aEtape(d, s)).length}</small></Link>
        ))}
      </nav>

      <form className="barre">
        {Object.entries({ ...courant, q: undefined }).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
        <input type="search" name="q" aria-label="Rechercher" placeholder="Nom, entreprise, promotion, référence, n° financeur" defaultValue={f.q ?? ""} />
        <button className="bouton">Chercher</button>
      </form>

      <div className="barre">
        <div className="onglets vues">
          <Link href={vers({ vue: undefined, mois: undefined })} aria-current={vue === "liste" ? "true" : undefined}>Liste</Link>
          <Link href={vers({ vue: "mois", mois })} aria-current={vue === "mois" ? "true" : undefined}>Calendrier du mois</Link>
          <Link href={vers({ vue: "annee", mois })} aria-current={vue === "annee" ? "true" : undefined}>Calendrier de l&apos;année</Link>
        </div>
        {telecharge && <div className="barre droite">
          {vue === "liste" ? <a className="bouton" href={fichier("xlsx")}>Télécharger en Excel</a> : <>
            <a className="bouton" href={fichier("pdf")}>Télécharger en PDF</a>
            <a className="bouton" href={fichier("ics")} title="Fichier à ouvrir avec Google Agenda, Outlook ou le téléphone">Ajouter à mon agenda</a>
          </>}
        </div>}
      </div>

      {f.groupe && <p className="message ok">Sous-dossier affiché seul{nomGroupe ? <> : <b>{nomGroupe}</b></> : ""}. <Link href={vers({ groupe: undefined })}>Tout afficher</Link></p>}

      {vue !== "liste" ? <>
        <div className="barre moisChoisi">
          <Link className="bouton petit" href={vers({ mois: moisVoisin(mois, -pas) })} aria-label="Période précédente">←</Link>
          <h2>{vue === "mois" ? nomMois(mois) : mois.slice(0, 4)}</h2>
          <Link className="bouton petit" href={vers({ mois: moisVoisin(mois, pas) })} aria-label="Période suivante">→</Link>
          <Link className="bouton petit" href={vers({ mois: aujourdhuiParis().slice(0, 7) })}>Aujourd&apos;hui</Link>
        </div>
        <CalendrierDossiers dossiers={vus} vue={vue} mois={mois} jour={aujourdhuiParis()} lien={(groupe) => vers({ groupe, vue: undefined, mois: undefined })} />
      </> : classes.map((c) => (
        <section key={c.type} className="classe">
          <h2 className={`t-${c.type}`}>{c.nom} <small>{nb(c.nb, "dossier")}, {nb(c.personnes, "personne")}</small></h2>
          {c.groupes.map((g) => (
            <details key={`${g.cle}-${vus.length <= OUVERTS}`} className="tableau groupe" open={vus.length <= OUVERTS}>
              <summary>
                <span><b>{g.nom}</b><br /><span className="discret">{nb(g.nb, "dossier")}{c.parOpco ? `, ${nb(g.promotions.length, "session")}` : g.debut ? `, ${dates(g)}` : ""}</span></span>
                <span className="barre">
                  {!Object.hasOwn(STATUTS_DOSSIER, f.statut ?? "") && parStatut(g.promotions.flatMap((p) => p.dossiers)).map(([s, n]) => <span key={s} className={"pastille " + COULEUR[s]}>{n} {STATUTS_DOSSIER[s].toLowerCase()}</span>)}
                  {telecharge && <a className="bouton petit" href={fichier("xlsx", { groupe: g.cle })} aria-label={`Télécharger ${g.nom} en Excel`}>Excel</a>}
                </span>
              </summary>
              <table>
                <thead><tr><th>Apprenants</th><th>Entreprise</th><th>{c.parOpco ? "N° financeur" : "Financeur"}</th><th>Dates</th><th>Statut</th><th className="n">Accordé</th></tr></thead>
                {g.promotions.map((p) => (
                  <tbody key={p.cle}>
                    {c.parOpco && <tr className="session"><th colSpan={6} scope="rowgroup">{p.nom}{p.debut ? `, ${dates(p)}` : ""}</th></tr>}
                    {lignes(p, c.parOpco)}
                  </tbody>
                ))}
              </table>
            </details>
          ))}
        </section>
      ))}
      {!vus.length && <p className="vide">Aucun dossier avec ces filtres. <Link href="/dossiers?statut=tous">Tout afficher</Link></p>}
    </>
  );
}
