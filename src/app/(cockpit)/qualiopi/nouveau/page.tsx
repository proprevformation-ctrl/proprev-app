import Link from "next/link";
import FormEtat from "@/components/FormEtat";
import { FAMILLES, MODELES } from "@/data/qualiopi";
import { aujourdhuiParis } from "@/lib/dates";
import { dateFr } from "@/lib/format";
import { lireBlocs } from "@/lib/qualiopi/contenu";
import { COLONNES_SESSION, infosSession, type SessionQ } from "@/lib/qualiopi/suivi";
import { creerDocuments, creerLibre } from "../actions";
import { garde } from "../garde";

export default async function Nouveau({ searchParams }: PageProps<"/qualiopi/nouveau">) {
  const q = await searchParams, sb = await garde(), cle = typeof q.modele === "string" ? q.modele : "", m = Object.hasOwn(MODELES, cle) ? MODELES[cle] : null, sid = typeof q.session === "string" && /^[0-9a-f-]{36}$/i.test(q.session) ? q.session : "";
  const { data: sessions } = await sb.from("sessions").select("id, intitule, date_debut").order("date_debut", { ascending: false }).limit(200);
  const choixSession = <label>Session<select name="session" defaultValue={sid}><option value="">Sans session</option>{(sessions ?? []).map((s) => <option key={s.id} value={s.id}>{s.intitule} · {dateFr(s.date_debut)}</option>)}</select></label>;
  if (!m) return (
    <>
      <div className="entete"><div><div className="surtitre"><Link href="/qualiopi">Documents Qualiopi</Link></div><h1>Quel document ?</h1></div></div>
      {FAMILLES.map((f) => <section key={f} style={{ display: "grid", gap: 10 }}><h2>{f}</h2><div className="fiches">{Object.entries(MODELES).filter(([, x]) => x.famille === f).map(([k, x]) => (
        <Link key={k} className="panneau fiche" href={`/qualiopi/nouveau?modele=${k}${sid ? `&session=${sid}` : ""}`}><b>{x.nom}</b><span className="discret">{x.quand}</span>{x.indicateurs.length > 0 && <span className="discret">Indicateur{x.indicateurs.length > 1 ? "s" : ""} {x.indicateurs.join(", ")}</span>}</Link>
      ))}</div></section>)}
      <section className="panneau" id="libre"><h2>Un autre PDF à envoyer ou à faire signer</h2>
        <FormEtat action={creerLibre} bouton="Envoyer" principal>
          <label>Titre *<input name="titre" required /></label><label>PDF, 4 Mo au plus *<input name="fichier" type="file" accept="application/pdf" required /></label>
          <label className="plein">Personnes, une par ligne : Prénom Nom ; e-mail *<textarea name="personnes" required placeholder="Awa Diallo ; awa@exemple.fr" /></label>
          <label>Que doivent-elles faire ?<select name="mode"><option value="signer">Le signer, l&apos;une après l&apos;autre</option><option value="remettre">Seulement le recevoir</option></select></label>
          <label>Indicateurs (ex. 9, 15)<input name="indicateurs" /></label><label>Session<select name="session_id" defaultValue={sid}><option value="">Sans session</option>{(sessions ?? []).map((s) => <option key={s.id} value={s.id}>{s.intitule}</option>)}</select></label>
        </FormEtat></section>
    </>
  );

  const { data: sd } = sid ? await sb.from("sessions").select(COLONNES_SESSION).eq("id", sid).maybeSingle() : { data: null };
  const s = sd as unknown as SessionQ | null, infos = s ? infosSession(s) : {}, blocs = lireBlocs(infos.blocs, infos.rncp);
  let cibles: { id: string; nom: string; detail: string }[] = [];
  if (m.pour === "apprenant") {
    const { data } = sid ? await sb.from("session_apprenants").select("apprenants(id, nom, prenom, email)").eq("session_id", sid) : await sb.from("apprenants").select("id, nom, prenom, email").order("nom").limit(1000);
    cibles = (data ?? []).map((x) => (("apprenants" in x ? x.apprenants : x) as unknown as { id: string; nom: string; prenom: string | null; email: string | null })).map((a) => ({ id: a.id, nom: `${a.nom} ${a.prenom ?? ""}`, detail: a.email ?? "sans e-mail" }));
  } else if (m.pour === "formateur") cibles = ((await sb.from("formateurs").select("id, nom, email").order("nom")).data ?? []).map((x) => ({ id: x.id, nom: x.nom, detail: x.email ?? "sans e-mail" }));
  else if (m.pour === "entreprise") cibles = ((await sb.from("entreprises").select("id, nom, siret").order("nom").limit(1000)).data ?? []).map((x) => ({ id: x.id, nom: x.nom, detail: x.siret ?? "" }));
  cibles.sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  const { data: joints } = await sb.from("documents_qualiopi").select("id, titre, indicateurs").is("modele", null).eq("statut", "archive").overlaps("indicateurs", [1, 5, 6, 9, 15]).order("titre").limit(200);
  const autreCert = m.rncp && infos.rncp?.replace(/\D/g, "") !== m.rncp, seul = m.pour === "aucun", financeur = cle === "avis_financeur", coche = m.pour === "formateur" ? s?.formateurs?.id : null;
  return (
    <>
      <div className="entete"><div><div className="surtitre"><Link href={`/qualiopi/nouveau${sid ? `?session=${sid}` : ""}`}>Choisir un autre document</Link></div><h1>{m.nom}</h1><p>{m.quand}.{m.indicateurs.length ? ` Indicateur${m.indicateurs.length > 1 ? "s" : ""} ${m.indicateurs.join(", ")}.` : ""}</p></div></div>
      <form className="panneau form"><input type="hidden" name="modele" value={cle} />{choixSession}<div style={{ alignSelf: "end" }}><button className="bouton">Choisir cette session</button></div></form>
      {autreCert && <p className="message alerte">Ce test est écrit pour le titre RNCP{m.rncp}. La session choisie n&apos;a pas ce code.</p>}
      <section className="panneau">
        <FormEtat action={creerDocuments.bind(null, cle, sid || null)} bouton={seul ? "Créer le document" : "Créer les documents"} principal>
          {!seul && <fieldset className="plein cases"><legend>Pour qui ? {m.pour !== "entreprise" && "Un document par personne."}</legend>
            {cibles.length ? <div className="personnes">{cibles.map((c) => <label key={c.id} className="coche"><input type="checkbox" name="cible" value={c.id} defaultChecked={(!!sid && m.pour === "apprenant") || c.id === coche} /> {c.nom} <span className="discret">{c.detail}</span></label>)}</div> : <p className="vide">{m.pour === "apprenant" && sid ? "Personne n'est inscrit dans cette session." : "Aucune fiche pour le moment."}</p>}</fieldset>}
          {financeur && <><label>Interlocuteur *<input name="nom" required /></label><label>Son e-mail *<input name="email" type="email" required /></label></>}
          {m.membres && <label className="plein">{cle === "conseil" ? "Membres présents, qui signent" : "Personnes qui signent aussi (facultatif)"}, une par ligne : Prénom Nom ; e-mail<textarea name="membres" placeholder="Awa Diallo ; awa@exemple.fr" /></label>}
          {m.parBloc && <label>Bloc *<select name="bloc" required defaultValue=""><option value="">À choisir</option>{blocs.map((b, i) => <option key={i} value={i + 1}>{b.titre}</option>)}</select>{!blocs.length && <small>Aucun bloc connu : <Link href={`/qualiopi/reglages?session=${sid}`}>ajoutez-les dans les réglages de la session</Link>.</small>}</label>}
          <label>Quand l&apos;envoyer ?<select name="quand" defaultValue="preparer"><option value="preparer">Le préparer, je relis avant d&apos;envoyer</option><option value="maintenant">Tout de suite</option><option value="date">À la date choisie</option></select></label>
          <label>Date d&apos;envoi<input name="envoyer_le" type="date" min={aujourdhuiParis()} /></label>
          {(joints?.length ?? 0) > 0 && <details className="plein"><summary>Joindre des documents archivés au mail (programme, livret d&apos;accueil, règlement…)</summary><div className="personnes" style={{ marginTop: 8 }}>{joints!.map((j) => <label key={j.id} className="coche"><input type="checkbox" name="joints" value={j.id} /> {j.titre} <span className="discret">ind. {j.indicateurs.join(", ")}</span></label>)}</div></details>}
        </FormEtat>
      </section>
    </>
  );
}
