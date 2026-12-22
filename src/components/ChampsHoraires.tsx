/** Jours de la semaine et horaires, pour créer des demi-journées en une fois. */
export default function ChampsHoraires() {
  return <>
    <label>Matin, début<input name="matin_debut" type="time" defaultValue="09:00" /></label>
    <label>Matin, fin<input name="matin_fin" type="time" defaultValue="12:30" /></label>
    <label>Après-midi, début<input name="aprem_debut" type="time" defaultValue="13:30" /></label>
    <label>Après-midi, fin<input name="aprem_fin" type="time" defaultValue="17:00" /></label>
    <fieldset className="plein barre" style={{ border: 0, padding: 0, margin: 0 }}>
      <legend className="discret" style={{ marginBottom: 6 }}>Jours de formation</legend>
      {["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"].map((j, i) => <label key={j} className="coche"><input type="checkbox" name="jours" value={(i + 1) % 7} defaultChecked={i < 5} /> {j}</label>)}
    </fieldset>
    <label className="coche plein"><input type="checkbox" name="feries" /> Inclure les jours fériés</label>
  </>;
}
