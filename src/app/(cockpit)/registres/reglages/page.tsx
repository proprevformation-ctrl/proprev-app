import Link from "next/link";
import CopierLien from "@/components/CopierLien";
import FormEtat from "@/components/FormEtat";
import { ROLES_REGISTRE } from "@/data/registres";
import { aujourdhuiParis } from "@/lib/dates";
import { dateFr } from "@/lib/format";
import { lienParler } from "@/lib/registres/moteur";
import { choisirResponsables, lancerAbsences } from "../actions";
import { garde } from "../garde";

export default async function ReglagesRegistres() {
  const { m, sb } = await garde(), jour = aujourdhuiParis();
  const [{ data: equipe }, { data: resp }, { data: sessions }] = await Promise.all([
    sb.from("profils").select("id, nom, role").eq("actif", true).in("role", ["direction", "gestion"]).order("nom"), sb.from("responsables_registre").select("role, profil_id"),
    sb.from("sessions").select("id, intitule, date_debut, date_fin, absences_depuis, session_apprenants(apprenants(email, entreprise_id)), formateurs(nom)").or(`date_fin.gte.${jour},date_fin.is.null`).order("date_debut").limit(100),
  ]);
  return (
    <>
      <div className="entete"><div><div className="surtitre"><Link href="/registres">Registres et délais</Link></div><h1>Réglages des registres</h1></div></div>
      <section className="panneau"><h2>Qui s&apos;occupe de quoi</h2>
        {m.role === "direction" ? <FormEtat action={choisirResponsables} bouton="Enregistrer" principal version={JSON.stringify(resp)}>{ROLES_REGISTRE.map((r) => <label key={r.k}>{r.l}<select name={r.k} defaultValue={resp?.find((x) => x.role === r.k)?.profil_id ?? ""}><option value="">Personne pour le moment</option>{(equipe ?? []).map((p) => <option key={p.id} value={p.id}>{p.nom}</option>)}</select><small>{r.aide}</small></label>)}</FormEtat>
          : <p>La direction choisit les responsables.</p>}
        <p className="discret" style={{ marginTop: 10 }}>Il faut un compte Cockpit de direction ou de gestion. Chaque changement est noté dans le journal.</p></section>
      <section className="panneau"><h2>Suivi automatique des absences</h2>
        <p style={{ marginBottom: 12 }}>Quand le formateur clôture une demi-journée, chaque personne sans présence confirmée reçoit un message, et son employeur est informé de la date. Rien ne part avant que vous lanciez la session. L&apos;émargement n&apos;est jamais modifié.</p>
        <div className="tableau"><table><tbody>{(sessions ?? []).map((s) => {
          const l = (s.session_apprenants as unknown as { apprenants: { email: string | null; entreprise_id: string | null } }[]).map((x) => x.apprenants), sans = l.filter((a) => !a.email).length;
          return <tr key={s.id}><td><Link href={`/sessions/${s.id}`}><b>{s.intitule}</b></Link><br /><span className="discret">{dateFr(s.date_debut)} au {dateFr(s.date_fin)} · {l.length} personne(s), {l.filter((a) => a.entreprise_id).length} avec une société{sans ? ` · ${sans} sans e-mail` : ""}{s.formateurs ? "" : " · formateur à choisir"}</span></td>
            <td>{s.absences_depuis ? <FormEtat action={lancerAbsences.bind(null, s.id, false)} bouton="Arrêter" className="barre"><span className="pastille ok">lancé, à partir du {dateFr(s.absences_depuis)}</span></FormEtat>
              : <FormEtat action={lancerAbsences.bind(null, s.id, true)} bouton="Lancer" className="barre"><label className="discret">À partir du <input type="date" name="depuis" required min={jour} defaultValue={jour} style={{ width: "auto" }} /></label></FormEtat>}</td></tr>;
        })}</tbody></table></div></section>
      <section className="panneau"><h2>Page « À qui parler ? »</h2><p style={{ marginBottom: 12 }}>Réclamation, médiation, signalement : la même page pour les apprenants, les entreprises et les formateurs. Affichez le QR code au centre et mettez le lien sur le site et dans le livret d&apos;accueil.</p>
        <div className="barre"><a className="bouton principal" href="/registres/affiche" target="_blank">Affiche avec QR code (PDF)</a><CopierLien url={lienParler()} nom="la page À qui parler" /><a className="bouton petit" href="/parler" target="_blank">Voir la page</a></div></section>
    </>
  );
}
