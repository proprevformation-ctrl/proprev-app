import Link from "next/link";
import { redirect } from "next/navigation";
import FormEtat from "@/components/FormEtat";
import { CONNEXIONS, FINANCEURS } from "@/data/financeurs";
import { moi, peutEcrire } from "@/lib/auth";
import { boiteReliee } from "@/lib/financeurs/boite";
import { NATURES, type Nature } from "@/lib/financeurs/lecture";
import { dateFr, dateHeureFr, euros, STATUTS_DOSSIER } from "@/lib/format";
import { supabaseServeur } from "@/lib/supabase/server";
import { appliquer, classerMessage, lireMaintenant } from "./actions";

export const maxDuration = 120;

type Message = {
  id: string; mail_id: string; financeur: string; recu_le: string; sujet: string; suspect: boolean; nature: Nature; numero_dossier: string | null; numero_facture: string | null; montant: number | null;
  formation: string | null; entreprise: string | null; resume: string; dossier_id: string | null; facture_id: string | null; statut: string; factures: { numero: string; montant_ht: number } | null;
};
type Dossier = { id: string; reference: string | null; numero_financeur: string | null; financeur: string | null; statut: string; montant_accorde: number | null; entreprises: { nom: string } | null; formations: { intitule: string } | null };

const BOUTONS: Partial<Record<Nature, string>> = { accord: "Noter l'accord", refus: "Noter le refus", annule: "Annuler le dossier", complement: "Créer la tâche sur ce dossier", paiement: "Noter la facture payée", paiement_bloque: "Créer une tâche urgente" };
const ETATS: Record<string, string> = { applique: "appliqué", classe: "rangé", deja: "déjà à jour" };
const simple = (t?: string | null) => (t ?? "").toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
const nomDossier = (d: Dossier) => [d.entreprises?.nom, d.formations?.intitule, d.reference ?? d.numero_financeur, STATUTS_DOSSIER[d.statut]?.toLowerCase()].filter(Boolean).join(" · ");
/** Les dossiers les plus probables d'abord : même formation, puis même financeur. */
const note = (d: Dossier, x: Message) => (x.formation && simple(d.formations?.intitule) === simple(x.formation) ? 2 : 0) + (x.entreprise && simple(d.entreprises?.nom) === simple(x.entreprise) ? 2 : 0) + (simple(d.financeur) === simple(x.financeur) ? 1 : 0);

