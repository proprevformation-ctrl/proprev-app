type E = Partial<Record<string, string | number | null>>;
export const OPCOS = ["AKTO", "OPCO EP", "OPCO Mobilités", "Constructys", "AFDAS", "Atlas", "Uniformation", "OCAPIAT", "OPCO 2i", "OPCO Commerce", "OPCO Santé"];

export default function ChampsEntreprise({ e = {} }: { e?: E }) {
  const v = (k: string) => (e[k] ?? "") as string;
  return (
    <>
      <label>Nom de l&apos;entreprise *<input name="nom" required defaultValue={v("nom")} /></label>
      <label>SIRET<input name="siret" defaultValue={v("siret")} inputMode="numeric" /></label>
      <label>OPCO<input name="opco" list="opcos" defaultValue={v("opco")} /></label>
      <datalist id="opcos">{OPCOS.map((o) => <option key={o} value={o} />)}</datalist>
      <label>Compte OPCO
        <select name="compte_opco" defaultValue={v("compte_opco")}>
          <option value="">Inconnu</option><option>Ouvert</option><option>À vérifier</option><option>À ouvrir</option>
        </select>
      </label>
      <label>Effectif salarié<input name="effectif" type="number" min={0} defaultValue={v("effectif")} /></label>
      <label>Dirigeant<input name="dirigeant" defaultValue={v("dirigeant")} /></label>
      <label>Activité<input name="activite" defaultValue={v("activite")} /></label>
      <label>Apporteur<input name="apporteur" defaultValue={v("apporteur")} /></label>
      <label className="plein">Adresse<input name="adresse" defaultValue={v("adresse")} /></label>
      <label className="plein">Notes<textarea name="notes" defaultValue={v("notes")} /></label>
    </>
  );
}
