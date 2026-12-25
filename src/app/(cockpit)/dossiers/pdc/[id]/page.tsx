import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import ChampsAlternance from "@/components/ChampsAlternance";
import Copier from "@/components/Copier";
import CopierLien from "@/components/CopierLien";
import FormEtat from "@/components/FormEtat";
import type { Bloc, Donnees } from "@/data/alternance";
import { opco } from "@/data/opco";
import { BLOCS_DEMANDE, BLOCS_SALARIE, PORTAILS } from "@/data/pdc";
import { nettoyerNir } from "@/lib/alternance/controles";
import { circuits, signe } from "@/lib/alternance/dossier";
import { moi, peutEcrire } from "@/lib/auth";
import { aujourdhuiParis } from "@/lib/dates";
import { dateFr, dateHeureFr, euros } from "@/lib/format";
import { COLONNES_PDC, lireOrganisme, type Demande } from "@/lib/pdc/demande";
import { controlerDemande, jours, lieu, nomSalarie, prix, type Controle } from "@/lib/pdc/regles";
import { lienSignature } from "@/lib/signature";
import { supabaseServeur } from "@/lib/supabase/server";
import * as agir from "../actions";

const ETAPES = ["Demande", "Salariés", "Convention", "Dépôt"];
const ETATS: Record<string, [string, string]> = { a_venir: ["attend son tour", ""], en_attente: ["à signer", "warn"], signe: ["signé", "ok"], refuse: ["refusé", "crit"] };

/** Valeurs lisibles d'une fiche, à recopier sur le portail. */
const valeurs = (blocs: Bloc[], d: Donnees): [string, string][] => blocs.flatMap((b) => b.champs).filter((c) => d[c.k]).map((c) => [
  c.l, c.k === "nir" ? nettoyerNir(d.nir) : c.type === "date" ? dateFr(d[c.k]) : c.type === "ouinon" ? (d[c.k] === "oui" ? "Oui" : "Non") : c.options?.[d[c.k]] ?? d[c.k],
]);

function Recopier({ titre, lignes }: { titre: string; lignes: [string, string][] }) {
  return (
    <details className="post"><summary><b>{titre}</b></summary>
      <table><tbody>{lignes.map(([l, v]) => <tr key={l}><td className="discret">{l}</td><td style={{ whiteSpace: "pre-line" }}>{v}</td><td className="n"><Copier texte={v} nom={l} /></td></tr>)}</tbody></table>
    </details>
  );
}
function Alertes({ liste, vide }: { liste: Controle[]; vide: string }) {
  return liste.length ? <div style={{ display: "grid", gap: 8 }}>{liste.map((v, i) => (
    <div key={i} className={"message " + (v.niveau === "bloquant" ? "erreur" : "alerte")}><b>{v.niveau === "bloquant" ? "À corriger" : "Attention"} : {v.titre}.</b> {v.detail}</div>
  ))}</div> : <p className="message ok">{vide}</p>;
}

