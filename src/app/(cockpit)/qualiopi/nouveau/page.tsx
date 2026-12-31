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
  if (!m) {
  const [{ data: inscrits }, { data: formateurs }, { data: equipe }, { data: deposes }] = await Promise.all([
    sid ? sb.from("session_apprenants").select("apprenants(nom, prenom, email, entreprise_id)").eq("session_id", sid) : Promise.resolve({ data: [] }), sb.from("formateurs").select("nom, email").order("nom"), sb.from("profils").select("nom, email").eq("actif", true).order("nom"),
    sb.from("documents_qualiopi").select("id, titre, indicateurs, fichier").is("modele", null).eq("statut", "archive").ilike("fichier", "%.pdf").order("titre").limit(500),
  ]);
  type P = { nom: string; email: string | null; detail?: string };
  const eleves = (inscrits ?? []).map((x) => x.apprenants as unknown as { nom: string; prenom: string | null; email: string | null; entreprise_id: string | null }), societes = [...new Set(eleves.flatMap((a) => (a.entreprise_id ? [a.entreprise_id] : [])))];
  const { data: contacts } = societes.length ? await sb.from("contacts").select("nom, email, entreprises(nom)").in("entreprise_id", societes).not("email", "is", null).order("nom") : { data: [] };
  const groupes = ([["Élèves de la session", eleves.map((a) => ({ nom: [a.prenom, a.nom].filter(Boolean).join(" "), email: a.email })).sort((a, b) => a.nom.localeCompare(b.nom, "fr"))],
    ["Entreprises de ces élèves", (contacts ?? []).map((c) => ({ nom: c.nom, email: c.email, detail: `${(c.entreprises as unknown as { nom: string } | null)?.nom ?? ""} · ${c.email}` }))], ["Équipe", equipe ?? []], ["Formateurs", formateurs ?? []]] as [string, P[]][]).filter(([, l]) => l.length);
  const depots = deposes ?? [];
  return (
    <>
      <div className="entete"><div><div className="surtitre"><Link href="/qualiopi">Documents Qualiopi</Link></div><h1>Quel document ?</h1></div></div>
      {FAMILLES.map((f) => <section key={f} style={{ display: "grid", gap: 10 }}><h2>{f}</h2><div className="fiches">{Object.entries(MODELES).filter(([, x]) => x.famille === f).map(([k, x]) => (
        <Link key={k} className="panneau fiche" href={`/qualiopi/nouveau?modele=${k}${sid ? `&session=${sid}` : ""}`}><b>{x.nom}</b><span className="discret">{x.quand}</span>{x.indicateurs.length > 0 && <span className="discret">Indicateur{x.indicateurs.length > 1 ? "s" : ""} {x.indicateurs.join(", ")}</span>}</Link>
      ))}</div></section>)}
      <section className="panneau" id="libre"><h2>Faire signer ou envoyer un PDF</h2>
        <p style={{ marginBottom: 12 }}>Pour tout ce qui n&apos;a pas de modèle : règlement, procédure, note, convention avec un partenaire. Une page de signatures est ajoutée à la fin. Évitez un PDF déjà signé avec DocuSign ou un autre outil : l&apos;ajout d&apos;une page casse sa première signature.</p>
        {!!sessions?.length && <form className="barre" action="/qualiopi/nouveau#libre" style={{ marginBottom: 14 }}><select name="session" defaultValue={sid} aria-label="Session" style={{ width: "auto", flex: "0 1 420px" }}><option value="">Sans session</option>{sessions.map((s) => <option key={s.id} value={s.id}>{s.intitule} · {dateFr(s.date_debut)}</option>)}</select><button className="bouton">Voir les personnes de cette session</button></form>}
        <FormEtat action={creerLibre} bouton="Envoyer" principal garder>
          <input type="hidden" name="session_id" value={sid} />
          <label>PDF, 4 Mo au plus<input name="fichier" type="file" accept="application/pdf" /></label><label>Son titre<input name="titre" /></label>
          {depots.length > 0 && <details className="plein"><summary>Ou choisir dans les archives (un ou plusieurs)</summary><div className="personnes" style={{ marginTop: 8 }}>{depots.map((j) => <label key={j.id} className="coche"><input type="checkbox" name="archive" value={j.id} /> {j.titre} <span className="discret">{j.indicateurs.length ? `ind. ${j.indicateurs.join(", ")}` : ""}</span></label>)}</div></details>}
          {groupes.map(([nom, l]) => <fieldset key={nom} className="plein cases"><legend>{nom}</legend><div className="personnes">{l.map((p) => <label key={p.nom + p.email} className="coche"><input type="checkbox" name="personne" value={`${p.nom} ; ${p.email}`} disabled={!p.email} /> {p.nom} <span className="discret">{p.detail ?? p.email ?? "sans e-mail"}</span></label>)}</div></fieldset>)}
          <label className="plein">Autres personnes, une par ligne : Prénom Nom ; e-mail<textarea name="personnes" placeholder="Awa Diallo ; awa@exemple.fr" /></label>
          <label>Que doivent-elles faire ?<select name="mode"><option value="chacun">Signer, chacune son exemplaire</option><option value="signer">Signer toutes le même exemplaire, l&apos;une après l&apos;autre</option><option value="remettre">Seulement le recevoir</option></select></label>
          <label>Indicateurs (ex. 9, 15)<input name="indicateurs" /></label>
        </FormEtat></section>
    </>
  );
  }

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
          {m.membres && <label className="plein">{m.quiSigne ? `${m.quiSigne} *` : "Personnes qui signent aussi (facultatif)"}, une par ligne : Prénom Nom ; e-mail<textarea name="membres" required={!!m.quiSigne} placeholder="Awa Diallo ; awa@exemple.fr" /></label>}
          {m.parBloc && <label>Bloc *<select name="bloc" required defaultValue=""><option value="">À choisir</option>{blocs.map((b, i) => <option key={i} value={i + 1}>{b.titre}</option>)}</select>{!blocs.length && <small>Aucun bloc connu : <Link href={`/qualiopi/reglages?session=${sid}`}>ajoutez-les dans les réglages de la session</Link>.</small>}</label>}
          <label>Quand l&apos;envoyer ?<select name="quand" defaultValue="preparer"><option value="preparer">Le préparer, je relis avant d&apos;envoyer</option><option value="maintenant">Tout de suite</option><option value="date">À la date choisie</option></select></label>
          <label>Date d&apos;envoi<input name="envoyer_le" type="date" min={aujourdhuiParis()} /></label>
          {(joints?.length ?? 0) > 0 && <details className="plein"><summary>Joindre des documents archivés au mail (programme, livret d&apos;accueil, règlement…)</summary><div className="personnes" style={{ marginTop: 8 }}>{joints!.map((j) => <label key={j.id} className="coche"><input type="checkbox" name="joints" value={j.id} /> {j.titre} <span className="discret">ind. {j.indicateurs.join(", ")}</span></label>)}</div></details>}
        </FormEtat>
      </section>
    </>
  );
}
