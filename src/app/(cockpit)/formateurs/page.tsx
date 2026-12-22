import { moi, peutEcrire } from "@/lib/auth";
import { supabaseServeur } from "@/lib/supabase/server";
import { enregistrerFormateur } from "./actions";

type F = { id: string; nom: string; email: string | null; telephone: string | null; statut: string; siret: string | null; nda: string | null; specialites: string | null };
function Champs({ f }: { f?: F }) {
  return <>
    <label>Prénom et nom *<input name="nom" required defaultValue={f?.nom} /></label>
    <label>E-mail (pour recevoir son lien)<input name="email" type="email" defaultValue={f?.email ?? ""} /></label>
    <label>Téléphone<input name="telephone" defaultValue={f?.telephone ?? ""} /></label>
    <label>Statut<select name="statut" defaultValue={f?.statut ?? "prestataire"}><option value="prestataire">Prestataire</option><option value="salarie">Salarié</option></select></label>
    <label>SIRET (prestataire)<input name="siret" defaultValue={f?.siret ?? ""} /></label>
    <label>NDA (prestataire)<input name="nda" defaultValue={f?.nda ?? ""} /></label>
    <label className="plein">Spécialités<input name="specialites" defaultValue={f?.specialites ?? ""} /></label>
  </>;
}

export default async function Formateurs() {
  const m = await moi();
  const { data } = await (await supabaseServeur()).from("formateurs").select("id, nom, email, telephone, statut, siret, nda, specialites").order("nom");
  const ecrire = peutEcrire(m.role, "tout");
  return (
    <>
      <div className="entete"><div><div className="surtitre">Formation</div><h1>Formateurs</h1></div><p>Chaque formateur reçoit un lien personnel depuis la fiche de sa session.</p></div>
      {(data as F[] | null)?.map((f) => (
        <details key={f.id} className="panneau"><summary><b>{f.nom}</b> <span className="discret">{f.statut === "salarie" ? "salarié" : "prestataire"} · {f.email ?? "sans e-mail"}{f.specialites && ` · ${f.specialites}`}</span></summary>
          {ecrire && <form action={enregistrerFormateur.bind(null, f.id)} className="form" style={{ marginTop: 12 }}><Champs f={f} /><div className="plein"><button className="bouton">Enregistrer</button></div></form>}
        </details>
      ))}
      {!data?.length && <p className="vide">Aucun formateur.</p>}
      {ecrire && <form action={enregistrerFormateur.bind(null, null)} className="panneau form"><h2 className="plein">Ajouter un formateur</h2><Champs /><div className="plein"><button className="bouton principal">Ajouter</button></div></form>}
    </>
  );
}
