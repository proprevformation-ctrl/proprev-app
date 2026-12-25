import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import ChampsAlternance from "@/components/ChampsAlternance";
import Copier from "@/components/Copier";
import CopierLien from "@/components/CopierLien";
import FormEtat from "@/components/FormEtat";
import { BLOCS, NOTICE, PARTIES, type Partie } from "@/data/alternance";
import { opco, OPCOS } from "@/data/opco";
import { financement, limiteDepot, nombre, periodesRemuneration, salaireEmbauche } from "@/lib/alternance/calculs";
import { controlerContrat, manques as champsManquants } from "@/lib/alternance/controles";
import { circuits, COLONNES, etape, lienQuestionnaire, lireCfa, modifiable, nomApprenti, RELANCES_MAX, signe, type Ligne } from "@/lib/alternance/dossier";
import { moi, peutEcrire } from "@/lib/auth";
import { aujourdhuiParis } from "@/lib/dates";
import { dateFr, dateHeureFr, euros } from "@/lib/format";
import { lienSignature } from "@/lib/signature";
import { supabaseServeur } from "@/lib/supabase/server";
import * as agir from "../actions";

const ETAPES = ["Informations", "Signatures", "Dépôt", "Accord", "Facturation"];
const TYPES = { opco: "OPCO", employeur: "Employeur", frais: "OPCO, frais annexes" };
const ETATS: Record<string, [string, string]> = { a_venir: ["attend son tour", ""], en_attente: ["à signer", "warn"], signe: ["signé", "ok"], refuse: ["refusé", "crit"] };
type S = { id: string; titre: string; statut: string; groupe: string | null; ordre: number; signataire_nom: string; signataire_email: string; jeton: string; signe_le: string | null; fichier_signe: string | null; expire_le: string };

