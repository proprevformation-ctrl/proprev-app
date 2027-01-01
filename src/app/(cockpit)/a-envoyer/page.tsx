import Link from "next/link";
import { MODELES, remplissentOuRecoivent } from "@/data/qualiopi";
import { moi, peutEcrire } from "@/lib/auth";
import { aujourdhuiParis } from "@/lib/dates";
import { mesEnvois } from "@/lib/envois/lire";
import { clesPush } from "@/lib/envois/push";
import { dateHeureFr } from "@/lib/format";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServeur } from "@/lib/supabase/server";
import { reessayer } from "./actions";
import Alertes from "./Alertes";
import { CarteGroupe, CarteMail, Liste } from "./Cartes";

export const maxDuration = 120;

export default async function MailsAEnvoyer() {
  const m = await moi();
  if (m.role === "formateur") return <p className="message alerte">Cette page est réservée à l&apos;équipe administrative et commerciale.</p>;
  const sb = await supabaseServeur(), envois = await mesEnvois(), jour = aujourdhuiParis();
  const ids = [...new Set(envois.flatMap((e) => (e.type === "envoi" ? e.contenu.apprenants : [])))];
  const [rates, partis, gens, emargement, lancees, suites, cle] = await Promise.all([
    sb.from("mails_programmes").select("id, destinataire, sujet, erreur").eq("statut", "erreur").order("envoyer_le", { ascending: false }).limit(20),
    sb.from("mails_programmes").select("id, destinataire, sujet, envoye_le").eq("statut", "envoye").order("envoye_le", { ascending: false }).limit(5),
    ids.length ? sb.from("apprenants").select("id, nom, prenom, email, entreprises(nom)").in("id", ids) : null,
    sb.from("sessions").select("id, intitule").eq("demande_mail", true).gte("date_fin", jour).order("date_debut"),
    sb.from("sessions").select("id, intitule").eq("mails->>actif", "true").gte("date_fin", jour).order("date_debut"),
    sb.from("suites").select("dossier_id", { count: "exact", head: true }).eq("actif", true).is("terminee_le", null),
    clesPush(supabaseAdmin()).then((k) => k.publique).catch((e: Error) => { console.error("Alertes :", e.message); return null; }),
  ]);
  const personnes = new Map((gens?.data ?? []).map((a) => [a.id as string, a as unknown as { id: string; nom: string; prenom: string | null; email: string | null; entreprises: { nom: string } | null }]));
  const noms = (l: { id: string; intitule: string }[] | null) => (l?.length ? l.map((s, i) => <span key={s.id}>{i ? ", " : ""}<Link href={`/sessions/${s.id}`}>{s.intitule}</Link></span>) : "aucune pour l'instant");
  return (
    <>
      <div className="entete">
        <div><div className="surtitre">Pilotage</div><h1>Mails à envoyer</h1></div>
        <p>Chaque mail est déjà écrit. Appuyez sur « Envoyer » et il part.</p>
      </div>
      {cle && <Alertes cle={cle} />}

      <Liste>{envois.map((e) => {
        const x = { id: e.id, titre: e.titre, pourquoi: e.pourquoi, urgent: e.priorite === 1, lien: e.type === "envoi" ? { href: `/sessions/${e.contenu.session}`, label: "Voir la session" } : e.dossier_id ? { href: `/dossiers/${e.dossier_id}`, label: "Voir le dossier" } : e.entreprise_id ? { href: `/entreprises/${e.entreprise_id}`, label: "Voir l'entreprise" } : undefined };
        if (e.type === "mail") return <CarteMail key={e.id} x={x} mail={e.contenu} ia={e.redige_par === "claude"} />;
        const entreprise = remplissentOuRecoivent(MODELES[e.contenu.modele]).every((r) => r === "entreprise");
        return <CarteGroupe key={e.id} x={x} entreprise={entreprise} personnes={e.contenu.apprenants.flatMap((id) => { const a = personnes.get(id); return a ? [{ id, nom: [a.prenom, a.nom].filter(Boolean).join(" "), detail: (entreprise ? a.entreprises?.nom : a.email) ?? "" }] : []; })} />;
      })}
      {!envois.length && <p className="panneau">Rien à envoyer pour l&apos;instant. Les prochains mails arrivent ici tout prêts, le matin.</p>}</Liste>

      {!!rates.data?.length && <section className="panneau">
        <h2>Pas partis</h2>
        <div className="tableau"><table><tbody>{rates.data.map((r) => (
          <tr key={r.id}><td>{r.sujet}<br /><span className="discret">{r.destinataire}. {r.erreur}</span></td><td><form action={reessayer.bind(null, r.id)}><button className="bouton petit">Réessayer</button></form></td></tr>
        ))}</tbody></table></div>
      </section>}

      {!!partis.data?.length && <section className="panneau">
        <h2>Derniers mails partis</h2>
        <div className="tableau"><table><tbody>{partis.data.map((r) => <tr key={r.id}><td>{r.sujet}<br /><span className="discret">{r.destinataire}</span></td><td>{dateHeureFr(r.envoye_le)}</td></tr>)}</tbody></table></div>
        <p style={{ marginTop: 10 }}><Link href="/mails">Tous les mails, ou en écrire un</Link></p>
      </section>}

      {peutEcrire(m.role, "tout") && <section className="panneau">
        <h2>Ce qui part déjà tout seul</h2>
        <ul className="liste">
          <li>Le lien pour signer sa présence, à chaque demi-journée : {noms(emargement.data)}.</li>
          <li>Les mails aux candidats, à leur date, dans les sessions où ils sont lancés : {noms(lancees.data)}.</li>
          <li>Les dossiers automatiques en marche : {suites.count ?? 0}.</li>
          <li>Les mails que vous avez programmés, et les tests ou documents déjà validés.</li>
          <li>Les rappels tant qu&apos;une réponse ou une signature Qualiopi manque.</li>
        </ul>
      </section>}
    </>
  );
}
