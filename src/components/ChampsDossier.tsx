import { STATUTS_DOSSIER, TYPES_DOSSIER } from "@/lib/format";

type Opt = { id: string; nom: string };
type D = Partial<Record<string, string | number | null>>;

export default function ChampsDossier({ d = {}, entreprises, organismes, sessions, formations, formation }: {
  d?: D; entreprises: Opt[]; organismes: Opt[]; sessions: { id: string; intitule: string }[]; formations: { intitule: string }[]; formation?: { intitule: string; duree_heures: number | null } | null;
}) {
  const v = (k: string) => (d[k] ?? "") as string;
  return (
    <>
      <label>Entreprise
        <select name="entreprise_id" defaultValue={v("entreprise_id")}>
          <option value="">Aucune (particulier)</option>
          {entreprises.map((e) => <option key={e.id} value={e.id}>{e.nom}</option>)}
        </select>
      </label>
      <label>Organisme qui porte la formation
        <select name="organisme_id" defaultValue={v("organisme_id")}>
          <option value="">—</option>
          {organismes.map((o) => <option key={o.id} value={o.id}>{o.nom}</option>)}
        </select>
      </label>
      <label>Type de financement
        <select name="type" defaultValue={v("type") || "pdc"}>{Object.entries(TYPES_DOSSIER).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      </label>
      <label>Promotion ou session (sert au classement)
        <select name="session_id" defaultValue={v("session_id")}>
          <option value="">À préciser</option>
          {sessions.map((s) => <option key={s.id} value={s.id}>{s.intitule}</option>)}
        </select>
      </label>
      <label>Formation (choisir ou écrire un nouvel intitulé)<input name="formation" list="formations" defaultValue={formation?.intitule} /></label>
      <datalist id="formations">{formations.map((x) => <option key={x.intitule} value={x.intitule} />)}</datalist>
      <label>Durée en heures (nouvelle formation)<input name="duree_heures" type="number" step="0.5" min={0} defaultValue={formation?.duree_heures ?? ""} /></label>
      <label>Financeur<input name="financeur" defaultValue={v("financeur")} placeholder="AKTO, OPCO EP, France Travail, CDC…" /></label>
      <label>Référence interne<input name="reference" defaultValue={v("reference")} /></label>
      <label>N° de dossier chez le financeur<input name="numero_financeur" defaultValue={v("numero_financeur")} /></label>
      <label>Statut
        <select name="statut" defaultValue={v("statut") || "a_preparer"}>{Object.entries(STATUTS_DOSSIER).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      </label>
      <label>Date de dépôt<input name="date_depot" type="date" defaultValue={v("date_depot")} /></label>
      <label>Premier jour de formation<input name="date_debut" type="date" defaultValue={v("date_debut")} /></label>
      <label>Dernier jour de formation<input name="date_fin" type="date" defaultValue={v("date_fin")} /></label>
      <label>Montant demandé (€ HT)<input name="montant_demande" type="number" step="0.01" min={0} defaultValue={v("montant_demande")} /></label>
      <label>Montant accordé (€ HT)<input name="montant_accorde" type="number" step="0.01" min={0} defaultValue={v("montant_accorde")} /></label>
      <label className="plein">Notes<textarea name="notes" defaultValue={v("notes")} /></label>
    </>
  );
}
