import Link from "next/link";
import { notFound } from "next/navigation";
import ChampsQualiopi from "@/components/ChampsQualiopi";
import FormEtat from "@/components/FormEtat";
import { NIVEAUX, REGISTRES } from "@/data/registres";
import { dateHeureFr } from "@/lib/format";
import { champsEtape, enClair, MENTION, REPONSE_ABSENCE, section } from "@/lib/registres/lecture";
import { lireFiche, type Envoi } from "@/lib/registres/moteur";
import { defEtape, ETATS_ETAPE, etatEtape } from "@/lib/registres/regles";
import { ajouterMention, changerNiveau, envoyerMessages, faireEtape, verifierAbsence } from "../actions";
import { garde } from "../garde";

const SOURCES: Record<string, string> = { equipe: "saisie par l'équipe", emargement: "créée par l'émargement", public: "reçue en ligne", formateur: "envoyée par le formateur" };
const Paires = ({ l }: { l: [string, string][] }) => <dl className="fiche">{l.map(([a, b]) => <div key={a} style={{ display: "contents" }}><dt>{a}</dt><dd style={{ whiteSpace: "pre-line" }}>{b}</dd></div>)}</dl>;

export default async function PageFiche({ params }: PageProps<"/registres/[id]">) {
  const { id } = await params, { sb } = await garde(), f = await lireFiche(sb, id);
  if (!f) notFound();
  const [{ data: envois }, { data: pieces }] = await Promise.all([sb.from("envois_registre").select("*").eq("fiche_id", id).order("quand"), sb.from("pieces_registre").select("id, nom, created_at").eq("fiche_id", id).order("created_at")]);
  const d = REGISTRES[f.registre], ordre = d.etapes.map((e) => e.k), etapes = f.etapes_registre.filter((e) => e.etape !== "mention").sort((a, b) => ordre.indexOf(a.etape) - ordre.indexOf(b.etape) || a.rang - b.rang), mentions = f.etapes_registre.filter((e) => e.etape === "mention").sort((a, b) => a.rang - b.rang);
  const partis = (envois ?? []) as Envoi[], message = (k: string) => ((f.registre === "absence" && (k === "relance" || k === "employeur")) || (k === "accuse" && ["reclamation", "mediation"].includes(f.registre) && f.email)) && !partis.some((x) => x.cle === k && x.statut !== "erreur");
  const premier = etapes.find((e) => !e.fait_le);
  return (
    <>
      <div className="entete"><div><div className="surtitre"><Link href={`/registres?r=${f.registre}`}>{d.nom}</Link></div><h1>{f.reference}{f.nom ? ` : ${f.nom}` : ""}</h1><p>{d.un} · reçue le {dateHeureFr(f.recu_le)}, {SOURCES[f.source]}{f.sessions ? ` · ${f.sessions.intitule}` : ""}</p></div>
        <div className="barre">{f.registre === "absence" && f.niveau > 1 && <span className="pastille warn">{NIVEAUX[f.niveau]}</span>}<span className={"pastille " + (f.clos_le ? "ok" : "info")}>{f.clos_le ? `clôturée le ${dateHeureFr(f.clos_le)}` : "ouverte"}</span><a className="bouton" href={`/registres/${id}/pdf`} target="_blank">Fiche en PDF</a></div></div>
      {f.a_verifier && !f.clos_le && <section className="panneau"><h2>À vérifier d&apos;abord</h2><p style={{ marginBottom: 12 }}>Cette personne a signé, mais le formateur n&apos;a pas confirmé sa présence. Aucun message n&apos;est parti.</p>
        <div className="barre"><form action={verifierAbsence.bind(null, id, true)}><button className="bouton principal">C&apos;est bien une absence</button></form><form action={verifierAbsence.bind(null, id, false)}><button className="bouton">La personne était présente</button></form></div></section>}
      {f.accord && <p className={"message " + (f.accord === "accord" ? "ok" : "erreur")}>{f.accord === "accord" ? "La personne a répondu que la solution lui convient" : "La personne n'est pas d'accord avec la solution"}, le {dateHeureFr(f.accord_le)}.</p>}
      <section className="panneau"><h2>{f.registre === "signalement" ? "Ce qui est signalé" : "La déclaration"}</h2><Paires l={[...enClair(d.champs, f.donnees), ...(f.email ? [["E-mail", f.email] as [string, string]] : []), ...(f.donnees.contact ? [["Contact laissé", f.donnees.contact] as [string, string]] : [])]} />
        {!!pieces?.length && <ul>{pieces.map((p) => <li key={p.id}><a href={`/registres/${id}/piece/${p.id}`} target="_blank">{p.nom}</a> <span className="discret">reçu le {dateHeureFr(p.created_at)}</span></li>)}</ul>}</section>
      <section className="panneau"><h2>Étapes</h2>{etapes.map((e) => {
        const def = defEtape(f.registre, e.etape)!, etat = etatEtape(e), champs = champsEtape(f.registre, e.etape);
        return (
          <div key={e.id} className="question" style={{ borderTop: "1px solid var(--line)", paddingTop: 14, marginTop: 14 }}>
            <div className="barre" style={{ justifyContent: "space-between" }}><h3>{def.l}{e.rang > 1 ? ` (${e.rang})` : ""}</h3><span className={"pastille " + ETATS_ETAPE[etat][1]}>{ETATS_ETAPE[etat][0]}</span></div>
            <p className="discret">{e.fait_le ? `Enregistré le ${dateHeureFr(e.fait_le)} par ${e.fait_par}` : ""}{e.echeance ? `${e.fait_le ? ", " : ""}date limite : ${dateHeureFr(e.echeance)}` : ""}</p>
            {e.fait_le ? <Paires l={enClair(champs, e.reponses)} /> : !f.clos_le && !f.a_verifier && <details open={e === premier}><summary>Remplir cette étape</summary>
              <div style={{ display: "grid", gap: 14, marginTop: 10 }}>
                {def.aide && <p>{def.aide}</p>}
                {message(e.etape) && <FormEtat action={envoyerMessages.bind(null, id, e.etape as "relance")} bouton="Envoyer le message préparé" className=""><p className="discret" style={{ marginBottom: 8 }}>Le Cockpit écrit le mail et garde la preuve d&apos;envoi{e.etape === "employeur" ? ". L'employeur reçoit la date de l'absence, jamais le motif" : ""}.</p></FormEtat>}
                <FormEtat action={faireEtape.bind(null, id, e.id)} bouton={def.cloture ? "Clôturer la fiche" : def.envoie && f.email ? "Envoyer la réponse et enregistrer" : "Enregistrer cette étape"} principal garder className="docForm"><ChampsQualiopi sections={section(champs)} role="proprev" r={{}} /></FormEtat>
                {!def.cloture && !def.envoie && <details><summary>Cette étape est sans objet</summary><FormEtat action={faireEtape.bind(null, id, e.id)} bouton="Enregistrer comme sans objet" garder><input type="hidden" name="mode" value="sans_objet" /><label className="plein">Pourquoi *<input name="sans_objet" required maxLength={400} /></label></FormEtat></details>}
              </div></details>}
          </div>
        );
      })}</section>
      {f.registre === "absence" && !f.clos_le && !f.a_verifier && f.niveau < 4 && <section className="panneau"><h2>La situation s&apos;aggrave</h2><FormEtat action={changerNiveau.bind(null, id)} bouton="Ajouter ces étapes"><label className="plein">Niveau de réponse<select name="niveau">{Object.entries(NIVEAUX).filter(([k]) => Number(k) > f.niveau).map(([k, l]) => <option key={k} value={k}>{k}. {l}</option>)}</select></label></FormEtat></section>}
      <section className="panneau"><h2>Mentions</h2>
        {mentions.map((e) => <div key={e.id} className="question"><p className="discret">{e.fait_par}, le {dateHeureFr(e.fait_le)}</p><Paires l={enClair([...REPONSE_ABSENCE.slice(0, 1), { ...MENTION[0], l: "Texte" }], e.reponses)} /></div>)}
        <FormEtat action={ajouterMention.bind(null, id)} bouton="Ajouter la mention" garder version={String(mentions.length)} className="docForm"><label className="champDoc"><span>Un complément ou une correction</span><textarea name="texte" rows={2} required maxLength={5000} /></label></FormEtat></section>
      {partis.length > 0 && <section className="panneau"><h2>Messages envoyés</h2>{partis.map((x) => <details key={x.id} className="question"><summary>{x.sujet} <span className={"pastille " + (x.statut === "envoye" ? "ok" : "crit")}>{x.statut === "envoye" ? "envoyé" : "non parti"}</span><br /><span className="discret">à {x.destinataire}, le {dateHeureFr(x.quand)}</span></summary>{x.erreur && <p className="retard">{x.erreur}</p>}<p style={{ whiteSpace: "pre-line", marginTop: 8 }}>{x.texte}</p></details>)}</section>}
    </>
  );
}
