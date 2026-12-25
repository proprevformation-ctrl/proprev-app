import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import BarreEtapes, { type EtapeSuivie } from "@/components/BarreEtapes";
import AjoutSalaries from "@/components/AjoutSalaries";
import ChampsPdc from "@/components/ChampsPdc";
import Copier from "@/components/Copier";
import CopierLien from "@/components/CopierLien";
import FormEtat from "@/components/FormEtat";
import ResteAFaire, { type Reste } from "@/components/ResteAFaire";
import type { Bloc, Donnees } from "@/data/alternance";
import { opco } from "@/data/opco";
import { BLOCS_DEMANDE, BLOCS_SALARIE, PORTAILS, RESULTATS } from "@/data/pdc";
import { nettoyerNir } from "@/lib/alternance/controles";
import { circuits, signe } from "@/lib/alternance/dossier";
import { moi, peutEcrire } from "@/lib/auth";
import { aujourdhuiParis } from "@/lib/dates";
import { dateFr, dateHeureFr, euros } from "@/lib/format";
import { COLONNES_PDC, lireOrganisme, parOrdre, stagiairesFormes, type Demande } from "@/lib/pdc/demande";
import { heuresEmargees, lireSession } from "@/lib/pdc/emargement";
import { controlerDemande, demiJournees, heureFr, jours, lieu, nomSalarie, prix, type Controle } from "@/lib/pdc/regles";
import { deposerProgramme } from "../../../formations/actions";
import { lienSignature } from "@/lib/signature";
import { supabaseServeur } from "@/lib/supabase/server";
import * as agir from "../actions";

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
function Alertes({ liste }: { liste: Controle[] }) {
  return liste.map((v, i) => <div key={i} className="message alerte"><b>Attention : {v.titre}.</b> {v.detail}</div>);
}

type Signature = { id: string; ordre: number; statut: string; signataire_nom: string; signataire_email: string; jeton: string; signe_le: string | null; expire_le: string };
function Signataires({ liste }: { liste: Signature[] }) {
  return (
    <table><tbody>{[...liste].sort((a, b) => a.ordre - b.ordre).map((s) => (
      <tr key={s.id}><td>{s.signataire_nom}<br /><span className="discret">{s.signataire_email}</span></td>
        <td><span className={"pastille " + ETATS[s.statut]?.[1]}>{ETATS[s.statut]?.[0] ?? s.statut}</span>{s.signe_le && <><br /><span className="discret">{dateHeureFr(s.signe_le)}</span></>}{s.statut === "en_attente" && new Date(s.expire_le) < new Date() && <><br /><span className="retard">lien expiré</span></>}</td>
        <td>{s.statut === "en_attente" && <CopierLien url={lienSignature(s.jeton)} nom={s.signataire_nom} />}</td></tr>
    ))}</tbody></table>
  );
}

