import Link from "next/link";
import ChampsQualiopi from "@/components/ChampsQualiopi";
import FormEtat from "@/components/FormEtat";
import { estRegistre, NIVEAUX, REGISTRES } from "@/data/registres";
import { aujourdhuiParis } from "@/lib/dates";
import { dateFr } from "@/lib/format";
import { section } from "@/lib/registres/lecture";
import { creerFiche } from "../actions";
import { garde } from "../garde";

export default async function NouvelleFiche({ searchParams }: PageProps<"/registres/nouveau">) {
  const q = await searchParams, { sb } = await garde(), r = estRegistre(q.r) ? q.r : "absence", d = REGISTRES[r], jour = aujourdhuiParis();
  const [{ data: apprenants }, { data: sessions }] = d.confidentiel ? [{ data: null }, { data: null }] : await Promise.all([
    sb.from("apprenants").select("id, nom, prenom").order("nom").limit(1000), sb.from("sessions").select("id, intitule, date_debut").order("date_debut", { ascending: false }).limit(200),
  ]);
  return (
    <>
      <div className="entete"><div><div className="surtitre"><Link href={`/registres?r=${r}`}>{d.nom}</Link></div><h1>Ouvrir une fiche : {d.un.toLowerCase()}</h1><p>Écrivez les faits. Ce que vous enregistrez ici ne se modifie plus : une correction s&apos;ajoute par une mention.</p></div></div>
      <FormEtat action={creerFiche.bind(null, r)} bouton="Ouvrir la fiche" principal garder className="panneau docForm">
        <label className="champDoc"><span>Reçu le *</span><input type="date" name="recu_le" required defaultValue={jour} max={jour} /><small className="discret">Les délais comptent depuis ce jour.</small></label>
        {!d.confidentiel && <>
          <label className="champDoc"><span>Apprenant{r === "absence" ? " *" : ", s'il y en a un"}</span><select name="apprenant_id" required={r === "absence"} defaultValue=""><option value="">Choisir</option>{(apprenants ?? []).map((a) => <option key={a.id} value={a.id}>{a.nom} {a.prenom}</option>)}</select></label>
          <label className="champDoc"><span>Session</span><select name="session_id" defaultValue=""><option value="">Choisir</option>{(sessions ?? []).map((s) => <option key={s.id} value={s.id}>{s.intitule} · {dateFr(s.date_debut)}</option>)}</select></label>
        </>}
        {r !== "absence" && r !== "difficulte" && <>
          <label className="champDoc"><span>Nom de la personne{r === "signalement" ? " (facultatif)" : ""}</span><input name="nom" maxLength={160} /></label>
          <label className="champDoc"><span>Son e-mail</span><input name="email" type="email" maxLength={200} /></label>
        </>}
        <ChampsQualiopi sections={section(d.champs)} role="proprev" r={{}} />
        {r === "absence" && <label className="champDoc"><span>Niveau de réponse</span><select name="niveau" defaultValue="1">{Object.entries(NIVEAUX).map(([k, l]) => <option key={k} value={k}>{k}. {l}</option>)}</select></label>}
        {d.confidentiel && <label className="coche"><input type="checkbox" name="ecarte" /> L&apos;autre responsable de ce registre est concerné : il ne doit pas voir cette fiche</label>}
      </FormEtat>
    </>
  );
}
