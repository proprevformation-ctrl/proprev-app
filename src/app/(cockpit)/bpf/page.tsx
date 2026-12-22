import Link from "next/link";
import { redirect } from "next/navigation";
import { moi, peutEcrire } from "@/lib/auth";
import { anneeDepot } from "@/lib/bpf";
import { aujourdhuiParis } from "@/lib/dates";
import { dateFr } from "@/lib/format";
import { supabaseServeur } from "@/lib/supabase/server";
import { ouvrirExercice } from "./actions";

type Ligne = { id: string; annee: number; debut: string; fin: string; depose_le: string | null; organismes: { nom: string } | null };

export default async function Bpf({ searchParams }: PageProps<"/bpf">) {
  const { erreur } = await searchParams;
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) redirect("/");
  const sb = await supabaseServeur();
  const [{ data }, { data: organismes }] = await Promise.all([
    sb.from("bpf_exercices").select("id, annee, debut, fin, depose_le, organismes(nom)").order("annee", { ascending: false }),
    sb.from("organismes").select("id, nom").order("nom"),
  ]);
  const exercices = (data ?? []) as unknown as Ligne[];
  const jour = aujourdhuiParis();
  // dès novembre on prépare l'année qui se termine ; sinon, la précédente
  const annee = jour.slice(5) < "11-01" ? Number(jour.slice(0, 4)) - 1 : Number(jour.slice(0, 4));
  return (
    <>
      <div className="entete">
        <div><div className="surtitre">Formation</div><h1>Bilan pédagogique et financier (BPF)</h1></div>
        <p>Le Cockpit prépare les chiffres à partir de vos factures et dossiers. Vous relisez, puis vous les recopiez sur Mon Activité Formation.</p>
      </div>
      {typeof erreur === "string" && <p className="message erreur">{erreur}</p>}
      <p className="message alerte"><b>À savoir :</b> le BPF se dépose chaque année avant le 30 avril, même sans activité. En 2026, le ministère a laissé jusqu&apos;au 31 mai. Sans dépôt, le numéro de déclaration d&apos;activité tombe. <Link href="/boite-a-outils/bpf">Voir la fiche et les sources</Link></p>
      {exercices.length ? (
        <div className="tableau"><table>
          <thead><tr><th>Organisme</th><th>Exercice</th><th>À déposer</th><th>État</th></tr></thead>
          <tbody>{exercices.map((e) => (
            <tr key={e.id}>
              <td><Link href={`/bpf/${e.id}`}>{e.organismes?.nom} {e.annee}</Link></td><td>{dateFr(e.debut)} au {dateFr(e.fin)}</td>
              <td>avant le 30/04/{anneeDepot(e.fin)}</td>
              <td>{e.depose_le ? <span className="pastille ok">Déposé le {dateFr(e.depose_le)}</span> : <span className="pastille warn">À préparer</span>}</td>
            </tr>
          ))}</tbody>
        </table></div>
      ) : <p className="vide">Aucun bilan ouvert.</p>}
      <form action={ouvrirExercice} className="panneau form">
        <h2 className="plein">Ouvrir un bilan</h2>
        <label className="plein">Organisme<select name="organisme_id" required defaultValue={organismes?.find((o) => /proprev/i.test(o.nom))?.id ?? ""}><option value="">À choisir</option>{(organismes ?? []).map((o) => <option key={o.id} value={o.id}>{o.nom}</option>)}</select></label>
        <label>Début de l&apos;exercice comptable<input name="debut" type="date" required defaultValue={`${annee}-01-01`} /></label>
        <label>Clôture de l&apos;exercice comptable<input name="fin" type="date" required defaultValue={`${annee}-12-31`} /></label>
        <p className="plein discret">Les dates sont celles de votre comptable. Trois tâches datées sont créées pour ne rien oublier.</p>
        <div className="plein"><button className="bouton principal">Ouvrir le bilan</button></div>
      </form>
    </>
  );
}
