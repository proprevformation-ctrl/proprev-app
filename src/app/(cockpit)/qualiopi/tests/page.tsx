import Link from "next/link";
import FormEtat from "@/components/FormEtat";
import { MODELES } from "@/data/qualiopi";
import { dateFr } from "@/lib/format";
import { emailValide } from "@/lib/qualiopi/contenu";
import { nomApprenant } from "@/lib/qualiopi/suivi";
import { lireTests, type LigneTest } from "@/lib/qualiopi/tests";
import { garde } from "../garde";
import { envoyerTests } from "./actions";

function Etat({ l }: { l: LigneTest }) {
  const { doc, recu } = l, p = doc?.participants_qualiopi.find((x) => x.role === "apprenant");
  if (!doc) return recu ? <span className="pastille ok">déjà reçu hors du Cockpit</span> : <span className="pastille">pas envoyé</span>;
  const [t, c] = doc.erreur ? ["à corriger", "crit"] : p?.recu_le ? doc.statut === "archive" ? ["répondu, lu et rangé", "ok"] : ["répondu, à lire", "warn"] : p?.envoye_le ? [`envoyé le ${dateFr(p.envoye_le)}`, "info"] : doc.statut === "programme" ? ["part bientôt", "info"] : ["à préparer", "warn"];
  return <Link href={`/qualiopi/${doc.id}`} title={doc.erreur ?? undefined}><span className={`pastille ${c}`}>{t}</span></Link>;
}

export default async function Tests() {
  const groupes = await lireTests(await garde()), tous = groupes.flatMap((g) => g.lignes), repondu = (l: LigneTest) => !!l.doc?.participants_qualiopi.some((p) => p.role === "apprenant" && p.recu_le);
  return (
    <>
      <div className="entete"><div><div className="surtitre"><Link href="/qualiopi">Documents Qualiopi</Link></div><h1>Tests de positionnement</h1><p>Chaque personne reçoit par mail un lien vers le test de sa formation : dix minutes, sur téléphone ou ordinateur, rien à imprimer. La réponse se range ici avec sa vraie date.</p></div></div>
      <div className="kpis">
        <div className="kpi ok"><b>{tous.filter(repondu).length}</b><span>ont répondu en ligne</span></div>
        <div className="kpi"><b>{tous.filter((l) => l.doc && !repondu(l)).length}</b><span>envoyés ou prêts, réponse attendue</span></div>
        <div className="kpi"><b>{tous.filter((l) => !l.doc && l.recu).length}</b><span>déjà reçus hors du Cockpit</span></div>
        <div className={"kpi " + (tous.some((l) => !l.doc && !l.recu) ? "warn" : "ok")}><b>{tous.filter((l) => !l.doc && !l.recu).length}</b><span>pas encore envoyés</span></div>
      </div>
      {groupes.map(({ s, test, lignes }) => {
        const tableau = (
            <div className="tableau plein"><table><thead><tr><th>Personne</th><th>Test</th><th>Résultat</th></tr></thead><tbody>{lignes.map((l) => { const mail = emailValide(l.a.email); return (
            <tr key={l.a.id}><td>{test && !l.doc ? <label className="coche"><input type="checkbox" name="personne" value={l.a.id} defaultChecked={mail && !l.recu} /> <b>{nomApprenant(l.a)}</b></label> : <b>{nomApprenant(l.a)}</b>}
              {mail ? <span className="discret" style={{ display: "block" }}>{l.a.email}</span> : <input name={`email.${l.a.id}`} type="email" placeholder="E-mail à compléter" aria-label={`E-mail de ${nomApprenant(l.a)}`} />}</td>
              <td><Etat l={l} /></td>
              <td>{l.resultat ? <>{l.resultat.bonnes} sur {l.resultat.total}{l.resultat.themes.length > 0 && <span className="discret" style={{ display: "block" }}>À renforcer : {l.resultat.themes.join(", ")}</span>}</> : "—"}</td></tr>
            ); })}</tbody></table></div>
        );
        return <section key={s.id} className="panneau">
          <h2><Link href={`/sessions/${s.id}`}>{s.intitule}</Link> ({lignes.length})</h2>
          <p className="discret" style={{ marginBottom: 12 }}>{test ? MODELES[test].nom : "Aucun test prêt pour cette formation."}</p>
          {test && lignes.some((l) => !l.doc) ? <FormEtat action={envoyerTests.bind(null, s.id)} bouton="Envoyer le test aux personnes cochées" principal garder version={lignes.map((l) => `${l.a.id}${l.a.email}${l.doc?.id}${l.doc?.statut}`).join()}>{tableau}</FormEtat> : tableau}
        </section>;
      })}
      {!groupes.length && <p className="vide">Aucune session en cours ou à venir avec des inscrits.</p>}
      <p className="discret">Le résultat sert à adapter la formation, jamais à refuser quelqu&apos;un. Un rappel part tous les 3 jours, quatre fois au plus.</p>
    </>
  );
}
