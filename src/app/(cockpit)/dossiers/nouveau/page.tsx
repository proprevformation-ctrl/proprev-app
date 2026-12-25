import Link from "next/link";
import Alternants from "@/components/Alternants";
import ChampsDossier from "@/components/ChampsDossier";
import FormEtat from "@/components/FormEtat";
import { OPCOS, opco } from "@/data/opco";
import { moi, peutEcrire } from "@/lib/auth";
import { TYPES_DOSSIER } from "@/lib/format";
import { supabaseServeur } from "@/lib/supabase/server";
import { creerContrats } from "../../alternance/actions";
import { creerDossier } from "../actions";
import { commencerDemande, commencerParticulier } from "../pdc/actions";

/** Rubriques prévues pour le contrat pro ; à construire avec la procédure de l'équipe. */
const CROQUIS_CONTRAT_PRO: [string, string][] = [
  ["1. Employeur", "Société, SIRET, convention collective, effectif, dirigeant qui signe, OPCO"],
  ["2. Salarié", "Identité, numéro de sécurité sociale, adresse, situation avant le contrat, dernier diplôme"],
  ["3. Tuteur", "Nom, emploi occupé, expérience"],
  ["4. Contrat", "CDI ou CDD, dates, horaires, rémunération selon l'âge et le diplôme"],
  ["5. Formation", "Titre préparé, code RNCP, heures, calendrier, lieu"],
  ["6. Documents", "Cerfa du contrat pro, convention de formation et programme, créés avec ces informations"],
  ["7. Signature et dépôt", "Signature en ligne, dépôt à l'OPCO, puis tâches de suivi"],
];

