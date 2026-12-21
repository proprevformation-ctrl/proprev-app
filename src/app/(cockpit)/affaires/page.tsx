import Link from "next/link";
import { supabaseServeur } from "@/lib/supabase/server";
import { dateFr, euros, joursAvant } from "@/lib/format";
import { changerEtape, creerAffaire } from "./actions";

const ETAPES: [string, string][] = [
  ["prospect", "Prospect"], ["contact", "Contact pris"], ["devis", "Devis envoyé"],
  ["financement", "Financement en cours"], ["gagnee", "Gagnée"], ["perdue", "Perdue"],
];

export default async function Affaires({ searchParams }: PageProps<"/affaires">) {
  const { nouvelle } = await searchParams;
  const sb = await supabaseServeur();
  const [{ data: affaires }, { data: entreprises }] = await Promise.all([
    sb.from("affaires").select("id, titre, etape, montant, probabilite, prochaine_action, prochaine_date, entreprise_id, entreprises(nom)").order("prochaine_date", { nullsFirst: true }),
    sb.from("entreprises").select("id, nom").order("nom").limit(1000),
  ]);
  const A = affaires ?? [];
  const actives = A.filter((a) => a.etape !== "gagnee" && a.etape !== "perdue");
  const pondere = actives.reduce((s, a) => s + (Number(a.montant) || 0) * (a.probabilite ?? 0) / 100, 0);
  return (
    <>
      <div className="entete">
        <div><div className="surtitre">Clients</div><h1>Affaires</h1></div>
        <p>Une affaire sans prochaine action datée est une affaire perdue. Valeur pondérée des affaires ouvertes : <b>{euros(pondere)}</b>.</p>
      </div>
      <details className="panneau" open={typeof nouvelle === "string"}>
        <summary><b>Nouvelle affaire</b></summary>
        <form action={creerAffaire} className="form" style={{ marginTop: 12 }}>
          <label>Entreprise *
            <select name="entreprise_id" required defaultValue={typeof nouvelle === "string" ? nouvelle : ""}>
              <option value="" disabled>Choisir</option>
              {(entreprises ?? []).map((e) => <option key={e.id} value={e.id}>{e.nom}</option>)}
            </select>
          </label>
          <label>Titre *<input name="titre" required placeholder="ex. SST 12 salariés" /></label>
          <label>Montant HT (€)<input name="montant" type="number" min={0} step="0.01" /></label>
          <label>Probabilité (%)<input name="probabilite" type="number" min={0} max={100} /></label>
          <label>Prochaine action<input name="prochaine_action" placeholder="ex. Rappeler le dirigeant" /></label>
          <label>Date<input name="prochaine_date" type="date" /></label>
          <div className="plein"><button className="bouton principal">Créer l&apos;affaire</button></div>
        </form>
      </details>
      <div className="colonnes">
        {ETAPES.map(([k, l]) => {
          const liste = A.filter((a) => a.etape === k);
          return (
            <div className="colonne" key={k}>
              <h3><span>{l}</span><span>{liste.length}</span></h3>
              {liste.map((a) => {
                const j = joursAvant(a.prochaine_date);
                const ent = a.entreprises as unknown as { nom: string } | null;
                return (
                  <div className="carte" key={a.id}>
                    <b>{a.titre}</b>
                    <Link href={`/entreprises/${a.entreprise_id}`} className="discret">{ent?.nom}</Link>
                    <span>{euros(a.montant)}{a.probabilite != null ? ` · ${a.probabilite} %` : ""}</span>
                    <span className={j === null || j < 0 ? "retard" : j <= 2 ? "bientot" : "discret"}>{a.prochaine_action ?? "Aucune prochaine action"} · {dateFr(a.prochaine_date)}</span>
                    <details><summary className="discret">Avancer</summary>
                      <form action={changerEtape.bind(null, a.id)} style={{ display: "grid", gap: 6, marginTop: 6 }}>
                        <select name="etape" defaultValue={a.etape}>{ETAPES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
                        <input name="prochaine_action" defaultValue={a.prochaine_action ?? ""} placeholder="Prochaine action" />
                        <input name="prochaine_date" type="date" defaultValue={a.prochaine_date ?? ""} />
                        <button className="bouton petit">Enregistrer</button>
                      </form>
                    </details>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </>
  );
}
