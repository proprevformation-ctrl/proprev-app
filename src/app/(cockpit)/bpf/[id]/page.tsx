import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { NSF } from "@/data/nsf";
import { moi, peutEcrire } from "@/lib/auth";
import { anneeDepot, lignesCerfa, LIGNES_C, OBJECTIFS_F3, ORDRE_C, PUBLICS_F1, SOUS_TRAITANCES } from "@/lib/bpf";
import { heuresFormateurs, lireBpf } from "@/lib/bpfDonnees";
import { aujourdhuiParis } from "@/lib/dates";
import { dateFr, euros } from "@/lib/format";
import { supabaseServeur } from "@/lib/supabase/server";
import { enregistrerCharges, enregistrerDossiers, enregistrerFactures, marquerDepose, relierFacture, rouvrir } from "../actions";

const Options = ({ liste, ordre, code }: { liste: Record<string, string>; ordre?: string[]; code?: boolean }) => <>{(ordre ?? Object.keys(liste)).map((k) => <option key={k} value={k}>{code ? `${k} · ${liste[k]}` : liste[k]}</option>)}</>;
const nb = (n: number) => n.toLocaleString("fr-FR");

const Etat = ({ pret, confirme }: { pret: boolean; confirme: boolean }) =>
  !pret ? <span className="pastille crit">À compléter</span> : confirme ? <span className="pastille ok">Relu</span> : <span className="pastille warn">À relire</span>;