export default async function NouveauDossier({ searchParams }: PageProps<"/dossiers/nouveau">) {
  const p = await searchParams, m = await moi(), complet = peutEcrire(m.role, "tout");
  const entreprise = typeof p.entreprise === "string" ? p.entreprise : "", type = typeof p.type === "string" && complet ? p.type : "";
  const vers = (t: string) => `/dossiers/nouveau?${new URLSearchParams({ type: t, ...(entreprise ? { entreprise } : {}) })}`;
  const retour = <Link className="bouton" href={`/dossiers/nouveau${entreprise ? `?entreprise=${entreprise}` : ""}`}>Changer de type</Link>;
  const sb = await supabaseServeur();

  if (type === "pdc") {
    const [{ data: entreprises }, { data: formations }] = await Promise.all([
      sb.from("entreprises").select("id, nom").order("nom").limit(1000),
      sb.from("formations").select("intitule").order("intitule").limit(1000),
    ]);
    return (
      <>
        <div className="entete"><div><div className="surtitre">Nouveau dossier</div><h1>PDC (plan de développement de compétences)</h1><p>Donnez la société et la formation. Le Cockpit remplit ce qu&apos;il sait déjà, puis vous complétez et vous sortez la convention.</p></div>{retour}</div>
        <section className="panneau">
          <FormEtat action={commencerDemande} bouton="Commencer la demande" principal>
            <label className="plein">Société déjà dans le Cockpit
              <select name="entreprise_id" defaultValue={entreprise}><option value="">Nouvelle société</option>{(entreprises ?? []).map((e) => <option key={e.id} value={e.id}>{e.nom}</option>)}</select>
            </label>
            <label>Nouvelle société : son SIRET<input name="siret" inputMode="numeric" maxLength={18} /><small className="discret">Le nom, l&apos;adresse et le dirigeant viennent de l&apos;annuaire officiel.</small></label>
            <label>Nouvelle société : son nom, si vous n&apos;avez pas le SIRET<input name="nom" maxLength={200} /></label>
            <label className="plein">Qui paie ?<select name="payeur" defaultValue="opco"><option value="opco">L&apos;OPCO de la société</option><option value="entreprise">La société elle-même, sans OPCO</option></select></label>
            <label className="plein">Formation demandée (une seule par demande)<input name="formation" list="formations" maxLength={200} /><small className="discret">Ses objectifs et son programme viennent de « Formations et programmes ».</small></label>
            <datalist id="formations">{(formations ?? []).map((x) => <option key={x.intitule} value={x.intitule} />)}</datalist>
          </FormEtat>
        </section>
      </>
    );
  }

  if (type === "particulier") {
    const { data: formations } = await sb.from("formations").select("intitule").order("intitule").limit(1000);
    return (
      <>
        <div className="entete"><div><div className="surtitre">Nouveau dossier</div><h1>Particulier</h1><p>La personne paie elle-même. Le Cockpit prépare son contrat de formation, avec le délai de rétractation.</p></div>{retour}</div>
        <section className="panneau">
          <FormEtat action={commencerParticulier} bouton="Commencer le contrat" principal garder>
            <label>Nom *<input name="nom" required maxLength={200} /></label>
            <label>Prénom *<input name="prenom" required maxLength={200} /></label>
            <label className="plein">E-mail<input name="courriel" type="email" maxLength={200} /><small className="discret">Pour signer le contrat et recevoir la convocation, puis l&apos;attestation.</small></label>
            <label className="plein">Formation *<input name="formation" list="formations" required maxLength={200} /><small className="discret">Ses objectifs et son programme viennent de « Formations et programmes ».</small></label>
            <datalist id="formations">{(formations ?? []).map((x) => <option key={x.intitule} value={x.intitule} />)}</datalist>
          </FormEtat>
        </section>
      </>
    );
  }

  if (type === "alternance") {
    const [{ data: entreprises }, { data: organismes }, { data: formations }] = await Promise.all([
      sb.from("entreprises").select("id, nom, siret, opco").order("nom").limit(1000),
      sb.from("organismes").select("id, nom").order("nom"),
      sb.from("formations").select("intitule").order("intitule").limit(1000),
    ]);
    const choisie = entreprises?.find((e) => e.id === entreprise);
    return (
      <>
        <div className="entete"><div><div className="surtitre">Nouveau dossier</div><h1>Contrat d&apos;apprentissage</h1><p>Une société, une formation, et tous les alternants qu&apos;elle embauche. Vous ne saisissez l&apos;employeur et la formation qu&apos;une fois.</p></div>{retour}</div>
        <section className="panneau">
          <FormEtat action={creerContrats} bouton="Commencer la demande" principal>
            <label>Société *<input name="entreprise" list="entreprises" required defaultValue={choisie?.nom} /></label>
            <datalist id="entreprises">{(entreprises ?? []).map((e) => <option key={e.id} value={e.nom} />)}</datalist>
            <label>SIRET (remplit l&apos;adresse et le code APE tout seul)<input name="siret" inputMode="numeric" maxLength={18} defaultValue={choisie?.siret ?? ""} /></label>
            <label>OPCO de la société<select name="opco" defaultValue={opco(choisie?.opco)?.nom ?? ""}><option value="">À préciser</option>{OPCOS.map((o) => <option key={o.nom}>{o.nom}</option>)}</select></label>
            <label>Organisme<select name="organisme_id" defaultValue={organismes?.find((o) => /proprev/i.test(o.nom))?.id ?? ""}>{(organismes ?? []).map((o) => <option key={o.id} value={o.id}>{o.nom}</option>)}</select></label>
            <label className="plein">Formation *<input name="formation" list="formations" required /><small className="discret">Si elle a déjà servi à un contrat, son code RNCP, ses heures et son prix sont repris.</small></label>
            <datalist id="formations">{(formations ?? []).map((x) => <option key={x.intitule} value={x.intitule} />)}</datalist>
            <label>Début du contrat *<input name="debut" type="date" required /></label>
            <label>Fin du contrat *<input name="fin" type="date" required /></label>
            <Alternants />
          </FormEtat>
        </section>
      </>
    );
  }

  if (type === "contrat_pro") return (
    <>
      <div className="entete"><div><div className="surtitre">Nouveau dossier</div><h1>Contrat pro (contrat de professionnalisation)</h1></div>{retour}</div>
      <p className="message alerte"><b>Croquis.</b> Voici les rubriques prévues. Elles seront construites avec votre procédure. En attendant, créez un dossier simple pour le suivre.</p>
      <section className="panneau"><h2>Ce que la demande contiendra</h2><table><tbody>{CROQUIS_CONTRAT_PRO.map(([t, d]) => <tr key={t}><td><b>{t}</b></td><td>{d}</td></tr>)}</tbody></table></section>
      <p><Link className="bouton principal" href={vers("simple_pro")}>Créer un dossier simple</Link></p>
    </>
  );

  if (type === "autre" || type === "simple_pro") {
    const [{ data: entreprises }, { data: organismes }, { data: formations }, { data: sessions }] = await Promise.all([
      sb.from("entreprises").select("id, nom").order("nom").limit(1000),
      sb.from("organismes").select("id, nom").order("nom"),
      sb.from("formations").select("intitule").order("intitule").limit(1000),
      sb.from("sessions").select("id, intitule").order("date_debut", { ascending: false }).limit(1000),
    ]);
    return (
      <>
        <div className="entete"><div><div className="surtitre">Nouveau dossier</div><h1>{type === "autre" ? "Autre financement" : TYPES_DOSSIER.contrat_pro}</h1></div>{retour}</div>
        <form action={creerDossier} className="panneau form">
          <ChampsDossier d={{ entreprise_id: entreprise, type: type === "autre" ? "cpf" : "contrat_pro" }} entreprises={entreprises ?? []} organismes={organismes ?? []} formations={formations ?? []} sessions={sessions ?? []} />
          <div className="plein"><button className="bouton principal">Créer le dossier</button></div>
        </form>
      </>
    );
  }

  return (
    <>
      <div className="entete"><div><div className="surtitre">Dossiers et financements</div><h1>Nouveau dossier</h1><p>Quel type de demande voulez-vous préparer ?</p></div></div>
      {complet ? <>
        <nav className="choixDossier" aria-label="Type de demande">
          <Link className="panneau fiche t-pdc" href={vers("pdc")}><h2>PDC</h2><b>(plan de développement de compétences)</b><span className="discret">Former des salariés. Vous remplissez la demande et la convention sort toute faite.</span></Link>
          <Link className="panneau fiche t-alternance" href={vers("alternance")}><h2>Contrat d&apos;apprentissage</h2><b>(alternance au CFA)</b><span className="discret">Un ou plusieurs alternants pour une société. Questionnaires, Cerfa, convention, signatures et échéancier.</span></Link>
          <Link className="panneau fiche t-contrat_pro" href={vers("contrat_pro")}><h2>Contrat pro</h2><b>(contrat de professionnalisation)</b><span className="discret">Croquis : la demande complète sera construite avec votre procédure.</span></Link>
          <Link className="panneau fiche t-autofinancement" href={vers("particulier")}><h2>Particulier</h2><b>(la personne paie elle-même)</b><span className="discret">Contrat de formation avec délai de rétractation, signé en ligne.</span></Link>
        </nav>
        <p className="discret">CPF, POEI, AGEFICE ou FAF : <Link href={vers("autre")}>créer un autre dossier</Link>.</p>
      </> : <p className="message alerte">La création des dossiers est réservée à la direction et à la gestion.</p>}
    </>
  );
}
