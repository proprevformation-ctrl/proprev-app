import { AGENTS, RESEAUX, agentPar, sujetPar, type Reseau } from "@/data/communication";
import { moi, peutEcrire } from "@/lib/auth";
import { ajouterJours, aujourdhuiParis } from "@/lib/dates";
import { dateHeureFr } from "@/lib/format";
import { nomSujet } from "@/lib/communication/agents";
import { bufferBranche, listerCanaux, type Canal, type Canaux } from "@/lib/communication/buffer";
import { lireReglage } from "@/lib/communication/passage";
import { supabaseServeur } from "@/lib/supabase/server";
import { choisirPages, reglerAgents } from "./actions";
import { BoutonPreparer, EditeurPost, NouveauPost } from "./Formulaires";

export const maxDuration = 60;

const ETATS: Record<string, [string, string]> = {
  brouillon: ["à valider", "warn"], valide: ["validé", "info"], envoi: ["en cours d'envoi", "info"], transmis: ["en cours d'envoi", "info"],
  publie: ["publié", "ok"], erreur: ["erreur", "crit"], refuse: ["refusé", ""],
};

function champParis(iso: string) {
  return new Date(iso).toLocaleString("sv-SE", { timeZone: "Europe/Paris" }).slice(0, 16).replace(" ", "T");
}

export default async function Communication() {
  const m = await moi();
  const sb = await supabaseServeur();
  const envoiAuto = bufferBranche();
  const [{ data: ouverts }, { data: finis }, actifs, choix, canaux] = await Promise.all([
    sb.from("publications").select("*").in("statut", ["brouillon", "erreur", "valide", "envoi", "transmis"]).order("prevue_le").order("reseau", { ascending: false }).limit(100),
    sb.from("publications").select("*").in("statut", ["publie", "refuse"]).order("prevue_le", { ascending: false }).limit(40),
    lireReglage(sb, "agents_actifs", true),
    lireReglage<Canaux>(sb, "canaux", {}),
    envoiAuto ? listerCanaux().catch((e: Error) => e.message) : Promise.resolve([] as Canal[]),
  ]);
  const { data: claude } = await sb.rpc("agents_claude_etat").maybeSingle<{ relie: boolean }>();
  const ecrit = peutEcrire(m.role, "crm");
  const valide = peutEcrire(m.role, "tout");
  const pages = (r: Reseau) => (Array.isArray(canaux) ? canaux.filter((c) => c.service === r) : []);
  const plusieurs = (Object.keys(RESEAUX) as Reseau[]).filter((r) => pages(r).length > 1);

  return (
    <>
      <div className="entete">
        <div><div className="surtitre">Clients</div><h1>LinkedIn et Facebook</h1></div>
        <p>Quatre agents rédigent les posts de la semaine. Vous relisez, vous validez. Rien ne part sans validation.</p>
      </div>

      {!envoiAuto && <p className="message alerte">Vos pages ne sont pas encore reliées : après validation, copiez le post et publiez-le vous-même.</p>}
      {typeof canaux === "string" && <p className="message erreur">{canaux}</p>}

      <div className="fiches">
        {AGENTS.map((a) => (
          <section key={a.cible} className="panneau fiche">
            <h2>{a.nom}</h2>
            <span>{a.mission}.</span>
            <span className="discret">Chaque {["", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"][a.jour]} à {a.heure.replace(":", " h ")}</span>
          </section>
        ))}
      </div>

      {ecrit && (
        <div className="barre">
          <BoutonPreparer />
          {valide && <form action={reglerAgents.bind(null, !actifs)}><button className="bouton">{actifs ? "Mettre les agents en pause" : "Réactiver les agents"}</button></form>}
          <span className="discret">{actifs ? "Les brouillons de la semaine suivante arrivent chaque jeudi." : "Agents en pause : aucun brouillon automatique."} {claude?.relie ? "Claude réécrit ensuite chaque texte, sauf ceux que vous avez déjà corrigés." : "Textes : modèles prêts à l'emploi."}</span>
        </div>
      )}

      {plusieurs.length > 0 && valide && (
        <form action={choisirPages} className="panneau form">
          <h2 className="plein">Quelle page utiliser ?</h2>
          {(Object.keys(RESEAUX) as Reseau[]).map((r) => pages(r).length > 0 && (
            <label key={r}>{RESEAUX[r]}<select name={r} defaultValue={choix[r] ?? ""}><option value="">À choisir</option>{pages(r).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          ))}
          <div className="plein"><button className="bouton">Enregistrer</button></div>
        </form>
      )}

      <h2>À relire et à venir</h2>
      {(ouverts ?? []).map((p) => {
        const [l, c] = ETATS[p.statut];
        const fige = p.statut === "envoi" || p.statut === "transmis";
        return (
          <details key={p.id} className="panneau post" open={p.statut === "erreur"}>
            <summary>
              <span className={"pastille " + c}>{l}</span> <b>{RESEAUX[p.reseau as Reseau]}</b> · {dateHeureFr(p.prevue_le)} · {agentPar(p.cible)?.nom}
              <br /><span className="discret">{nomSujet(p.sujet)}</span>
            </summary>
            {ecrit && !fige
              ? <EditeurPost key={p.updated_at} peutValider={valide} envoiAuto={envoiAuto} post={{ id: p.id, reseau: p.reseau, texte: p.texte, quand: champParis(p.prevue_le), statut: p.statut, erreur: p.erreur, avertissement: sujetPar(p.sujet)?.avertissement }} />
              : <p style={{ whiteSpace: "pre-wrap" }}>{p.texte}</p>}
          </details>
        );
      })}
      {!ouverts?.length && <p className="vide">Aucun post en attente. Cliquez sur « Préparer la semaine prochaine ».</p>}

      {ecrit && <details className="panneau post"><summary><b>Demander un post à l&apos;unité</b></summary><NouveauPost defaut={`${ajouterJours(aujourdhuiParis(), 1)}T08:30`} /></details>}

      {!!finis?.length && <>
        <h2>Historique</h2>
        <div className="tableau"><table>
          <thead><tr><th>Quand</th><th>Réseau</th><th>Agent</th><th>Sujet</th><th>État</th></tr></thead>
          <tbody>{finis.map((p) => {
            const [l, c] = ETATS[p.statut];
            return <tr key={p.id}><td>{dateHeureFr(p.publie_le ?? p.prevue_le)}</td><td>{RESEAUX[p.reseau as Reseau]}</td><td>{agentPar(p.cible)?.nom}</td><td>{nomSujet(p.sujet)}</td>
              <td><span className={"pastille " + c}>{l}</span> {p.lien && <a href={p.lien} target="_blank" rel="noopener">voir</a>}</td></tr>;
          })}</tbody>
        </table></div>
      </>}
    </>
  );
}