export default async function FicheBpf({ params, searchParams }: PageProps<"/bpf/[id]">) {
  const [{ id }, q] = await Promise.all([params, searchParams]);
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) redirect("/");
  const sb = await supabaseServeur();
  const lu = await lireBpf(sb, id);
  if (!lu) notFound();
  const { ex, bilan: b } = lu;
  const depose = !!ex.depose_le;
  const { data: dossiers } = !depose && b.orphelines.length
    ? await sb.from("dossiers").select("id, reference, numero_financeur, entreprises(nom)").order("created_at", { ascending: false }).limit(1000)
    : { data: [] };
  const signees = depose ? null : await heuresFormateurs(sb, ex);
  const bloquants = b.alertes.filter((a) => a.niveau === "bloquant");
  const v = (k: keyof typeof ex) => (ex[k] ?? "") as string | number;
  return (
    <>
      <div className="entete">
        <div><div className="surtitre"><Link href="/bpf">BPF</Link></div><h1>{ex.organismes?.nom} : bilan {ex.annee}</h1>
          <p>Exercice du {dateFr(ex.debut)} au {dateFr(ex.fin)}, à déposer avant le 30 avril {anneeDepot(ex.fin)}</p></div>
        <div className="barre">
          {depose ? <span className="pastille ok">Déposé le {dateFr(ex.depose_le)}</span> : <span className={"pastille " + (bloquants.length ? "warn" : "ok")}>{bloquants.length ? `${bloquants.length} point${bloquants.length > 1 ? "s" : ""} à régler` : "Prêt à déposer"}</span>}
          <a className="bouton" href={`/bpf/${id}/export`}>Télécharger en Excel</a>
        </div>
      </div>
      {typeof q.erreur === "string" && <p className="message erreur">{q.erreur}</p>}
      {typeof q.ok === "string" && <p className="message ok">Enregistré.</p>}

      {depose ? <p className="message ok">Les chiffres ci-dessous sont ceux du jour du dépôt. Ils ne changent plus, même si un dossier est modifié.</p> : (
        <section className="panneau">
          <h2>Ce qu&apos;il reste à faire</h2>
          {b.alertes.length ? <div style={{ display: "grid", gap: 8 }}>{b.alertes.map((a, i) => (
            <div key={i} className={"message " + (a.niveau === "bloquant" ? "erreur" : "alerte")}><b>{a.niveau === "bloquant" ? "À régler" : "À vérifier"} :</b> {a.texte} {a.lien && <Link href={a.lien}>Ouvrir</Link>}</div>
          ))}</div> : <p className="message ok">Tout est cohérent. Vous pouvez recopier les chiffres et déposer.</p>}
        </section>
      )}

      {!depose && <>
        <section className="panneau">
          <h2>1. Factures : qui a payé ?</h2>
          <p className="discret">Le Cockpit propose une ligne selon le payeur. Corrigez si besoin, puis enregistrez. Les montants sont hors taxes.</p>
          {b.orphelines.map((f) => (
            <form key={f.id} action={relierFacture.bind(null, id, f.id)} className="barre" style={{ margin: "10px 0" }}>
              <span><b>{f.numero}</b> du {dateFr(f.date)}, {f.payeur || "payeur inconnu"}, {euros(f.montant)} : à quel dossier la relier ?</span>
              <select name="dossier_id" required defaultValue="" style={{ width: "auto", flex: "1 1 220px" }} aria-label={`Dossier de la facture ${f.numero}`}><option value="">À choisir</option>{(dossiers ?? []).map((d) => <option key={d.id} value={d.id}>{[d.reference ?? d.numero_financeur ?? "Sans référence", (d.entreprises as unknown as { nom: string } | null)?.nom].filter(Boolean).join(" · ")}</option>)}</select>
              <button className="bouton">Relier</button>
            </form>
          ))}
          {b.factures.length ? (
            <form action={enregistrerFactures.bind(null, id, b.factures.filter((f) => f.dansExercice).map((f) => f.id))}>
              <div className="tableau bpf"><table>
                <thead><tr><th>Facture</th><th>Payeur</th><th className="n">Montant</th><th>Ligne du BPF</th><th>Part d&apos;une autre année</th><th>État</th></tr></thead>
                <tbody>{b.factures.map((f) => (
                  <tr key={f.id}>
                    <td><b>{f.numero}</b><br /><span className="discret">{dateFr(f.date)}</span></td><td>{f.payeur || "—"}</td>
                    <td className="n">{euros(f.montant)}{f.montant !== f.total && <><br /><span className="discret">sur {euros(f.total)}</span></>}</td>
                    {f.dansExercice ? <>
                      <td><select name={`ligne_${f.id}`} defaultValue={f.ligne ?? ""} aria-label={`Ligne du BPF, facture ${f.numero}`}><option value="">À choisir</option><Options liste={LIGNES_C} ordre={ORDRE_C} code /></select></td>
                      <td>{f.surDeuxExercices || f.annee_autre != null ? <div className="duo">
                        <input name={`autre_${f.id}`} inputMode="decimal" placeholder="Montant" defaultValue={f.montant_autre ?? ""} aria-label={`Montant d'une autre année, facture ${f.numero}`} />
                        <input name={`annee_${f.id}`} inputMode="numeric" placeholder="Année" defaultValue={f.annee_autre ?? ""} aria-label={`Autre année, facture ${f.numero}`} /></div> : <span className="discret">Non</span>}</td>
                    </> : <><td>{f.ligne ? `${f.ligne} · ${LIGNES_C[f.ligne]}` : "À classer dans l'autre bilan"}</td><td className="discret">Reprise d&apos;un autre exercice</td></>}
                    <td><Etat pret={!!f.ligne} confirme={f.confirme} /></td>
                  </tr>
                ))}</tbody>
              </table></div>
              <button className="bouton principal" style={{ marginTop: 12 }}>J&apos;ai relu, enregistrer les factures</button>
            </form>
          ) : <p className="vide">Aucune facture datée dans cet exercice.</p>}
        </section>

        <section className="panneau">
          <h2>2. Dossiers : qui a été formé, combien d&apos;heures ?</h2>
          <p className="discret">Les heures sont le total suivi par tous les stagiaires : 12 personnes pendant 6 heures font 72 heures. Le Cockpit propose les heures prévues : corrigez-les avec les feuilles d&apos;émargement. Pour une formation sur deux années, ne comptez que les heures de cet exercice.</p>
          {b.dossiers.length ? (
            <form action={enregistrerDossiers.bind(null, id, b.dossiers.map((d) => d.id))}>
              <div className="fichesBpf">{b.dossiers.map((d) => (
                <fieldset key={d.id} className="form">
                  <legend><Link href={`/dossiers/${d.id}`}>{d.nom}</Link> <Etat pret={d.complet} confirme={d.confirme} />{d.surDeuxExercices && <> <span className="pastille info">Sur deux exercices</span></>}</legend>
                  {d.detail && <p className="plein discret">{d.detail}</p>}
                  <label>Stagiaires<input name={`nb_${d.id}`} type="number" min={0} defaultValue={d.nb_stagiaires ?? ""} /></label>
                  <label>Heures suivies, tous stagiaires réunis<input name={`heures_${d.id}`} type="number" min={0} step="0.01" defaultValue={d.heures_stagiaires ?? ""} />{d.heures_signees != null && <span>Signées dans le Cockpit : {nb(d.heures_signees)} h</span>}</label>
                  <label>Dont stagiaires formés à distance<input name={`distance_${d.id}`} type="number" min={0} defaultValue={d.nb_distance ?? ""} /></label>
                  <label>Qui sont-ils ?<select name={`public_${d.id}`} defaultValue={d.type_stagiaire ?? ""}><option value="">À choisir</option><Options liste={PUBLICS_F1} /></select></label>
                  <label>Objectif<select name={`objectif_${d.id}`} defaultValue={d.objectif ?? ""}><option value="">À choisir</option><Options liste={OBJECTIFS_F3} /></select></label>
                  <label>Spécialité<select name={`specialite_${d.id}`} defaultValue={d.specialite ?? ""}><option value="">À choisir</option><Options liste={NSF} code /></select></label>
                  <label>Sous-traitance<select name={`st_${d.id}`} defaultValue={d.sous_traitance}><Options liste={SOUS_TRAITANCES} /></select></label>
                </fieldset>
              ))}</div>
              <button className="bouton principal" style={{ marginTop: 12 }}>J&apos;ai relu, enregistrer les dossiers</button>
            </form>
          ) : <p className="vide">Aucun dossier accordé ou réalisé pendant cet exercice.</p>}
        </section>

        <form action={enregistrerCharges.bind(null, id)} className="panneau form">
          <h2 className="plein">3. Chiffres du comptable et heures des formateurs</h2>
          <label>Chiffre d&apos;affaires global, hors taxes (€)<input name="ca_total" type="number" min={0} step="0.01" defaultValue={v("ca_total")} /></label>
          <label>Total des charges liées à la formation (€)<input name="charges_total" type="number" min={0} step="0.01" defaultValue={v("charges_total")} /></label>
          <label>Dont salaires des formateurs, compte 6411 (€)<input name="salaires_formateurs" type="number" min={0} step="0.01" defaultValue={v("salaires_formateurs")} /></label>
          <label>Dont achats et honoraires de formation, comptes 604 et 6226 (€)<input name="achats_formation" type="number" min={0} step="0.01" defaultValue={v("achats_formation")} /></label>
          {signees && signees.heuresInternes + signees.heuresExternes > 0 && <p className="plein discret">Signé dans le Cockpit pendant l&apos;exercice : {signees.internes} salarié(s) pour {nb(signees.heuresInternes)} h, {signees.externes} prestataire(s) pour {nb(signees.heuresExternes)} h. Ajoutez les séances émargées ailleurs.</p>}
          <label>Formateurs salariés, nombre<input name="formateurs_internes" type="number" min={0} defaultValue={v("formateurs_internes")} /></label>
          <label>Formateurs salariés, heures de face-à-face<input name="heures_internes" type="number" min={0} step="0.01" defaultValue={v("heures_internes")} /></label>
          <label>Formateurs prestataires, nombre<input name="formateurs_externes" type="number" min={0} defaultValue={v("formateurs_externes")} /></label>
          <label>Formateurs prestataires, heures de face-à-face<input name="heures_externes" type="number" min={0} step="0.01" defaultValue={v("heures_externes")} /></label>
          <div className="plein"><button className="bouton principal">Enregistrer</button></div>
        </form>
      </>}

      <section className="panneau">
        <h2>{depose ? "Chiffres déposés" : "4. Chiffres à recopier"}</h2>
        <p className="discret">Dans l&apos;ordre du formulaire officiel (Cerfa 10443), arrondis à l&apos;unité.</p>
        <div className="cadres">{lignesCerfa(b).map((c) => (
          <div key={c.cadre} className="tableau"><table>
            <thead><tr><th colSpan={2}>{c.cadre}</th>{c.colonnes.map((x) => <th key={x} className="n">{x}</th>)}</tr></thead>
            <tbody>{c.lignes.map((l, i) => (
              <tr key={i} className={l.total ? "total" : undefined}><td className="discret">{l.ligne}</td><td>{l.libelle}</td>{c.colonnes.map((_, j) => <td key={j} className="n">{l.valeurs[j] === undefined ? "" : nb(l.valeurs[j])}</td>)}</tr>
            ))}</tbody>
          </table></div>
        ))}</div>
      </section>

      {!depose ? (
        <form action={marquerDepose.bind(null, id)} className="panneau form">
          <h2 className="plein">5. Déposer</h2>
          <p className="plein">Recopiez ces chiffres sur <a href="https://www.monactiviteformation.emploi.gouv.fr/mon-activite-formation/" target="_blank" rel="noreferrer">Mon Activité Formation</a>, validez, puis gardez l&apos;accusé de réception. Revenez ensuite indiquer la date : le Cockpit fige les chiffres comme preuve en cas de contrôle.</p>
          <label>Date du dépôt<input name="depose_le" type="date" required max={aujourdhuiParis()} /></label>
          <div className="plein"><button className="bouton principal" disabled={!!bloquants.length}>Le bilan est déposé, figer les chiffres</button>{!!bloquants.length && <p className="discret" style={{ marginTop: 6 }}>Disponible quand tous les points « À régler » sont traités.</p>}</div>
        </form>
      ) : m.role === "direction" && (
        <form action={rouvrir.bind(null, id)} className="panneau"><p className="discret" style={{ marginBottom: 8 }}>Une erreur à corriger ? La version déposée reste dans le journal.</p><button className="bouton danger">Rouvrir le bilan</button></form>
      )}
    </>
  );
}
