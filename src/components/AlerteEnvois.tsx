import Link from "next/link";
import { moi } from "@/lib/auth";
import { mesEnvois } from "@/lib/envois/lire";

/** En haut de l'accueil : ce qui attend un clic pour partir. */
export default async function AlerteEnvois() {
  if ((await moi()).role === "formateur") return null;
  const l = await mesEnvois();
  if (!l.length) return null;
  return (
    <div className="message alerte alertes" role="status">
      <p><b>{l.length > 1 ? `${l.length} mails à envoyer` : "1 mail à envoyer"}</b><br />{l.slice(0, 3).map((e) => e.titre).join(" · ")}{l.length > 3 ? " · …" : ""}</p>
      <Link className="bouton principal" href="/a-envoyer">Voir et envoyer</Link>
    </div>
  );
}