export default async function FicheDemande({ params }: PageProps<"/dossiers/pdc/[id]">) {
  const { id } = await params;
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) redirect("/");
  const sb = await supabaseServeur();
  const { data } = await sb.from("demandes_pdc").select(COLONNES_PDC).eq("id", id).maybeSingle();
  if (!data) notFound();
  const x = data as unknown as Demande, d = x.donnees, dossier = x.dossiers;
  const salaries = parOrdre(x.salaries_pdc);
  const [{ data: signatures }, { data: connus }, session, { data: formateurs }] = await Promise.all([
    sb.from("signatures").select("id, titre, statut, groupe, ordre, signataire_nom, signataire_email, jeton, signe_le, expire_le").eq("dossier_id", x.dossier_id).order("created_at", { ascending: false }).order("ordre"),
    dossier.entreprise_id ? sb.from("apprenants").select("id, nom, prenom").eq("entreprise_id", dossier.entreprise_id).order("nom").limit(500) : Promise.resolve({ data: [] }),
    lireSession(sb, dossier.session_id),
    sb.from("formateurs").select("id, nom").order("nom").limit(500),
  ]);
  const circuit = circuits(signatures ?? [], "convention"), depose = dossier.statut !== "a_preparer", fige = depose || !!circuit;
  const formation = dossier.formations, liste = signatures ?? [], finSignee = { certificats: circuits(liste, "certificats"), attestations: circuits(liste, "attestations") };
  const { organisme: o, manques } = lireOrganisme(dossier.organismes), jour = aujourdhuiParis();
  const controles = controlerDemande(d, salaries, manques, jour, !!formation?.programme), pour = (p: Controle["pour"]) => controles.filter((v) => v.pour === p);
  const prete = !pour("convention").some((v) => v.niveau === "bloquant"), depotPret = prete && !pour("depot").some((v) => v.niveau === "bloquant");
  const p = prix(d, salaries.length), n = jours(d), cible = opco(d.opco), portail = PORTAILS[d.opco];
  const autres = (connus ?? []).filter((a) => !salaries.some((s) => s.apprenant_id === a.id));
  const deSalarie = new Set(["Aucun salarié", ...salaries.map((s) => nomSalarie(s.donnees))]);
  const seances = demiJournees(d), formes = stagiairesFormes(salaries), finNotee = salaries.length > 0 && salaries.every((s) => s.fin), finFigee = !!(finSignee.certificats || finSignee.attestations);
  const termine = !!d.fin && jour >= d.fin, aInscrire = session ? salaries.filter((s) => !session.session_apprenants.some((i) => i.apprenant_id === s.apprenant_id)) : [];
  const cle = (l: { date: string; debut: string; fin: string }[]) => l.map((s) => `${s.date} ${s.debut.slice(0, 5)} ${s.fin.slice(0, 5)}`).join();
  const incomplet = (s: (typeof salaries)[number]) => controles.some((v) => v.titre === nomSalarie(s.donnees) && v.niveau === "bloquant");
  const dernier = salaries.at(-1);
  const resteDemande = controles.filter((v) => v.niveau === "bloquant" && !deSalarie.has(v.titre)), resteSalaries = salaries.filter(incomplet).length;
  const attendues = (session?.seances.length ?? 0) * (salaries.length + 1), signees = (session?.seances ?? []).reduce((t, s) => t + salaries.filter((y) => s.emargements.some((e) => e.apprenant_id === y.apprenant_id)).length + (s.emargements.some((e) => e.formateur_id) ? 1 : 0), 0);
  const e = (id: string, titre: string, etat: EtapeSuivie["etat"], detail: string): EtapeSuivie => ({ id, titre, etat, detail });
  /** Ce qui bloque, regroupé par fiche. */
  const regrouper = (l: Controle[]) => {
    const r: Reste[] = [];
    for (const v of l) {
      const s = salaries.find((y) => nomSalarie(y.donnees) === v.titre), deja = r.find((y) => y.titre === v.titre);
      const cible = s ? `salarie-${s.id}` : v.titre === "Aucun salarié" ? "salaries" : /^Programme/.test(v.titre) && formation ? "programme" : "demande";
      if (deja) deja.details.push(v.detail); else r.push({ id: cible, titre: v.titre, details: [v.detail] });
    }
    return r;
  };
  const bloque = (p: Controle["pour"]) => regrouper(pour(p).filter((v) => v.niveau === "bloquant")), resteConvention = bloque("convention"), resteDepot = bloque("depot"), reste = [...resteConvention, ...resteDepot];
  const aSavoir = (p: Controle["pour"]) => pour(p).filter((v) => v.niveau === "attention" && !reste.some((r) => r.titre === v.titre));
  const etapes = [
    depose || !resteDemande.length ? e("demande", "Demande", "fait", "complète") : e("demande", "Demande", "reste", "à compléter"),
    !salaries.length ? e("salaries", "Salariés", "reste", "à ajouter") : depose || !resteSalaries ? e("salaries", "Salariés", "fait", `${salaries.length} complet${salaries.length > 1 ? "s" : ""}`) : e("salaries", "Salariés", "reste", `${resteSalaries} à compléter`),
    signe(circuit) ? e("convention", "Convention", "fait", "signée") : depose && !circuit ? e("convention", "Convention", "fait", "hors Cockpit") : circuit ? e("convention", "Convention", "reste", "signature en cours") : !reste.length ? e("convention", "Convention", "reste", "à faire signer") : e("convention", "Convention", "attente", "après 1 et 2"),
    depose ? e("depot", "Dépôt", "fait", `le ${dateFr(dossier.date_depot)}`) : depotPret && signe(circuit) ? e("depot", "Dépôt", "reste", "à déposer") : e("depot", "Dépôt", "attente", "après la convention"),
    attendues > 0 && signees === attendues ? e("emargement", "Émargement", "fait", "signé par tous") : finNotee ? e("emargement", "Émargement", "fait", "heures notées") : !depose ? e("emargement", "Émargement", "attente", "après le dépôt") : session ? e("emargement", "Émargement", d.debut && jour >= d.debut ? "reste" : "attente", `${signees} signature${signees > 1 ? "s" : ""} sur ${attendues}`) : e("emargement", "Émargement", "reste", "à préparer"),
    signe(finSignee.certificats) && signe(finSignee.attestations) ? e("fin", "Fin de formation", "fait", "documents signés") : !termine ? e("fin", "Fin de formation", "attente", d.fin ? `le ${dateFr(d.fin)}` : "après la formation") : e("fin", "Fin de formation", "reste", !finNotee ? "résultats à noter" : finFigee ? "signature en cours" : "à faire signer"),
  ];
  return (
    <>
      <div className="entete">
        <div>
          <div className="surtitre"><Link href="/dossiers?type=pdc">PDC</Link> · {d.opco ?? "OPCO à préciser"}{dossier.numero_financeur && ` · dossier n° ${dossier.numero_financeur}`}</div>
          <h1>{d.denomination ?? "Société à préciser"}</h1>
          <p>{d.intitule ?? "Formation à préciser"}{d.debut && ` · du ${dateFr(d.debut)} au ${dateFr(d.fin)}`}{p && ` · ${euros(p.total)} HT`}</p>
        </div>
        <div className="barre">
          {!circuit && (prete ? <a className="bouton principal" href={`/dossiers/pdc/${id}/document/convention?telecharger=1`} target="_blank" rel="noopener">Télécharger la convention</a> : <a className="bouton" href="#convention">Convention : voir ce qui manque</a>)}
          <Link className="bouton" href={`/dossiers/${x.dossier_id}`}>Dossier, tâches et facture</Link>
        </div>
      </div>
      <BarreEtapes nom="Étapes de la demande" etapes={etapes} />
      {fige && <p className="message alerte">{depose ? `Demande déposée le ${dateFr(dossier.date_depot)}.` : "La convention est signée ou en cours de signature."} Les informations sont figées.</p>}

      <section className="panneau" id="demande">
        <h2>1. La demande</h2>
        {fige ? <Recopier titre="Société, formation et financement" lignes={valeurs(BLOCS_DEMANDE, d)} />
          : <FormEtat action={agir.enregistrerDemande.bind(null, id)} bouton="Enregistrer la demande" principal garder version={x.updated_at}><ChampsPdc partie="demande" d={d} dejaEnregistre={x.updated_at !== x.created_at} /></FormEtat>}
        {formation && <div style={{ marginTop: 16 }} id="programme">
          <h3 className="sousTitre">Programme : {formation.intitule}</h3>
          {formation.programme ? <p className="message ok">{formation.programme_nom}. Il est joint à la convention. <a href={`/formations/${formation.id}/programme`} target="_blank" rel="noopener">Voir le PDF</a> · <Link href={`/formations/${formation.id}`}>Fiche de la formation</Link></p>
            : !fige && <FormEtat action={deposerProgramme.bind(null, formation.id)} bouton="Ranger le programme" version=""><label className="plein">Programme en PDF, à ajouter une seule fois par formation<input type="file" name="fichier" accept="application/pdf" required /></label></FormEtat>}
        </div>}
      </section>

      <section className="panneau" id="salaries">
        <h2>2. Les salariés ({salaries.length})</h2>
        {salaries.map((s) => (
          <details key={s.id} className="post" id={`salarie-${s.id}`}>
            <summary><b>{nomSalarie(s.donnees)}</b> <span className={"pastille " + (incomplet(s) ? "warn" : "ok")}>{incomplet(s) ? "à compléter" : "complet"}</span></summary>
            {fige ? <table><tbody>{valeurs(BLOCS_SALARIE, s.donnees).map(([l, v]) => <tr key={l}><td className="discret">{l}</td><td>{v}</td></tr>)}</tbody></table> : <>
              <FormEtat action={agir.enregistrerSalarie.bind(null, id, s.id)} bouton="Enregistrer ce salarié" garder version={`${s.updated_at} ${d.opco}`}><ChampsPdc partie="salarie" d={s.donnees} opco={d.opco} dejaEnregistre /></FormEtat>
              <form action={agir.retirerSalarie.bind(null, id, s.id)}><button className="bouton petit danger">Retirer de la demande</button></form>
            </>}
          </details>
        ))}
        {!fige && <>
          {autres.length > 0 && <details className="post">
            <summary><b>Reprendre un salarié déjà connu de cette société</b></summary>
            <FormEtat action={agir.reprendreSalarie.bind(null, id)} bouton="Ajouter" version={String(salaries.length)}>
              <label className="plein">Salarié<select name="apprenant_id" defaultValue="" required><option value="">À choisir</option>{autres.map((a) => <option key={a.id} value={a.id}>{a.nom} {a.prenom}</option>)}</select></label>
            </FormEtat>
          </details>}
          <AjoutSalaries action={agir.enregistrerSalarie.bind(null, id, null)} nb={salaries.length} opco={d.opco} dernier={dernier && { nom: nomSalarie(dernier.donnees), manque: controles.filter((v) => v.niveau === "bloquant" && v.titre === nomSalarie(dernier.donnees)).map((v) => v.detail) }} />
        </>}
      </section>

      <section className="panneau" id="convention">
        <h2>3. La convention {circuit && <span className={"pastille " + (signe(circuit) ? "ok" : "warn")}>{signe(circuit) ? "signée par tous" : "en cours de signature"}</span>}</h2>
        {p && <p style={{ marginBottom: 10 }}>Prix : <b>{euros(p.total)} HT</b>{!p.forfait && <> ({d.tarif} € x {d.heures} h x {salaries.length} salarié{salaries.length > 1 ? "s" : ""}{p.frais ? `, plus ${euros(p.frais)} de frais` : ""})</>}{n && <>, {n} jour{n > 1 ? "s" : ""}</>}.</p>}
        {!fige && <div id="verification" style={{ display: "grid", gap: 8 }}>
          {resteConvention.length > 0 && <ResteAFaire titre="Pour télécharger la convention, il manque :" liste={resteConvention} />}
          {resteDepot.length > 0 && <ResteAFaire titre={`Pour valider et déposer la demande, il manque${resteConvention.length ? " aussi" : ""} :`} liste={resteDepot} />}
          {!reste.length && <p className="message ok">Tout est vérifié : la demande est complète, vous pouvez faire signer la convention.</p>}
          {aSavoir("convention").length > 0 && <Alertes liste={aSavoir("convention")} />}
        </div>}
        {manques.length > 0 && <p className="discret" style={{ marginTop: 8 }}><Link href="/alternance/cfa">Compléter la fiche de l&apos;organisme</Link></p>}
        {circuit ? <>
          <Signataires liste={circuit} />
          <div className="barre" style={{ marginTop: 10 }}>
            {/* même route que l'alternance : elle ne dépend que du groupe de signatures */}
            <a className="bouton principal" href={`/alternance/${id}/signe/${circuit[0].groupe}`} target="_blank" rel="noopener">{signe(circuit) ? "Télécharger la convention signée" : "Voir la convention"}</a>
            {!depose && <form action={agir.annulerSignature.bind(null, id, "convention")}><button className="bouton danger">Annuler la signature</button></form>}
          </div>
        </> : <div style={{ display: "grid", gap: 10, marginTop: 10 }}>
          <div className="barre">{prete ? <>
            <a className="bouton principal" href={`/dossiers/pdc/${id}/document/convention?telecharger=1`} target="_blank" rel="noopener">Télécharger la convention (PDF)</a>
            <a className="bouton" href={`/dossiers/pdc/${id}/document/convention`} target="_blank" rel="noopener">La voir à l&apos;écran</a>
          </> : <><button className="bouton principal" disabled>Télécharger la convention (PDF)</button><span className="discret">S&apos;ouvre dès que la première liste ci-dessus est corrigée.</span></>}</div>
          {prete && !depose && <>
            {!reste.length && <FormEtat action={agir.faireSignerConvention.bind(null, id)} bouton="Faire signer en ligne" />}
            <p className="discret">{reste.length > 0 && "Ce PDF sert à relire. La signature en ligne s'ouvrira quand tout sera corrigé. "}Relisez d&apos;abord le PDF. Le dirigeant de la société reçoit un lien par mail et signe, puis c&apos;est au tour de l&apos;organisme. Vous pouvez aussi imprimer le PDF pour une signature et un cachet sur papier. Ne signez jamais à la place de la société.</p>
          </>}
        </div>}
      </section>

      <section className="panneau" id="depot">
        <h2>4. Le dépôt à l&apos;OPCO</h2>
        {!depose && <div style={{ display: "grid", gap: 8 }}>
          {reste.length > 0 && <p className="message erreur"><b>À ne pas déposer pour le moment.</b> <a href="#convention">Voir ce qui manque</a></p>}
          {aSavoir("depot").length > 0 && <Alertes liste={aSavoir("depot")} />}
        </div>}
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
          <FormEtat garder action={agir.noterDepotPdc.bind(null, id)} bouton="Noter le dépôt" principal={depotPret && !!signe(circuit)}>
            <label>Date du dépôt<input name="date_depot" type="date" required defaultValue={jour} max={jour} /></label>
            <label>N° donné par l&apos;OPCO, s&apos;il est connu<input name="numero" /></label>
            <label className="coche plein"><input type="checkbox" name="signee" defaultChecked={signe(circuit)} /> La convention est signée par les deux parties, ou l&apos;OPCO a accepté un devis</label>
          </FormEtat>
        </div>}
      </section>

      <section className="panneau" id="emargement">
        <h2>5. Pendant la formation : l&apos;émargement</h2>
        {!prete || !seances ? <p className="discret">Les feuilles seront prêtes dès que la demande et les salariés seront complets.</p> : <>
          {!["accorde", "realise", "facture", "paye"].includes(dossier.statut) && <p className="message alerte">L&apos;accord de l&apos;OPCO n&apos;est pas encore noté dans le dossier. Attendez-le avant de commencer la formation.</p>}
          {session && cle(session.seances) !== cle(seances) && <p className="message alerte" style={{ marginTop: 8 }}>Les demi-journées de la session ne sont pas celles de la demande. Corrigez-les dans la session, ou prévenez l&apos;OPCO si les dates ont changé.</p>}
          <table style={{ margin: "10px 0" }}><thead><tr><th>Date</th><th>Demi-journée</th>{session && <th>Signatures</th>}</tr></thead><tbody>{(session?.seances ?? seances).map((s, i) => (
            <tr key={i}><td>{dateFr(s.date)}</td><td>{heureFr(s.debut)} à {heureFr(s.fin)}</td>{session && <td>{session.seances[i].emargements.filter((e) => salaries.some((y) => y.apprenant_id === e.apprenant_id)).length} sur {salaries.length}{session.seances[i].emargements.some((e) => e.formateur_id) ? ", formateur signé" : ""}</td>}</tr>
          ))}</tbody></table>
          <div className="barre">
            <a className={"bouton" + (session ? " principal" : "")} href={`/dossiers/pdc/${id}/document/emargement`} target="_blank" rel="noopener">Feuille d&apos;émargement (PDF)</a>
            {session && <Link className="bouton" href={`/sessions/${session.id}`}>Faire signer : QR code, mail ou papier</Link>}
          </div>
          {(!session || aInscrire.length > 0) && <div style={{ marginTop: 14 }}>
            <FormEtat action={agir.preparerEmargement.bind(null, id)} bouton={session ? `Inscrire ${aInscrire.length} salarié${aInscrire.length > 1 ? "s" : ""} à la session` : "Préparer l'émargement"} principal={depose} version={session?.id ?? ""}>
              {!session && <>
                <label>Formateur<select name="formateur_id" defaultValue=""><option value="">Nouveau formateur</option>{(formateurs ?? []).map((f) => <option key={f.id} value={f.id}>{f.nom}</option>)}</select></label>
                <label>Nouveau formateur : prénom et nom<input name="formateur_nom" maxLength={200} /></label>
                <label>Son e-mail<input name="formateur_email" type="email" maxLength={200} /></label>
                <label className="coche plein"><input type="checkbox" name="demande_mail" /> Envoyer à chacun un lien pour signer, par mail, à chaque demi-journée</label>
              </>}
            </FormEtat>
          </div>}
          <p className="discret" style={{ marginTop: 8 }}>La feuille sort vide pour une signature sur papier. Si on signe dans le Cockpit, elle ressort avec les signatures. Chacun signe lui-même, à chaque demi-journée.</p>
        </>}
      </section>

      <section className="panneau" id="fin">
        <h2>6. Fin de formation : certificats et attestations</h2>
        {!termine || !prete ? <p className="discret">À remplir{d.fin ? ` à partir du ${dateFr(d.fin)}` : ""}, quand la formation est terminée : un certificat de réalisation et une attestation par salarié.</p> : <>
          {finFigee ? <p className="message alerte">Les documents sont signés ou en cours de signature : les heures et les résultats sont figés.</p>
            : <FormEtat action={agir.enregistrerFin.bind(null, id)} bouton="Enregistrer" principal={!finNotee} version={JSON.stringify(salaries.map((s) => s.fin))}>
              {salaries.map((s) => { const e = heuresEmargees(session, s.apprenant_id); return (
                <fieldset key={s.id} className="form bloc plein"><legend>{nomSalarie(s.donnees)}</legend>
                  <label>Heures suivies{e != null && ` (${String(e).replace(".", ",")} h émargées)`}<input name={`heures_${s.id}`} inputMode="decimal" required defaultValue={String(s.fin?.heures ?? e ?? "").replace(".", ",")} /></label>
                  <label>Résultat de l&apos;évaluation<select name={`resultat_${s.id}`} defaultValue={s.fin?.resultat ?? ""}><option value="">À choisir</option>{Object.entries(RESULTATS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
                </fieldset>
              ); })}
              {salaries.some((s) => heuresEmargees(session, s.apprenant_id) == null) && <label className="coche plein"><input type="checkbox" name="papier" defaultChecked={finNotee} /> J&apos;ai les feuilles d&apos;émargement signées par les salariés et le formateur</label>}
            </FormEtat>}
          {formes.length > 0 && <div className="barre" style={{ marginTop: 14 }}>
            <a className="bouton principal" href={`/dossiers/pdc/${id}/document/certificats`} target="_blank" rel="noopener">Certificats de réalisation (PDF)</a>
            <a className="bouton principal" href={`/dossiers/pdc/${id}/document/attestations`} target="_blank" rel="noopener">Attestations de formation (PDF)</a>
          </div>}
          {([["certificats", "Certificats de réalisation"], ["attestations", "Attestations de formation"]] as const).map(([k, l]) => { const c = finSignee[k]; return c && <div key={k} style={{ marginTop: 14 }}>
            <h3 className="sousTitre">{l} <span className={"pastille " + (signe(c) ? "ok" : "warn")}>{signe(c) ? "signés" : "à signer"}</span></h3>
            <Signataires liste={c} />
            <div className="barre" style={{ marginTop: 8 }}><a className="bouton" href={`/alternance/${id}/signe/${c[0].groupe}`} target="_blank" rel="noopener">{signe(c) ? "Télécharger la version signée" : "Voir le document"}</a><form action={agir.annulerSignature.bind(null, id, k)}><button className="bouton danger">Annuler la signature</button></form></div>
          </div>; })}
          {formes.length > 0 && !(finSignee.certificats && finSignee.attestations) && <div style={{ marginTop: 14 }}>
            <FormEtat action={agir.faireSignerFin.bind(null, id)} bouton="Faire signer en ligne" />
            <p className="discret">{o.representant_nom} signe une fois chaque document, et sa signature est posée sur la page de chaque salarié. Vous pouvez aussi imprimer les PDF pour une signature et un cachet.</p>
          </div>}
        </>}
      </section>
    </>
  );
}
