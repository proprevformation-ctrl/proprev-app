import Link from "next/link";
import { AGENTS, AGENTS_QUOTIDIENS, agent, MINUTES_GAGNEES, PLAFOND_MENSUEL_USD } from "@/data/agents";
import { depenseDuMois, iaBranchee } from "@/lib/agents/claude";
import { moi } from "@/lib/auth";
import { dateHeureFr } from "@/lib/format";
import { supabaseServeur } from "@/lib/supabase/server";
import { couperClaude, creerToutesLesTaches, reglerAgent } from "./actions";
import { BoutonPassage, CarteProposition, CleClaude, FormRedaction, type Proposition } from "./Formulaires";

export const maxDuration = 300;

const PAR_PAGE = 50;

export default async function EquipeIA({ searchParams }: PageProps<"/equipe-ia">) {
  const m = await moi();
  if (m.role === "formateur") return <p className="message alerte">Cette page est réservée à l&apos;équipe administrative et commerciale.</p>;
  const { agent: filtre } = await searchParams;
  const sb = await supabaseServeur();
  const { data: reglages, error } = await sb.from("agents_ia").select("code, actif");
  if (error) return (
    <>
      <h1>Équipe IA</h1>
      <p className="message alerte">L&apos;équipe IA n&apos;est pas encore installée dans la base de données.</p>
    </>
  );
  // eslint-disable-next-line react-hooks/purity -- page rendue à chaque visite
  const ilYa30Jours = new Date(Date.now() - 30 * 864e5).toISOString();
  const code = typeof filtre === "string" && agent(filtre) ? filtre : null;
  const branchee = iaBranchee();
  // null tant que la migration 0040 n'est pas passée
  const { data: claude } = await sb.rpc("agents_claude_etat").maybeSingle<{ relie: boolean; dernier_passage: string | null }>();
  const relie = claude?.relie ?? false;
  const ecrit = branchee || relie;
  const pilote = m.role === "direction" || m.role === "gestion";
  let requete = sb.from("propositions_ia").select("id, agent, type, titre, pourquoi, contenu, priorite, redige_par, dossier_id, entreprise_id", { count: "exact" })
    .eq("statut", "a_valider").neq("type", "envoi")
    // les demandes de pièces se lisent sur « Mails à envoyer », qui suit la fiche du moment
    .or('type.neq.mail,cle.not.like."administratif:pieces:%"').order("priorite").order("created_at").limit(PAR_PAGE);
  if (code) requete = requete.eq("agent", code);
  const compter = (statut: string, type?: string) => {
    const r = sb.from("propositions_ia").select("id", { count: "exact" }).eq("statut", statut).gte("traite_le", ilYa30Jours).limit(1);
    return type ? r.eq("type", type) : r;
  };
  const [attente, mails, taches, refusees, corrigees, equipe, passage, dossiers, entreprises, depense, fiches, enAttente] = await Promise.all([
    requete, compter("validee", "mail"), compter("validee", "tache"), compter("refusee"), compter("validee").eq("modifiee", true),
    sb.from("profils").select("id, nom").eq("actif", true).order("nom"),
    sb.from("executions_ia").select("quand").in("agent", AGENTS_QUOTIDIENS).order("quand", { ascending: false }).limit(1),
    ecrit ? sb.from("dossiers").select("id, reference, numero_financeur, entreprises(nom)").not("statut", "in", "(paye,annule,refuse)").order("updated_at", { ascending: false }).limit(200) : null,
    ecrit ? sb.from("entreprises").select("id, nom").order("nom").limit(1000) : null,
    branchee && pilote ? depenseDuMois() : null,
    compter("validee", "note"),
    sb.from("propositions_ia").select("id", { count: "exact" }).eq("statut", "a_rediger").limit(1),
  ]);
  const P = (attente.data ?? []) as unknown as Proposition[];
  const total = attente.count ?? 0;
  const idsTaches = P.filter((p) => p.type === "tache").map((p) => p.id);
  const nMails = mails.count ?? 0, nTaches = taches.count ?? 0, nFiches = fiches.count ?? 0, nRefus = refusees.count ?? 0;
  const validees = nMails + nTaches + nFiches;
  const minutes = nMails * MINUTES_GAGNEES.mail + nTaches * MINUTES_GAGNEES.tache + nFiches * MINUTES_GAGNEES.note;
  const actif = (c: string) => reglages?.find((r) => r.code === c)?.actif ?? true;

  return (
    <>
      <div className="entete">
        <div><div className="surtitre">Pilotage</div><h1>Équipe IA</h1></div>
        <p>Les agents repèrent et préparent. Vous validez : rien ne part et rien n&apos;est créé sans votre clic.</p>
      </div>

      <div className="kpis">
        <div className={"kpi " + (total ? "warn" : "ok")}><b>{total}</b><span>propositions à valider{code ? ` (${agent(code)!.nom})` : ""}</span></div>
        <div className="kpi"><b>{validees}</b><span>validées en 30 jours, dont {corrigees.count ?? 0} corrigées</span></div>
        <div className="kpi"><b>{validees + nRefus ? `${Math.round((100 * validees) / (validees + nRefus))} %` : "—"}</b><span>de propositions utiles en 30 jours</span></div>
        <div className="kpi"><b>{minutes < 60 ? `${minutes} min` : `${Math.round(minutes / 60)} h`}</b><span>gagnées en 30 jours (estimation : {MINUTES_GAGNEES.mail} min par mail, {MINUTES_GAGNEES.tache} min par tâche, {MINUTES_GAGNEES.note} min par fiche)</span></div>
      </div>

      {pilote && (
        <section className="panneau barre" style={{ justifyContent: "space-between" }}>
          <p>Passage automatique du lundi au vendredi, tôt le matin.<br /><span className="discret">Dernier passage : {passage.data?.[0] ? dateHeureFr(passage.data[0].quand) : "aucun pour l'instant"}</span></p>
          <BoutonPassage />
        </section>
      )}

      {m.role === "direction" && claude && (
        <section className="panneau" style={{ display: "grid", gap: 10 }}>
          <h2>Claude, avec votre abonnement</h2>
          <p>{relie ? <>Relié. Dernier passage : {claude.dernier_passage ? dateHeureFr(claude.dernier_passage) : "aucun pour l'instant"}.</> : "Pas encore relié."} Claude écrit les mails et les fiches avant appel. Il ne peut rien envoyer.</p>
          <div className="barre">
            <CleClaude relie={relie} />
            {relie && <form action={couperClaude}><button className="bouton danger">Couper l&apos;accès</button></form>}
          </div>
        </section>
      )}

      <section className="panneau">
        <h2>Demander un mail à l&apos;Agent Rédacteur</h2>
        {ecrit ? <FormRedaction differe={!branchee}
          dossiers={(dossiers?.data ?? []).map((d) => ({ id: d.id, nom: [d.reference || d.numero_financeur || "Sans référence", (d.entreprises as unknown as { nom: string } | null)?.nom].filter(Boolean).join(", ") }))}
          entreprises={entreprises?.data ?? []}
        /> : <p className="vide">L&apos;écriture par l&apos;IA n&apos;est pas encore branchée. Les autres agents travaillent déjà, avec des modèles de mails.</p>}
        {!!enAttente.count && <p className="discret" style={{ marginTop: 10 }}>{enAttente.count} demande{enAttente.count > 1 ? "s" : ""} en attente du prochain passage de Claude.</p>}
        {depense !== null && <p className="discret" style={{ marginTop: 10 }}>Dépense IA du mois, hors posts LinkedIn et Facebook : {depense.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} $ sur {PLAFOND_MENSUEL_USD} $. Au plafond, les agents reviennent aux modèles de mails.</p>}
      </section>

      <div className="barre" id="a-valider">
        <h2 style={{ marginRight: "auto" }}>À valider</h2>
        {code && <Link className="bouton petit" href="/equipe-ia">Voir tous les agents</Link>}
        {idsTaches.length > 1 && <form action={creerToutesLesTaches.bind(null, idsTaches)}><button className="bouton petit">Créer les {idsTaches.length} tâches affichées</button></form>}
      </div>
      {P.map((p) => <CarteProposition key={p.id} p={p} agent={agent(p.agent)?.nom ?? p.agent} equipe={equipe.data ?? []} />)}
      {!P.length && <p className="vide">Rien à valider pour l&apos;instant.</p>}
      {total > P.length && <p className="discret">Les {P.length} premières sur {total}, les plus urgentes d&apos;abord.</p>}

      <h2>Qui fait quoi</h2>
      <div className="fiches">
        {AGENTS.map((a) => {
          const quotidien = a.rythme === "quotidien";
          return (
            <article key={a.code} className="panneau" style={{ display: "grid", gap: 8, alignContent: "start" }}>
              <div className="barre">
                <h3 style={{ marginRight: "auto" }}>{a.nom}</h3>
                {a.rythme === "a_venir" ? <span className="pastille">en construction</span>
                  : a.code === "redacteur" && !ecrit ? <span className="pastille warn">à brancher</span>
                  : quotidien && !actif(a.code) ? <span className="pastille crit">arrêté</span>
                  : <span className="pastille ok">en service</span>}
              </div>
              <p>{a.mission}</p>
              <ul className="liste">{a.fait.map((x) => <li key={x}>{x}</li>)}</ul>
              <p><b>Reste à l&apos;équipe :</b> {a.humain}</p>
              <div className="barre">
                {quotidien && <Link className="bouton petit" href={`/equipe-ia?agent=${a.code}#a-valider`}>Ses propositions</Link>}
                {a.code === "opco" && <Link className="bouton petit" href="/equipe-ia/opco">Accès de Proprev</Link>}
                {a.code === "prospection" && <Link className="bouton petit" href="/equipe-ia/entreprises">Chercher des entreprises</Link>}
                {a.lien && <Link className="bouton petit" href={a.lien.href}>{a.lien.label}</Link>}
                {quotidien && m.role === "direction" && <form action={reglerAgent.bind(null, a.code, !actif(a.code))}><button className="bouton petit">{actif(a.code) ? "Arrêter" : "Remettre en service"}</button></form>}
              </div>
            </article>
          );
        })}
      </div>

      <section className="panneau">
        <h2>Les règles de l&apos;équipe IA</h2>
        <ul className="liste">
          <li>Une personne valide chaque mail et chaque tâche. Le nom et l&apos;heure sont gardés dans le journal.</li>
          <li>Un agent ne note, ne trie et n&apos;écarte jamais un candidat ou un apprenant.</li>
          <li>Les noms, e-mails et téléphones des apprenants enregistrés ne sont pas transmis au service d&apos;IA.</li>
          <li>Les relances commerciales automatiques écartent les contacts désinscrits et les prospects qui n&apos;ont pas donné leur accord.</li>
          <li>La direction peut arrêter un agent à tout moment.</li>
        </ul>
      </section>
    </>
  );
}