export default async function FicheContrat({ params }: PageProps<"/alternance/[id]">) {
  const { id } = await params;
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) redirect("/");
  const sb = await supabaseServeur();
  const { data } = await sb.from("contrats_alternance").select(COLONNES).eq("id", id).maybeSingle();
  if (!data) notFound();
  const c = data as unknown as Ligne, d = c.dossiers, jour = aujourdhuiParis();
  const [{ data: sg }, { data: organismes }, { data: voisins }] = await Promise.all([
    sb.from("signatures").select("id, titre, statut, groupe, ordre, signataire_nom, signataire_email, jeton, signe_le, fichier_signe, expire_le").eq("dossier_id", c.dossier_id).order("created_at", { ascending: false }).order("ordre"),
    sb.from("organismes").select("id, nom").order("nom"),
    d.entreprise_id ? sb.from("contrats_alternance").select(COLONNES).eq("dossiers.entreprise_id", d.entreprise_id).neq("id", id) : Promise.resolve({ data: [] }),
  ]);
  const autres = ((voisins ?? []) as unknown as Ligne[]).filter((o) => !o.rupture_le && !["annule", "refuse"].includes(o.dossiers.statut));
  const aRecopier = { employeur: autres.filter(modifiable).length, formation: autres.filter((o) => modifiable(o) && o.dossiers.formation_id === d.formation_id).length } as Partial<Record<Partie, number>>;
  const { cfa, manques } = lireCfa(d.organismes);
  const verdicts = controlerContrat(c, cfa, manques, jour, d.statut !== "a_preparer", autres);
  if (!d.financeur) verdicts.push({ niveau: "attention", titre: "OPCO à préciser", detail: "Choisissez l'OPCO de l'employeur : il figure dans la convention et sur les factures." });
  const bloquants = verdicts.filter((v) => v.niveau === "bloquant");
  const limite = c.contrat.debut ? limiteDepot(c.contrat.debut) : null, e = etape(c, jour, limite, d.statut !== "a_preparer" || !bloquants.length);
  const signatures = (sg ?? []) as S[], docs = [["cerfa", "Contrat d'apprentissage (Cerfa 10103*14)"], ["convention", "Convention de formation"]] as const;
  const listes = { cerfa: circuits(signatures, "cerfa"), convention: circuits(signatures, "convention") };
  const verrou = !!(listes.cerfa || listes.convention);
  const plan = financement(c.contrat, c.formation, c.apprenti), periodes = periodesRemuneration(c.apprenti.naissance, c.contrat);
  const salaire = salaireEmbauche(periodes, c.contrat, (nombre(c.employeur.heures) ?? 0) + (nombre(c.employeur.minutes) ?? 0) / 60);
  const echeances = [...c.echeances_alternance].sort((a, b) => a.exigible_le.localeCompare(b.exigible_le) || a.libelle.localeCompare(b.libelle));
  const cible = opco(d.financeur), depose = d.statut !== "a_preparer", facturees = echeances.some((x) => x.facture_id);
  return (
    <>
      <div className="entete">
        <div>
          <div className="surtitre"><Link href="/alternance">Alternance</Link> · {d.financeur ?? "OPCO à préciser"}{d.numero_financeur && ` · dossier n° ${d.numero_financeur}`}</div>
          <h1>{nomApprenti(c.apprenti)}</h1>
          <p>{c.employeur.denomination ?? "Employeur à préciser"} · {c.formation.intitule ?? "Formation à préciser"} · du {dateFr(c.contrat.debut)} au {dateFr(c.contrat.fin)}</p>
        </div>
        <div className="barre">{d.entreprise_id && <Link className="bouton" href={`/alternance/societe/${d.entreprise_id}`}>{autres.length ? `Demande de la société (${autres.length + 1} alternants)` : "Fiche de demande"}</Link>}<Link className="bouton" href={`/dossiers/${d.id}`}>Dossier, tâches et mails</Link></div>
      </div>
      <ol className="etapes" aria-label="Étapes du contrat">{ETAPES.map((t, i) => <li key={t} className={e.n > i + 1 && e.n < 9 ? "fait" : ""} aria-current={e.n === i + 1 ? "step" : undefined}>{i + 1}. {t}</li>)}</ol>
      <p className={"message " + (e.urgent ? "erreur" : "ok")}><b>À faire maintenant :</b> {e.action}{/[.!?]$/.test(e.action) ? "" : "."}</p>
      {c.rupture_le && <p className="message alerte">Contrat rompu le {dateFr(c.rupture_le)}.</p>}

      <section className="panneau">
        <h2>1. Informations</h2>
        <div className="grille2">
          {(["employeur", "apprenti"] as const).map((p) => {
            const q = c.questionnaires_alternance.find((x) => x.partie === p), n = champsManquants(p, c[p]).length;
            return (
              <div key={p}>
                <h3 className="sousTitre">{PARTIES[p]} <span className={"pastille " + (n ? "warn" : "ok")}>{n ? `${n} à compléter` : "complet"}</span></h3>
                {q && <p className="discret">{q.recu_le ? `Réponse reçue le ${dateHeureFr(q.recu_le)}.` : `Envoyé le ${dateHeureFr(q.envoye_le)} à ${q.email}. Rappels : ${q.relances} sur ${RELANCES_MAX}.`}{q.erreur && <span className="retard"> Dernier mail non parti : {q.erreur}</span>}</p>}
                {q && !q.recu_le && <p><CopierLien url={lienQuestionnaire(q.jeton)} nom={PARTIES[p]} /></p>}
                {!depose && !verrou && <FormEtat action={agir.envoyerQuestionnaire.bind(null, id, p)} bouton={q ? "Renvoyer le questionnaire" : "Envoyer le questionnaire"} principal={!q && n > 0} version={q?.envoye_le}>
                  <label className="plein">E-mail<input name="email" type="email" required defaultValue={q?.email ?? (p === "employeur" ? c.employeur.signataire_email ?? c.employeur.courriel : c.apprenti.courriel) ?? ""} /></label>
                </FormEtat>}
              </div>
            );
          })}
        </div>
        <h3 className="sousTitre">Vérifier ou remplir soi-même</h3>
        {verrou && <p className="discret">Les informations sont figées, car des documents sont signés ou en cours de signature.</p>}
        {(Object.keys(PARTIES) as Partie[]).map((p) => (
          <details key={p} className="post">
            <summary><b>{PARTIES[p]}</b></summary>
            {p === "contrat" && periodes.length > 0 && <p className="message ok" style={{ marginBottom: 12 }}>Rémunération calculée : {periodes.map((x) => `du ${dateFr(x.du)} au ${dateFr(x.au)}, ${x.taux} % du ${c.contrat.base ?? "SMIC"}`).join(" ; ")}. Salaire à l&apos;embauche : {salaire == null ? "à saisir" : euros(salaire)}.</p>}
            {verrou || depose ? (
              <table><tbody>{BLOCS[p].flatMap((b) => b.champs.filter((x) => c[p][x.k]).map((x) => {
                const v = c[p][x.k], texte = x.type === "date" ? dateFr(v) : x.options?.[v] ?? v;
                return <tr key={x.k}><td className="discret">{x.l}</td><td>{texte}</td><td className="n"><Copier texte={texte} nom={x.l} /></td></tr>;
              }))}</tbody></table>
            ) : <FormEtat action={agir.enregistrerPartie.bind(null, id, p)} bouton="Enregistrer" principal version={c.updated_at}><ChampsAlternance blocs={BLOCS[p]} d={c[p]} />{!!aRecopier[p] && <label className="coche plein"><input type="checkbox" name="aussi" defaultChecked /> Enregistrer aussi pour {aRecopier[p] === 1 ? "l'autre alternant" : `les ${aRecopier[p]} autres alternants`} de cette société</label>}</FormEtat>}
          </details>
        ))}
        {!depose && <details className="post"><summary><b>OPCO et organisme</b></summary>
          <FormEtat action={agir.changerOpco.bind(null, id)} bouton="Enregistrer" version={`${d.financeur}${d.organismes?.id}`}>
            <label>OPCO de l&apos;employeur<select name="opco" defaultValue={cible?.nom ?? ""}><option value="">À préciser</option>{OPCOS.map((o) => <option key={o.nom}>{o.nom}</option>)}</select></label>
            <label>Organisme<select name="organisme_id" defaultValue={d.organismes?.id ?? ""}><option value="">À préciser</option>{(organismes ?? []).map((o) => <option key={o.id} value={o.id}>{o.nom}</option>)}</select></label>
          </FormEtat>
        </details>}
      </section>

      <section className="panneau">
        <h2>Contrôles</h2>
        {verdicts.length ? <div style={{ display: "grid", gap: 8 }}>{verdicts.map((v, i) => (
          <div key={i} className={"message " + (v.niveau === "bloquant" ? "erreur" : "alerte")}><b>{v.niveau === "bloquant" ? "À corriger" : "Attention"} : {v.titre}.</b> {v.detail}</div>
        ))}</div> : <p className="message ok">Rien à corriger.</p>}
        <p className="discret" style={{ marginTop: 10 }}>{manques.length > 0 && <><Link href="/alternance/cfa">Compléter l&apos;identité du CFA</Link> · </>}<a href={NOTICE} target="_blank" rel="noreferrer">Notice officielle du Cerfa</a></p>
      </section>

      <section className="panneau">
        <h2>2. Documents et signatures</h2>
        <div className="grille2">{docs.map(([k, titre]) => {
          const l = listes[k];
          return (
            <div key={k}>
              <h3 className="sousTitre">{titre} {l && <span className={"pastille " + (signe(l) ? "ok" : "warn")}>{signe(l) ? "signé par tous" : "en cours"}</span>}</h3>
              {l ? <>
                <table><tbody>{l.sort((a, b) => a.ordre - b.ordre).map((s) => (
                  <tr key={s.id}><td>{s.signataire_nom}<br /><span className="discret">{s.signataire_email}</span></td>
                    <td><span className={"pastille " + ETATS[s.statut]?.[1]}>{ETATS[s.statut]?.[0]}</span>{s.signe_le && <><br /><span className="discret">{dateHeureFr(s.signe_le)}</span></>}{s.statut === "en_attente" && new Date(s.expire_le) < new Date() && <><br /><span className="retard">lien expiré</span></>}</td>
                    <td>{s.statut === "en_attente" && <CopierLien url={lienSignature(s.jeton)} nom={s.signataire_nom} />}</td></tr>
                ))}</tbody></table>
                <div className="barre" style={{ marginTop: 10 }}>
                  <a className="bouton" href={`/alternance/${id}/signe/${l[0].groupe}`} target="_blank" rel="noopener">{signe(l) ? "Télécharger le document signé" : "Voir le document"}</a>
                  {!depose && <form action={agir.annulerCircuit.bind(null, id, l[0].groupe!)}><button className="bouton danger">Annuler la signature</button></form>}
                </div>
              </> : <>
                <p><a className="bouton" href={`/alternance/${id}/pdf/${k}`} target="_blank" rel="noopener">Relire le PDF</a></p>
                {!depose && <div style={{ marginTop: 10 }}><FormEtat action={agir.faireSigner.bind(null, id, k)} bouton="Faire signer" principal={!bloquants.length} /></div>}
              </>}
            </div>
          );
        })}</div>
        <p className="discret" style={{ marginTop: 10 }}>Chaque personne reçoit son lien par mail à son tour : employeur, apprenti (et son représentant s&apos;il est mineur), puis CFA. C&apos;est une signature électronique simple. Si un OPCO demande un autre niveau, imprimez le PDF et faites signer sur papier.</p>
      </section>

      <section className="panneau">
        <h2>3. Dépôt à l&apos;OPCO</h2>
        {depose ? <p>Déposé le {dateFr(d.date_depot)}.</p> : <>
          <p>{limite ? <>À transmettre au plus tard le <b>{dateFr(limite)}</b> (5 jours ouvrables après le début).</> : "La date limite s'affichera avec la date de début."} Joignez le Cerfa signé, la convention signée et le programme.</p>
          {cible && <p style={{ margin: "10px 0" }}><a className="bouton" href={cible.espace ?? cible.site} target="_blank" rel="noreferrer">Ouvrir {cible.nom}</a></p>}
          <FormEtat action={agir.noterDepot.bind(null, id)} bouton="Noter le dépôt">
            <label>Date du dépôt<input name="date_depot" type="date" required defaultValue={jour} max={jour} /></label>
            <label>N° donné par l&apos;OPCO, s&apos;il est connu<input name="numero" /></label>
            <label className="coche plein"><input type="checkbox" name="papier" /> Documents signés sur papier</label>
          </FormEtat>
        </>}
      </section>

      {depose && <section className="panneau">
        <h2>4. Accord de l&apos;OPCO</h2>
        {echeances.length > 0 && <p>Accord noté, dossier n° {d.numero_financeur}{d.montant_accorde != null && <>, <b>{euros(d.montant_accorde)}</b> à payer par l&apos;OPCO sur tout le contrat</>}.</p>}
        {!facturees && !c.rupture_le && <FormEtat action={agir.noterAccord.bind(null, id)} bouton={echeances.length ? "Recalculer l'échéancier" : "Noter l'accord et créer l'échéancier"} principal={!echeances.length} version={`${d.numero_financeur}${echeances.length}`}>
          <label>N° de dossier de l&apos;OPCO *<input name="numero" required defaultValue={d.numero_financeur ?? ""} /></label>
          <label>Montant annuel accordé (€) *<input name="npec" required inputMode="decimal" defaultValue={plan ? String(plan.annuel).replace(".", ",") : ""} /></label>
        </FormEtat>}
      </section>}

      {echeances.length > 0 && <section className="panneau" id="facturation">
        <h2>5. Facturation</h2>
        <div className="tableau"><table>
          <thead><tr><th>Échéance</th><th>À partir du</th><th className="n">Montant</th><th>Facture</th><th>Certificat</th></tr></thead>
          <tbody>{echeances.map((x) => (
            <tr key={x.id}>
              <td><b>{x.libelle}</b><br /><span className="discret">{TYPES[x.type]}{x.periode_debut && ` · période du ${dateFr(x.periode_debut)} au ${dateFr(x.periode_fin)}`}</span>
                {!x.facture_id && <details><summary className="discret">Modifier</summary>
                  <FormEtat action={agir.enregistrerEcheance.bind(null, id, x.id)} bouton="Enregistrer" version={`${x.libelle}${x.montant}${x.exigible_le}${x.periode_debut}${x.periode_fin}`}>
                    <label>Libellé<input name="libelle" required defaultValue={x.libelle} /></label>
                    <label>Montant (€)<input name="montant" required inputMode="decimal" defaultValue={String(x.montant).replace(".", ",")} /></label>
                    <label>À facturer à partir du<input name="exigible_le" type="date" required defaultValue={x.exigible_le} /></label>
                    <label>Période, du<input name="periode_debut" type="date" defaultValue={x.periode_debut ?? ""} /></label>
                    <label>au<input name="periode_fin" type="date" defaultValue={x.periode_fin ?? ""} /></label>
                  </FormEtat>
                  <form action={agir.supprimerEcheance.bind(null, id, x.id)} style={{ marginTop: 8 }}><button className="bouton petit danger">Supprimer cette ligne</button></form>
                </details>}
              </td>
              <td className={!x.facture_id && x.exigible_le <= jour ? "bientot" : ""}>{dateFr(x.exigible_le)}</td>
              <td className="n">{euros(x.montant)}</td>
              <td>{x.factures ? <>
                <a href={`/alternance/${id}/pdf/${x.facture_id}`} target="_blank" rel="noopener">{x.factures.numero}</a><br />
                {x.factures.statut === "payee" ? <span className="pastille ok">{Number(x.montant) < 0 ? "remboursé" : "payée"}</span> : <form action={agir.marquerPayee.bind(null, id, x.factures.id)}><button className="bouton petit">{Number(x.montant) < 0 ? "Noter le remboursement" : "Noter le paiement"}</button></form>}
              </> : x.exigible_le <= jour ? <FormEtat action={agir.facturer.bind(null, id, x.id)} bouton={Number(x.montant) < 0 ? "Émettre l'avoir" : "Émettre la facture"} principal className="" /> : <span className="discret">pas encore</span>}</td>
              <td>{x.periode_debut && x.periode_fin && (x.periode_fin <= jour ? <details><summary>Créer</summary>
                <form action={`/alternance/${id}/pdf/certificat`} target="_blank" style={{ display: "grid", gap: 8, minWidth: 170 }}>
                  <input type="hidden" name="du" value={x.periode_debut} /><input type="hidden" name="au" value={x.periode_fin} />
                  <label className="discret">Heures suivies au CFA, d&apos;après l&apos;émargement<input name="heures" required inputMode="decimal" /></label>
                  <label className="discret">Absence ou suspension à signaler<input name="absences" /></label>
                  <button className="bouton petit">Ouvrir le PDF</button>
                </form>
              </details> : <span className="discret">fin de période le {dateFr(x.periode_fin)}</span>)}</td>
            </tr>
          ))}</tbody>
        </table></div>
        {echeances.some((x) => x.type === "employeur" && x.libelle.startsWith("Participation")) && <p className="discret" style={{ marginTop: 10 }}>Joignez la facture de participation de l&apos;employeur à celle du solde, sinon l&apos;OPCO ne le paie pas. Elle se facture après 45 jours de présence en entreprise : ajustez sa date au besoin.</p>}
        <p className="discret" style={{ marginTop: 10 }}>Le solde se facture dans les 4 mois qui suivent la fin du contrat.</p>
        <details style={{ marginTop: 12 }}><summary><b>Ajouter une ligne</b> (repas, hébergement, premier équipement…)</summary>
          <FormEtat action={agir.enregistrerEcheance.bind(null, id, null)} bouton="Ajouter" version={String(echeances.length)}>
            <label>Payeur<select name="type" defaultValue="frais"><option value="frais">OPCO, frais annexes</option><option value="opco">OPCO, formation</option><option value="employeur">Employeur</option></select></label>
            <label>Libellé<input name="libelle" required /></label>
            <label>Montant (€)<input name="montant" required inputMode="decimal" /></label>
            <label>À facturer à partir du<input name="exigible_le" type="date" required defaultValue={jour} /></label>
          </FormEtat>
        </details>
      </section>}

      {depose && !c.rupture_le && <details className="panneau">
        <summary><b>Le contrat est rompu</b></summary>
        <p style={{ margin: "10px 0" }}>Le Cockpit recalcule ce qui est dû au nombre de jours réalisés, remplace les échéances non facturées et crée les tâches de suivi.</p>
        <FormEtat action={agir.rompre.bind(null, id)} bouton="Enregistrer la rupture" danger>
          <label>Dernier jour du contrat<input name="rupture_le" type="date" required min={c.contrat.debut} max={c.contrat.fin} /></label>
          {echeances.length > 0 && <label>Montant annuel accordé (€)<input name="npec" required inputMode="decimal" defaultValue={plan ? String(plan.annuel).replace(".", ",") : ""} /></label>}
          <label className="coche plein"><input type="checkbox" name="probatoire" /> Pendant les 45 premiers jours de présence en entreprise</label>
        </FormEtat>
      </details>}
    </>
  );
}
