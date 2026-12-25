import ChampsDossier from "@/components/ChampsDossier";
import { supabaseServeur } from "@/lib/supabase/server";
import { creerDossier } from "../actions";

export default async function NouveauDossier({ searchParams }: PageProps<"/dossiers/nouveau">) {
  const { entreprise } = await searchParams;
  const sb = await supabaseServeur();
  const [{ data: entreprises }, { data: organismes }, { data: formations }, { data: sessions }] = await Promise.all([
    sb.from("entreprises").select("id, nom").order("nom").limit(1000),
    sb.from("organismes").select("id, nom").order("nom"),
    sb.from("formations").select("intitule").order("intitule").limit(1000),
    sb.from("sessions").select("id, intitule").order("date_debut", { ascending: false }).limit(1000),
  ]);
  return (
    <>
      <div className="entete"><div><div className="surtitre">Formation</div><h1>Nouveau dossier</h1></div></div>
      <form action={creerDossier} className="panneau form">
        <ChampsDossier d={{ entreprise_id: typeof entreprise === "string" ? entreprise : "" }} entreprises={entreprises ?? []} organismes={organismes ?? []} formations={formations ?? []} sessions={sessions ?? []} />
        <div className="plein"><button className="bouton principal">Créer le dossier</button></div>
      </form>
    </>
  );
}
