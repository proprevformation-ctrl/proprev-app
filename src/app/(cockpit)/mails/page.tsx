import { supabaseServeur } from "@/lib/supabase/server";
import { dateHeureFr } from "@/lib/format";
import { annulerMail, relancerMail } from "./actions";
import FormMail from "./FormMail";

const ETATS: Record<string, [string, string]> = {
  programme: ["programmé", "info"], envoi: ["en cours d'envoi", "warn"], envoye: ["envoyé", "ok"], erreur: ["erreur", "crit"], annule: ["annulé", ""],
};

export default async function Mails({ searchParams }: PageProps<"/mails">) {
  const { dossier, entreprise } = await searchParams;
  const sb = await supabaseServeur();
  let destinataire: string | undefined;
  if (typeof entreprise === "string") {
    const { data } = await sb.from("contacts").select("email").eq("entreprise_id", entreprise).not("email", "is", null).eq("desinscrit", false);
    destinataire = (data ?? []).map((c) => c.email).join(", ") || undefined;
  }
  const { data: mails } = await sb.from("mails_programmes").select("*").order("envoyer_le", { ascending: false }).limit(200);
  return (
    <>
      <div className="entete">
        <div><div className="surtitre">Outils</div><h1>Mails programmés</h1></div>
        <p>Écrivez maintenant, choisissez la date et l&apos;heure : le mail part tout seul. Les envois sont vérifiés toutes les 5 minutes.</p>
      </div>
      <FormMail destinataire={destinataire} dossierId={typeof dossier === "string" ? dossier : undefined} entrepriseId={typeof entreprise === "string" ? entreprise : undefined} />
      <div className="tableau"><table>
        <thead><tr><th>Quand</th><th>À</th><th>Objet</th><th>État</th><th></th></tr></thead>
        <tbody>{(mails ?? []).map((x) => {
          const [l, c] = ETATS[x.statut] ?? [x.statut, ""];
          return (
            <tr key={x.id}>
              <td>{dateHeureFr(x.statut === "envoye" ? x.envoye_le : x.envoyer_le)}</td>
              <td>{x.destinataire}</td>
              <td>{x.sujet}{x.erreur && <><br /><span className="discret">{x.erreur}</span></>}</td>
              <td><span className={"pastille " + c}>{l}</span></td>
              <td>
                {x.statut === "programme" && <form action={annulerMail.bind(null, x.id)}><button className="bouton petit danger">Annuler</button></form>}
                {x.statut === "erreur" && <form action={relancerMail.bind(null, x.id)}><button className="bouton petit">Réessayer</button></form>}
              </td>
            </tr>
          );
        })}</tbody>
      </table></div>
      {!mails?.length && <p className="vide">Aucun mail pour l&apos;instant.</p>}
    </>
  );
}
