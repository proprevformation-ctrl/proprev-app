import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { lireAcces } from "@/lib/acces";
import { duree, TYPES_LECON } from "@/lib/cours";
import { phraseResultat, type Resultat } from "@/lib/delegues";
import { adresseIp, etatSeance, horaire, LIBELLES_ETAT, nomComplet, type Seance } from "@/lib/emargement";
import { sessionsDe } from "@/lib/espace";
import { aFaireEnLigne } from "@/lib/qualiopi/aSigner";
import { dateFr } from "@/lib/format";
import { supabaseAdmin } from "@/lib/supabase/admin";

export default async function Espace({ params }: PageProps<"/espace/[jeton]">) {
  const { jeton } = await params;
  const a = await lireAcces(jeton);
  if (!a) notFound();
  const admin = supabaseAdmin();
  const ids = await sessionsDe(a);
  const apprenant = a.type === "apprenant";
  const [{ data: sessions }, { data: seances }, { data: docs }, { data: sc }, { data: signes }, { data: prog }, { data: elections }] = await Promise.all([
    admin.from("sessions").select("id, intitule, date_debut, date_fin, lieu, distanciel, formateur_id").in("id", ids).order("date_debut", { ascending: false }),
    admin.from("seances").select("id, session_id, date, debut, fin, cloturee_le, formateur_id").in("session_id", ids).order("date").order("debut"),
    admin.from("documents_session").select("id, session_id, titre").eq("type", "partage").in("session_id", ids).order("created_at"),
    admin.from("session_cours").select("session_id, cours(id, titre, description, publie, lecons(id, titre, type, ordre, duree_minutes))").in("session_id", ids),
    admin.from("emargements").select("seance_id, confirme_le").eq(apprenant ? "apprenant_id" : "formateur_id", a.id).is("annule_le", null),
    apprenant ? admin.from("progression").select("lecon_id, termine_le, temps_secondes, score").eq("apprenant_id", a.id) : Promise.resolve({ data: [] as { lecon_id: string; termine_le: string | null; temps_secondes: number; score: number | null }[] }),
    admin.from("elections_delegues").select("session_id, statut, resultat").neq("statut", "annulee").in("session_id", ids).order("created_at", { ascending: false }),
  ]);
  if (apprenant) {
    // relevé de connexion : une ligne par demi-heure suffit
    const { data: recente } = await admin.from("connexions_espace").select("id").eq("apprenant_id", a.id).gt("quand", new Date(new Date().getTime() - 30 * 60_000).toISOString()).limit(1);
    if (!recente?.length) await admin.from("connexions_espace").insert({ apprenant_id: a.id, ip: adresseIp(await headers()) });
  }
  const aFaire = await aFaireEnLigne(admin, a);
  const signe = new Map((signes ?? []).map((x) => [x.seance_id, Boolean(x.confirme_le)]));
  const fait = new Map((prog ?? []).map((p) => [p.lecon_id, p]));
  type C = { id: string; titre: string; description: string | null; publie: boolean; lecons: { id: string; titre: string; type: string; ordre: number; duree_minutes: number }[] };

  return (
    <>
      <div><div className="surtitre">Proprev Formation · {apprenant ? "espace apprenant" : "espace formateur"}</div><h1>Bonjour {nomComplet(a)}</h1></div>
      {aFaire.length > 0 && <section className="panneau"><h2>À faire ({aFaire.length})</h2><table><tbody>{aFaire.map((x) => <tr key={x.href}><td>{x.titre}</td><td><Link className="bouton principal" href={x.href}>{x.signer ? "Lire et signer" : "Remplir"}</Link></td></tr>)}</tbody></table></section>}
      {!sessions?.length && <p className="message alerte">Vous n&apos;êtes inscrit à aucune session pour le moment.</p>}
      {(sessions ?? []).map((s) => {
        const mesSeances = (seances ?? []).filter((x) => x.session_id === s.id && (apprenant || (x.formateur_id ?? s.formateur_id) === a.id)) as Seance[];
        const cours = (sc ?? []).filter((x) => x.session_id === s.id).map((x) => x.cours as unknown as C).filter((c) => c.publie);
        const documents = (docs ?? []).filter((d) => d.session_id === s.id);
        const election = elections?.find((x) => x.session_id === s.id);
        return (
          <section key={s.id} className="panneau" style={{ display: "grid", gap: 16 }}>
            <div><h2>{s.intitule}</h2><p className="discret">{dateFr(s.date_debut)} au {dateFr(s.date_fin)} · {s.distanciel ? "à distance" : s.lieu ?? "lieu à confirmer"}</p></div>
            {election && <p className={`message ${election.resultat ? "ok" : "alerte"}`}>{election.resultat ? phraseResultat(election.resultat as Resultat) : election.statut === "vote" ? "Le vote pour les délégués de votre classe est ouvert." : "Votre classe élit ses délégués."}{apprenant && <> <Link href={`/espace/${jeton}/delegues`}>{election.resultat ? "Voir" : election.statut === "vote" ? "Voter" : "Me présenter ou voir les dates"}</Link></>}</p>}
            {mesSeances.length > 0 && <div>
              <h3>{apprenant ? "Mes présences" : "Mes séances"}</h3>
              <table><tbody>{mesSeances.map((x) => {
                const etat = etatSeance(x);
                return (
                  <tr key={x.id}>
                    <td>{dateFr(x.date)}<br /><span className="discret">{horaire(x)}</span></td>
                    <td>{signe.has(x.id) ? apprenant && !signe.get(x.id) ? <span className="pastille">{etat === "close" ? "signé, présence non confirmée" : "signé, à confirmer par le formateur"}</span> : <span className="pastille ok">{apprenant ? "présent" : "signé"}</span> : etat === "ouverte" ? <Link className="bouton principal" href={`/espace/${jeton}/signer/${x.id}`}>Signer</Link> : <span className="pastille">{etat === "a_venir" ? "à venir" : "pas signé"}</span>}</td>
                    {!apprenant && <td><Link className="bouton petit" href={`/espace/${jeton}/seance/${x.id}`}>Confirmer les présents</Link><br /><span className="discret">{LIBELLES_ETAT[etat]}</span></td>}
                  </tr>
                );
              })}</tbody></table>
            </div>}
            {cours.map((c) => {
              const lecons = [...c.lecons].sort((x, y) => x.ordre - y.ordre);
              const finies = lecons.filter((l) => fait.get(l.id)?.termine_le).length;
              return (
                <div key={c.id} style={{ display: "grid", gap: 8 }}>
                  <h3>{c.titre}</h3>
                  {c.description && <p>{c.description}</p>}
                  {apprenant && lecons.length > 0 && <>
                    <div className="jauge" role="progressbar" aria-label={`Avancement : ${c.titre}`} aria-valuenow={finies} aria-valuemin={0} aria-valuemax={lecons.length}><i style={{ width: `${(finies / lecons.length) * 100}%` }} /></div>
                    <p className="discret">{finies} leçon(s) sur {lecons.length} · durée moyenne prévue : {duree(lecons.reduce((t, l) => t + l.duree_minutes * 60, 0))}</p>
                  </>}
                  <table><tbody>{lecons.map((l) => {
                    const p = fait.get(l.id);
                    return <tr key={l.id}><td><Link href={`/espace/${jeton}/lecon/${l.id}`}>{l.titre}</Link><br /><span className="discret">{TYPES_LECON[l.type]} · environ {l.duree_minutes} min</span></td>
                      <td>{p?.termine_le ? <span className="pastille ok">terminé{p.score != null && ` · ${p.score} %`}</span> : p ? <span className="pastille warn">commencé</span> : null}</td></tr>;
                  })}</tbody></table>
                </div>
              );
            })}
            {documents.length > 0 && <div><h3>Documents</h3><ul>{documents.map((d) => <li key={d.id}><a href={`/espace/${jeton}/document/${d.id}`} target="_blank" rel="noreferrer">{d.titre}</a></li>)}</ul></div>}
          </section>
        );
      })}
      <p className="barre">{!apprenant && <Link className="bouton" href={`/espace/${jeton}/signaler`}>Signaler une difficulté</Link>}<Link className="bouton" href="/parler">À qui parler ?</Link></p>
      <p className="discret">Besoin d&apos;aide, technique ou sur le contenu ? Écrivez à <a href="mailto:proprevformation@gmail.com">proprevformation@gmail.com</a>. Vos présences et votre activité en ligne sont enregistrées pour prouver votre formation au financeur. Ce lien vous est personnel : ne le partagez pas.</p>
    </>
  );
}
