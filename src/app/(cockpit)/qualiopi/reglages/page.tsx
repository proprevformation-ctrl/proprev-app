import Link from "next/link";
import FormEtat from "@/components/FormEtat";
import { BLOCS_CONNUS, REGLAGES_ORGANISME, REGLAGES_SESSION, type Reglage } from "@/data/qualiopi";
import { dateFr } from "@/lib/format";
import { COLONNES_SESSION, infosSession, organismeDe, reglages, type SessionQ } from "@/lib/qualiopi/suivi";
import { enregistrerReglages } from "../actions";
import { garde } from "../garde";

const Champs = ({ champs, v }: { champs: Reglage[]; v: Record<string, string | undefined> }) => champs.map((c) => (
  <label key={c.k} className={c.long ? "plein" : undefined}>{c.l}{c.long ? <textarea name={c.k} defaultValue={v[c.k] ?? ""} rows={c.k === "blocs" ? 12 : 3} /> : <input name={c.k} type={c.email ? "email" : "text"} defaultValue={v[c.k] ?? ""} />}{c.aide && <small>{c.aide}</small>}</label>
));

export default async function Reglages({ searchParams }: PageProps<"/qualiopi/reglages">) {
  const { session } = await searchParams, sb = await garde(), sid = typeof session === "string" && /^[0-9a-f-]{36}$/i.test(session) ? session : null;
  const [{ data }, { data: sessions }] = await Promise.all([sid ? sb.from("sessions").select(COLONNES_SESSION).eq("id", sid).maybeSingle() : Promise.resolve({ data: null }), sb.from("sessions").select("id, intitule, date_debut").order("date_debut", { ascending: false }).limit(200)]);
  const s = data as unknown as SessionQ | null, o = await organismeDe(sb, s), i = s ? infosSession(s) : {};
  return (
    <>
      <div className="entete"><div><div className="surtitre"><Link href={`/qualiopi${sid ? `?session=${sid}` : ""}`}>Documents Qualiopi</Link></div><h1>Réglages des documents</h1><p>À remplir une fois : ces informations sont reprises dans tous les documents. SIRET, adresse et déclaration d&apos;activité viennent de <Link href="/alternance/cfa">l&apos;identité du CFA</Link>.</p></div></div>
      {o && <section className="panneau"><h2>{o.nom}</h2><FormEtat action={enregistrerReglages.bind(null, "organismes", o.id)} bouton="Enregistrer" principal><Champs champs={REGLAGES_ORGANISME} v={reglages(o).infos} /></FormEtat></section>}
      <section className="panneau"><h2>Une session</h2>
        <form className="barre" style={{ marginBottom: 14 }}><select name="session" defaultValue={sid ?? ""} aria-label="Session" style={{ width: "auto", flex: "0 1 420px" }}><option value="">Choisir</option>{(sessions ?? []).map((x) => <option key={x.id} value={x.id}>{x.intitule} · {dateFr(x.date_debut)}</option>)}</select><button className="bouton">Ouvrir</button></form>
        {s && <FormEtat key={s.id} action={enregistrerReglages.bind(null, "sessions", s.id)} bouton="Enregistrer" principal><Champs champs={REGLAGES_SESSION} v={{ ...i, blocs: i.blocs || BLOCS_CONNUS[i.rncp?.replace(/\D/g, "") ?? ""] }} /></FormEtat>}
      </section>
    </>
  );
}
