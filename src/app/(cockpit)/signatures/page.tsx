import { supabaseServeur } from "@/lib/supabase/server";
import { dateFr, dateHeureFr } from "@/lib/format";
import { lienSignature } from "@/lib/signature";
import { annulerSignature } from "./actions";
import FormSignature from "./FormSignature";

const ETATS: Record<string, [string, string]> = { a_venir: ["pas encore son tour", ""], en_attente: ["en attente", "warn"], signe: ["signé", "ok"], refuse: ["refusé", "crit"], expire: ["expiré", ""], annule: ["annulé", ""] };

export default async function Signatures({ searchParams }: PageProps<"/signatures">) {
  const { dossier } = await searchParams;
  const sb = await supabaseServeur();
  const { data } = await sb.from("signatures").select("*").order("created_at", { ascending: false }).limit(200);
  const liens = await Promise.all((data ?? []).map(async (s) => {
    const chemin = s.fichier_signe ?? s.fichier_original;
    const { data: u } = await sb.storage.from("documents").createSignedUrl(chemin, 3600);
    return u?.signedUrl ?? null;
  }));
  return (
    <>
      <div className="entete">
        <div><div className="surtitre">Outils</div><h1>Signature électronique</h1></div>
        <p>Gratuit et intégré : le signataire reçoit un lien par mail, lit le PDF, coche son accord et trace sa signature. Le PDF signé garde une page de preuve (date, heure, adresse IP, empreinte du document).</p>
      </div>
      <FormSignature dossierId={typeof dossier === "string" ? dossier : undefined} />
      <div className="tableau"><table>
        <thead><tr><th>Document</th><th>Signataire</th><th>Envoyé</th><th>État</th><th></th></tr></thead>
        <tbody>{(data ?? []).map((s, i) => {
          const expire = s.statut === "en_attente" && new Date(s.expire_le) < new Date();
          const [l, c] = expire ? ["expiré", ""] : ETATS[s.statut] ?? [s.statut, ""];
          return (
            <tr key={s.id}>
              <td><b>{s.titre}</b>{liens[i] && <><br /><a href={liens[i]!} target="_blank" rel="noopener">{s.fichier_signe ? "Télécharger le PDF signé" : "Voir le PDF envoyé"}</a></>}</td>
              <td>{s.signataire_nom}<br /><span className="discret">{s.signataire_email}</span></td>
              <td>{dateFr(s.created_at)}</td>
              <td><span className={"pastille " + c}>{l}</span>{s.signe_le && <><br /><span className="discret">{dateHeureFr(s.signe_le)}</span></>}</td>
              <td>{s.statut === "en_attente" && !expire && <>
                <details><summary className="discret">Lien</summary><input readOnly value={lienSignature(s.jeton)} /></details>
                <form action={annulerSignature.bind(null, s.id)}><button className="bouton petit danger">Annuler</button></form>
              </>}</td>
            </tr>
          );
        })}</tbody>
      </table></div>
      {!data?.length && <p className="vide">Aucune demande de signature.</p>}
    </>
  );
}
