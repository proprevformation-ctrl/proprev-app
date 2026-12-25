import Link from "next/link";
import { notFound } from "next/navigation";
import ChampsAlternance from "@/components/ChampsAlternance";
import FormEtat from "@/components/FormEtat";
import { BLOCS_FORMATION } from "@/data/pdc";
import { driveBranche, listerFichiers } from "@/lib/assistant/drive";
import { moi, peutEcrire } from "@/lib/auth";
import { dateFr } from "@/lib/format";
import { supabaseServeur } from "@/lib/supabase/server";
import { deposerProgramme, enregistrerFormation, importerProgramme } from "../actions";

export const maxDuration = 60;

/** Les PDF du dossier Drive relié, « programme » dans le nom d'abord ; null si le Drive ne répond pas. */
async function pdfsDuDrive() {
  const rang = (n: string) => (/programme/i.test(n) ? 0 : 1);
  try { return (await listerFichiers()).filter((x) => x.mimeType === "application/pdf").sort((a, b) => rang(a.name) - rang(b.name) || a.name.localeCompare(b.name, "fr", { numeric: true })); } catch { return null; }
}

export default async function FicheFormation({ params, searchParams }: PageProps<"/formations/[id]">) {
  const { id } = await params, m = await moi(), complet = peutEcrire(m.role, "tout");
  const { data: f } = await (await supabaseServeur()).from("formations").select("*").eq("id", id).maybeSingle();
  if (!f) notFound();
  const relie = complet && driveBranche(), ouvert = relie && (await searchParams).drive === "1", pdfs = ouvert ? await pdfsDuDrive() : null;
  const d = { intitule: f.intitule, heures: f.duree_heures ? String(f.duree_heures).replace(".", ",") : "", domaine: f.domaine ?? "", objectif_pro: f.objectif_pro ?? "", objectifs: f.objectifs ?? "", contenu: f.contenu ?? "" };
  return (
    <>
      <div className="entete"><div><div className="surtitre"><Link href="/formations">Formations et programmes</Link></div><h1>{f.intitule}</h1></div></div>
      <section className="panneau">
        <h2>Le programme</h2>
        {f.programme ? <p className="message ok">{f.programme_nom}, déposé le {dateFr(f.programme_le)}. <a href={`/formations/${id}/programme`} target="_blank" rel="noopener">Voir le PDF</a></p> : <p className="message alerte">Pas encore de PDF pour cette formation.</p>}
        {complet && <FormEtat action={deposerProgramme.bind(null, id)} bouton={f.programme ? "Remplacer le programme" : "Ranger le programme"} principal={!f.programme} version={f.programme ?? ""}>
          <label className="plein">Programme en PDF (4 Mo maximum)<input type="file" name="fichier" accept="application/pdf" required /></label>
        </FormEtat>}
        {relie && !ouvert && <p><Link href={`/formations/${id}?drive=1`}>Ou choisir un programme dans le Drive</Link></p>}
        {ouvert && (pdfs?.length ? <FormEtat action={importerProgramme.bind(null, id)} bouton="Prendre ce programme" principal={false} version={f.programme ?? ""}>
          <label className="plein">Programme du Drive<select name="drive" required defaultValue=""><option value="" disabled>Choisir…</option>{pdfs.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        </FormEtat> : <p className="message alerte">{pdfs ? "Aucun PDF dans le dossier relié." : "Le Drive ne répond pas. Rechargez la page dans un instant."}</p>)}
      </section>
      <section className="panneau">
        <h2>Ce qui est repris dans les demandes</h2>
        {complet ? <FormEtat action={enregistrerFormation.bind(null, id)} bouton="Enregistrer" principal={!!f.programme} version={JSON.stringify(d)}><ChampsAlternance blocs={BLOCS_FORMATION} d={d} /></FormEtat>
          : <table><tbody>{BLOCS_FORMATION[0].champs.map((c) => <tr key={c.k}><td className="discret">{c.l}</td><td style={{ whiteSpace: "pre-line" }}>{d[c.k as keyof typeof d] || "—"}</td></tr>)}</tbody></table>}
      </section>
    </>
  );
}
