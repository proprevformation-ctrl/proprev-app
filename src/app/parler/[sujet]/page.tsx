import Link from "next/link";
import { notFound } from "next/navigation";
import ChampsQualiopi from "@/components/ChampsQualiopi";
import { PUBLIC } from "@/data/registres";
import { champsPublics, section } from "@/lib/registres/lecture";
import { ouvertAuPublic, type Public } from "@/lib/registres/public";
import FormParler from "./FormParler";

export const metadata = { title: "À qui parler ? · Proprev Formation", robots: { index: false }, referrer: "no-referrer" as const };

export default async function Formulaire({ params }: PageProps<"/parler/[sujet]">) {
  const { sujet } = await params;
  if (!Object.hasOwn(PUBLIC, sujet)) notFound();
  const k = sujet as Public, d = PUBLIC[k], o = (await ouvertAuPublic())[k];
  return (
    <main style={{ padding: "24px 16px" }}>
      <div className="page" style={{ maxWidth: 720 }}>
        <div><div className="surtitre"><Link href="/parler">À qui parler ?</Link></div><h1>{d.titre}</h1><p>{d.pour}</p></div>
        {k === "signalement" && <p className="message erreur"><b>Danger immédiat : appelez le 17 ou le 112</b>, ou envoyez un SMS au 114.</p>}
        {k === "mediation" && <p className="message alerte">Violence, harcèlement ou discrimination ? Passez par le <Link href="/parler/signalement">signalement confidentiel</Link>, pas par la médiation.</p>}
        {!o ? <p className="message alerte">Ce formulaire n&apos;est pas encore ouvert. Parlez-en sur place à une personne de confiance de l&apos;équipe.</p> : <FormParler sujet={k}>
          {o.ecartables.length > 0 && <fieldset className="question"><legend>Qui peut lire votre demande ?</legend><div className="reponses"><label className="coche"><input type="radio" name="ecarte" value="" defaultChecked /> {o.noms.join(" et ")}</label>{o.ecartables.map((e) => <label key={e.role} className="coche"><input type="radio" name="ecarte" value={e.role} /> Pas {e.nom} : cette personne est concernée</label>)}</div></fieldset>}
          <ChampsQualiopi sections={section(champsPublics(k))} role="proprev" r={{}} />
          {d.nom ? <><label className="champDoc"><span>Votre nom *</span><input name="nom" required maxLength={160} autoComplete="name" /></label><label className="champDoc"><span>Votre e-mail *</span><input name="email" type="email" required maxLength={200} autoComplete="email" /></label></>
            : <><label className="champDoc"><span>Votre nom, si vous voulez</span><input name="nom" maxLength={160} autoComplete="name" /></label><label className="champDoc"><span>Comment vous joindre sans risque, si vous voulez</span><input name="contact" maxLength={300} /><small className="discret">Téléphone ou e-mail, et le bon moment. Sans contact, nous ne pourrons pas vous donner de suite.</small></label></>}
          <div className="invisible" aria-hidden="true"><label>Site web<input name="site_web" tabIndex={-1} autoComplete="off" /></label></div>
        </FormParler>}
        <p className="discret">{k === "reclamation" ? "Votre réclamation est lue par la direction et la gestion de Proprev Formation. Accusé de réception sous 48 heures ouvrées, réponse écrite sous 10 jours ouvrés." : `Votre demande est lue seulement par ${o?.noms.join(" et ") || "les personnes désignées"}. Les auditeurs voient un registre sans nom et sans récit.`} Vos données servent uniquement à traiter votre demande. Pour les consulter ou les corriger : administratif@proprevformation.fr. Vous pouvez aussi saisir la CNIL (cnil.fr).</p>
      </div>
    </main>
  );
}