export default async function FicheDemande({ params }: PageProps<"/dossiers/pdc/[id]">) {
  const { id } = await params;
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) redirect("/");
  const sb = await supabaseServeur();
  const { data } = await sb.from("demandes_pdc").select(COLONNES_PDC).eq("id", id).maybeSingle();
  if (!data) notFound();
  const x = data as unknown as Demande, d = x.donnees, dossier = x.dossiers;
  const salaries = [...x.salaries_pdc].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const [{ data: signatures }, { data: connus }] = await Promise.all([
    sb.from("signatures").select("id, titre, statut, groupe, ordre, signataire_nom, signataire_email, jeton, signe_le, expire_le").eq("dossier_id", x.dossier_id).order("created_at", { ascending: false }).order("ordre"),
    dossier.entreprise_id ? sb.from("apprenants").select("id, nom, prenom").eq("entreprise_id", dossier.entreprise_id).order("nom").limit(500) : Promise.resolve({ data: [] }),
  ]);
  const circuit = circuits(signatures ?? [], "convention"), depose = dossier.statut !== "a_preparer", fige = depose || !!circuit;
  const { organisme: o, manques } = lireOrganisme(dossier.organismes), jour = aujourdhuiParis();
  const controles = controlerDemande(d, salaries, manques, jour), pour = (p: Controle["pour"]) => controles.filter((v) => v.pour === p);
  const prete = !pour("convention").some((v) => v.niveau === "bloquant"), depotPret = prete && !pour("depot").some((v) => v.niveau === "bloquant");
  const p = prix(d, salaries.length), n = jours(d), cible = opco(d.opco), portail = PORTAILS[d.opco];
  const autres = (connus ?? []).filter((a) => !salaries.some((s) => s.apprenant_id === a.id));
  const deSalarie = new Set(["Aucun salarié", ...salaries.map((s) => nomSalarie(s.donnees))]);
  const demandeOk = !pour("convention").some((v) => v.niveau === "bloquant" && !deSalarie.has(v.titre));
  const etape = depose ? 5 : signe(circuit) ? 4 : prete ? 3 : demandeOk ? 2 : 1;
  const incomplet = (s: (typeof salaries)[number]) => controles.some((v) => v.titre === nomSalarie(s.donnees) && v.niveau === "bloquant");
  return (
    <>
      <div className="entete">
        <div>
          <div className="surtitre"><Link href="/dossiers?type=pdc">PDC</Link> · {d.opco ?? "OPCO à préciser"}{dossier.numero_financeur && ` · dossier n° ${dossier.numero_financeur}`}</div>
          <h1>{d.denomination ?? "Société à préciser"}</h1>
          <p>{d.intitule ?? "Formation à préciser"}{d.debut && ` · du ${dateFr(d.debut)} au ${dateFr(d.fin)}`}{p && ` · ${euros(p.total)} HT`}</p>
        </div>
        <div className="barre">
          {prete && !circuit && <a className="bouton principal" href={`/dossiers/pdc/${id}/convention`} target="_blank" rel="noopener">Générer la convention</a>}
          <Link className="bouton" href={`/dossiers/${x.dossier_id}`}>Dossier, tâches et facture</Link>
        </div>
      </div>
      <ol className="etapes" aria-label="Étapes de la demande">{ETAPES.map((t, i) => <li key={t} className={etape > i + 1 ? "fait" : ""} aria-current={etape === i + 1 ? "step" : undefined}>{i + 1}. {t}</li>)}</ol>
      {fige && <p className="message alerte">{depose ? `Demande déposée le ${dateFr(dossier.date_depot)}.` : "La convention est signée ou en cours de signature."} Les informations sont figées.</p>}

      <section className="panneau">
        <h2>1. La demande</h2>
        {fige ? <Recopier titre="Société, formation et financement" lignes={valeurs(BLOCS_DEMANDE, d)} />
          : <FormEtat action={agir.enregistrerDemande.bind(null, id)} bouton="Enregistrer la demande" principal version={x.updated_at}><ChampsAlternance blocs={BLOCS_DEMANDE} d={d} /></FormEtat>}
      </section>

      <section className="panneau" id="salaries">
        <h2>2. Les salariés ({salaries.length})</h2>
        {salaries.map((s) => (
          <details key={s.id} className="post">
            <summary><b>{nomSalarie(s.donnees)}</b> <span className={"pastille " + (incomplet(s) ? "warn" : "ok")}>{incomplet(s) ? "à compléter" : "complet"}</span></summary>
            {fige ? <table><tbody>{valeurs(BLOCS_SALARIE, s.donnees).map(([l, v]) => <tr key={l}><td className="discret">{l}</td><td>{v}</td></tr>)}</tbody></table> : <>
              <FormEtat action={agir.enregistrerSalarie.bind(null, id, s.id)} bouton="Enregistrer ce salarié" version={s.updated_at}><ChampsAlternance blocs={BLOCS_SALARIE} d={s.donnees} /></FormEtat>
              <form action={agir.retirerSalarie.bind(null, id, s.id)}><button className="bouton petit danger">Retirer de la demande</button></form>
            </>}
          </details>
        ))}
        {!fige && <>
          <details className="post" open={!salaries.length}>
            <summary><b>Ajouter un salarié</b></summary>
            <FormEtat action={agir.enregistrerSalarie.bind(null, id, null)} bouton="Ajouter ce salarié" principal={!salaries.length} version={String(salaries.length)}><ChampsAlternance blocs={BLOCS_SALARIE} d={{ rqth: "non" }} /></FormEtat>
          </details>
          {autres.length > 0 && <details className="post">
            <summary><b>Reprendre un salarié déjà connu de cette société</b></summary>
            <FormEtat action={agir.reprendreSalarie.bind(null, id)} bouton="Ajouter" version={String(salaries.length)}>
              <label className="plein">Salarié<select name="apprenant_id" defaultValue="" required><option value="">À choisir</option>{autres.map((a) => <option key={a.id} value={a.id}>{a.nom} {a.prenom}</option>)}</select></label>
            </FormEtat>
          </details>}
        </>}
      </section>

      <section className="panneau" id="convention">
        <h2>3. La convention {circuit && <span className={"pastille " + (signe(circuit) ? "ok" : "warn")}>{signe(circuit) ? "signée par tous" : "en cours de signature"}</span>}</h2>
        {p && <p style={{ marginBottom: 10 }}>Prix : <b>{euros(p.total)} HT</b>{!p.forfait && <> ({d.tarif} € x {d.heures} h x {salaries.length} salarié{salaries.length > 1 ? "s" : ""}{p.frais ? `, plus ${euros(p.frais)} de frais` : ""})</>}{n && <>, {n} jour{n > 1 ? "s" : ""}</>}.</p>}
        {!fige && <Alertes liste={pour("convention")} vide="Tout est prêt : la convention peut sortir." />}
        {manques.length > 0 && <p className="discret" style={{ marginTop: 8 }}><Link href="/alternance/cfa">Compléter la fiche de l&apos;organisme</Link></p>}
        {circuit ? <>
          <table><tbody>{[...circuit].sort((a, b) => a.ordre - b.ordre).map((s) => (
            <tr key={s.id}><td>{s.signataire_nom}<br /><span className="discret">{s.signataire_email}</span></td>
              <td><span className={"pastille " + ETATS[s.statut]?.[1]}>{ETATS[s.statut]?.[0] ?? s.statut}</span>{s.signe_le && <><br /><span className="discret">{dateHeureFr(s.signe_le)}</span></>}{s.statut === "en_attente" && new Date(s.expire_le) < new Date() && <><br /><span className="retard">lien expiré</span></>}</td>
              <td>{s.statut === "en_attente" && <CopierLien url={lienSignature(s.jeton)} nom={s.signataire_nom} />}</td></tr>
          ))}</tbody></table>
          <div className="barre" style={{ marginTop: 10 }}>
            {/* même route que l'alternance : elle ne dépend que du groupe de signatures */}
            <a className="bouton principal" href={`/alternance/${id}/signe/${circuit[0].groupe}`} target="_blank" rel="noopener">{signe(circuit) ? "Télécharger la convention signée" : "Voir la convention"}</a>
            {!depose && <form action={agir.annulerSignatureConvention.bind(null, id, circuit[0].groupe!)}><button className="bouton danger">Annuler la signature</button></form>}
          </div>
        </> : prete && <div style={{ display: "grid", gap: 10, marginTop: 10 }}>
          <p><a className="bouton principal" href={`/dossiers/pdc/${id}/convention`} target="_blank" rel="noopener">Générer la convention (PDF)</a></p>
          {!depose && <>
            <FormEtat action={agir.faireSignerConvention.bind(null, id)} bouton="Faire signer en ligne" />
            <p className="discret">Relisez d&apos;abord le PDF. Le dirigeant de la société reçoit un lien par mail et signe, puis c&apos;est au tour de l&apos;organisme. Vous pouvez aussi imprimer le PDF pour une signature et un cachet sur papier. Ne signez jamais à la place de la société.</p>
          </>}
        </div>}
      </section>

      <section className="panneau" id="depot">
        <h2>4. Le dépôt à l&apos;OPCO</h2>
        {!depose && <Alertes liste={pour("depot")} vide="La demande est complète." />}
        <div className="barre" style={{ margin: "12px 0" }}>
          {cible && <a className="bouton" href={cible.espace ?? cible.site} target="_blank" rel="noreferrer">Ouvrir {cible.nom}</a>}
        </div>
        {portail ? <details className="post">
          <summary><b>Marche à suivre sur l&apos;espace {d.opco}</b></summary>
          <ol className="liste">{portail.etapes.map((e) => <li key={e.titre}><b>{e.titre}</b><ul className="liste">{e.lignes.map((l) => <li key={l}>{l}</li>)}</ul></li>)}</ol>
          <div className="message alerte"><b>À retenir (règles 2026, à revérifier pour 2027)</b><ul className="liste">{portail.retenir.map((l) => <li key={l}>{l}</li>)}</ul></div>
        </details> : d.opco && <p className="discret">Pas encore de marche à suivre pour {d.opco} : suivez les écrans de son espace.</p>}
        <h3 className="sousTitre">À recopier sur le portail</h3>
        <Recopier titre="Employeur" lignes={valeurs([BLOCS_DEMANDE[0]], d)} />
        <Recopier titre="Organisme de formation" lignes={([["Nom", o.denomination], ["SIRET", o.siret], ["N° de déclaration d'activité", o.nda], ["Certificat Qualiopi", dossier.organismes?.qualiopi], ["Adresse", [o.numero, o.voie, o.cp, o.commune].filter(Boolean).join(" ")]] as [string, string | null | undefined][]).filter((l): l is [string, string] => !!l[1])} />
        <Recopier titre="Formation et financement" lignes={[...valeurs([BLOCS_DEMANDE[2]], d).filter(([l]) => !l.startsWith("Lieu") && !l.startsWith("Adresse du lieu")), ["Lieu", lieu(d)] as [string, string], ...(n ? [["Durée en jours", String(n)] as [string, string]] : []), ...(p ? [["Coût pédagogique total HT", p.pedagogique.toFixed(2).replace(".", ",")], ["Frais annexes", p.frais.toFixed(2).replace(".", ",")]] as [string, string][] : []), ["Subrogation", d.subrogation === "oui" ? "Oui" : "Non"]]} />
        {salaries.map((s, i) => <Recopier key={s.id} titre={`Salarié ${i + 1} : ${nomSalarie(s.donnees)}`} lignes={valeurs(BLOCS_SALARIE, s.donnees)} />)}
        {depose ? <p className="message ok" style={{ marginTop: 14 }}>Déposé le {dateFr(dossier.date_depot)}. La suite (accord, facture) se note dans le <Link href={`/dossiers/${x.dossier_id}`}>dossier</Link>.</p> : <div style={{ marginTop: 14 }}>
          <h3 className="sousTitre">C&apos;est déposé ?</h3>
          <FormEtat action={agir.noterDepotPdc.bind(null, id)} bouton="Noter le dépôt" principal={depotPret && !!signe(circuit)}>
            <label>Date du dépôt<input name="date_depot" type="date" required defaultValue={jour} max={jour} /></label>
            <label>N° donné par l&apos;OPCO, s&apos;il est connu<input name="numero" /></label>
            <label className="coche plein"><input type="checkbox" name="signee" defaultChecked={signe(circuit)} /> La convention est signée par les deux parties, ou l&apos;OPCO a accepté un devis</label>
          </FormEtat>
        </div>}
      </section>
    </>
  );
}