export default async function Financeurs() {
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) redirect("/");
  const sb = await supabaseServeur(), boite = boiteReliee();
  const colonnes = "*, factures(numero, montant_ht)";
  const [attente, traites, etat, ouverts] = await Promise.all([
    sb.from("messages_financeurs").select(colonnes).eq("statut", "a_valider").order("recu_le", { ascending: false }).order("rang").limit(100),
    sb.from("messages_financeurs").select(colonnes).neq("statut", "a_valider").order("recu_le", { ascending: false }).order("rang").limit(50),
    sb.from("lecture_mails").select("reussie_le, erreur").eq("id", 1).maybeSingle(),
    sb.from("dossiers").select("id, reference, numero_financeur, financeur, statut, montant_accorde, entreprises(nom), formations(intitule)").not("statut", "in", "(paye,annule)").order("created_at", { ascending: false }).limit(500),
  ]);
  for (const r of [attente, traites, etat, ouverts]) if (r.error) throw new Error(r.error.message);
  const messages = attente.data as unknown as Message[], anciens = traites.data as unknown as Message[], dossiers = ouverts.data as unknown as Dossier[];
  const mail = (x: Message) => `https://mail.google.com/mail/?authuser=${encodeURIComponent(boite?.user ?? "")}#all/${x.mail_id}`;
  const numeros = (x: Message) => [x.numero_dossier && `dossier ${x.numero_dossier}`, x.numero_facture && `facture ${x.numero_facture}`, x.montant && euros(x.montant)].filter(Boolean).join(" · ");

  return (
    <>
      <div className="entete">
        <div><div className="surtitre">Formation</div><h1>Réponses des financeurs</h1></div>
        <p>Les mails des OPCO, de France Travail, du CPF et de Chorus Pro arrivent ici tout seuls. Rien ne change dans un dossier sans votre clic.</p>
      </div>

      <section className="panneau">
        {!boite && <p className="message alerte">La boîte mail n&apos;est pas reliée : les réponses ne peuvent pas arriver.</p>}
        {etat.data?.erreur && <p className="message erreur">Dernière lecture en échec : {etat.data.erreur}</p>}
        <p style={{ marginBottom: 10 }}>Dernière lecture : <b>{etat.data?.reussie_le ? dateHeureFr(etat.data.reussie_le) : "pas encore"}</b>. <span className="discret">Le Cockpit relit la boîte environ toutes les 15 minutes, sans marquer les mails comme lus.</span></p>
        <FormEtat action={lireMaintenant} bouton="Lire les mails maintenant" />
      </section>

      <h2>À traiter ({messages.length})</h2>
      {!messages.length && <p className="vide">Aucune réponse en attente.</p>}
      {messages.map((x) => {
        const [nom, couleur] = NATURES[x.nature], lie = dossiers.find((d) => d.id === x.dossier_id), facture = x.nature === "paiement" || (x.nature === "paiement_bloque" && x.facture_id);
        const bouton = ["paiement", "paiement_bloque"].includes(x.nature) && !x.facture_id ? undefined : BOUTONS[x.nature];
        return (
          <article key={x.id} className="panneau post">
            <div>
              <div className="barre"><span className={"pastille " + couleur}>{nom}</span><b>{x.financeur}</b><span className="discret">{dateFr(x.recu_le)}{numeros(x) && ` · ${numeros(x)}`}</span></div>
              <p style={{ marginTop: 8, fontWeight: 600 }}>{x.formation ?? x.sujet}{x.entreprise && ` · ${x.entreprise}`}</p>
              <p style={{ overflowWrap: "anywhere" }}>{x.resume}</p>
            </div>
            {x.suspect && <p className="message erreur">Gmail n&apos;a pas pu confirmer l&apos;expéditeur. Vérifiez sur le portail du financeur avant de noter quoi que ce soit, et ne cliquez sur aucun lien du mail.</p>}
            {lie && !facture && <p>Dossier trouvé : <Link href={`/dossiers/${lie.id}`}>{nomDossier(lie)}</Link></p>}
            {facture && !x.facture_id && <p className="discret">Cette facture n&apos;est pas dans le Cockpit.</p>}
            {bouton && (
              <FormEtat action={appliquer.bind(null, x.id)} bouton={bouton} principal garder>
                {!facture && !lie && (
                  <label className="plein">Dossier concerné<select name="dossier_id" required defaultValue="">
                    <option value="" disabled>Choisir le dossier</option>
                    {dossiers.map((d) => ({ d, n: note(d, x) })).sort((a, b) => b.n - a.n).map(({ d, n }) => <option key={d.id} value={d.id}>{n >= 2 ? "Probable : " : ""}{nomDossier(d)}</option>)}
                  </select></label>
                )}
                {x.nature === "accord" && <label>Montant accordé (€)<input name="montant" inputMode="decimal" defaultValue={lie?.montant_accorde ?? ""} /></label>}
              </FormEtat>
            )}
            <div className="barre">
              <a className="bouton petit" href={mail(x)} target="_blank" rel="noreferrer">Ouvrir le mail</a>
              {!(bouton && facture) && <FormEtat action={classerMessage.bind(null, x.id, true)} bouton="Créer seulement une tâche" className="" />}
              <FormEtat action={classerMessage.bind(null, x.id, false)} bouton="Ranger sans rien changer" className="" />
            </div>
          </article>
        );
      })}

      {!!anciens.length && (
        <details className="panneau">
          <summary><b>Déjà traités</b> ({anciens.length})</summary>
          <div className="tableau" style={{ marginTop: 12 }}><table>
            <thead><tr><th>Reçu</th><th>Financeur</th><th>Réponse</th><th>Objet</th><th>Suite</th></tr></thead>
            <tbody>{anciens.map((x) => (
              <tr key={x.id}><td>{dateFr(x.recu_le)}</td><td>{x.financeur}</td><td><span className={"pastille " + NATURES[x.nature][1]}>{NATURES[x.nature][0]}</span></td>
                <td>{x.dossier_id ? <Link href={`/dossiers/${x.dossier_id}`}>{numeros(x) || x.sujet}</Link> : numeros(x) || x.sujet}</td><td>{ETATS[x.statut]}</td></tr>
            ))}</tbody>
          </table></div>
        </details>
      )}

      <details className="panneau">
        <summary><b>Ce qui est relié, et ce qui peut l&apos;être</b></summary>
        <p style={{ margin: "12px 0" }}>Mails lus : {FINANCEURS.map((f, i) => <span key={f.nom}>{i ? ", " : ""}{f.espace ? <a href={f.espace} target="_blank" rel="noreferrer">{f.nom}</a> : f.nom}</span>)}.</p>
        <div className="tableau"><table>
          <thead><tr><th>Financeur</th><th>Liaison directe</th><th>Ce qu&apos;il faut</th></tr></thead>
          <tbody>{CONNEXIONS.map((c) => <tr key={c.qui}><td><b>{c.qui}</b></td><td>{c.direct}</td><td>{c.manque}</td></tr>)}</tbody>
        </table></div>
      </details>
    </>
  );
}
