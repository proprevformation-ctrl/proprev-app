import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Reseau } from "@/data/communication";
import { aujourdhuiParis } from "@/lib/dates";
import { lundiProchain, preparerSemaine } from "./agents";
import { bufferBranche, choisirCanal, etatPost, listerCanaux, publier, type Canaux } from "./buffer";
import { bloque, controlerPost } from "./controles";

export async function lireReglage<T>(sb: SupabaseClient, cle: string, defaut: T): Promise<T> {
  const { data } = await sb.from("reglages").select("valeur").eq("cle", cle).maybeSingle();
  return (data?.valeur as T) ?? defaut;
}

/** Appelé toutes les 5 minutes : prépare les brouillons, envoie les posts validés dont l'heure est venue, confirme les envois. */
export async function passageCommunication(sb: SupabaseClient) {
  const bilan = { brouillons: 0, transmis: 0, publies: 0, erreurs: 0 };

  if (bufferBranche()) {
    const { data: prets } = await sb.from("publications").select("*").eq("statut", "valide").not("valide_par", "is", null)
      .lte("prevue_le", new Date().toISOString()).order("prevue_le").limit(6);
    if (prets?.length) {
      const [canaux, choix] = await Promise.all([listerCanaux(), lireReglage<Canaux>(sb, "canaux", {})]);
      for (const p of prets) {
        // réservation : deux passages qui se croisent ne publient pas deux fois
        const { data: pris } = await sb.from("publications").update({ statut: "envoi" }).eq("id", p.id).eq("statut", "valide").select("id, texte");
        if (!pris?.length) continue;
        try {
          const texte = pris[0].texte as string;
          if (bloque(controlerPost(texte, p.reseau as Reseau))) throw new Error("Le texte ne respecte plus les règles : relisez-le.");
          const id = await publier(choisirCanal(canaux, choix, p.reseau as Reseau), texte, p.redige_par === "ia");
          await sb.from("publications").update({ statut: "transmis", id_externe: id, erreur: null }).eq("id", p.id);
          bilan.transmis++;
        } catch (e) {
          await sb.from("publications").update({ statut: "erreur", erreur: String((e as Error).message).slice(0, 500) }).eq("id", p.id);
          bilan.erreurs++;
        }
      }
    }
    const { data: enCours } = await sb.from("publications").select("id, id_externe").eq("statut", "transmis").not("id_externe", "is", null).limit(10);
    for (const p of enCours ?? []) {
      try {
        const e = await etatPost(p.id_externe);
        if (e.status === "sent") {
          await sb.from("publications").update({ statut: "publie", publie_le: new Date().toISOString(), lien: e.externalLink }).eq("id", p.id);
          bilan.publies++;
        } else if (e.status === "error") {
          await sb.from("publications").update({ statut: "erreur", erreur: e.error?.message ?? "Refusé par le réseau." }).eq("id", p.id);
          bilan.erreurs++;
        }
      } catch (e) { console.error("Suivi du post :", (e as Error).message); }
    }
  }

  // un envoi interrompu en route : on ne sait pas s'il est parti, une personne vérifie
  await sb.from("publications").update({ statut: "erreur", erreur: "Envoi interrompu. Regardez sur la page si le post est parti avant de réessayer." })
    .eq("statut", "envoi").lt("updated_at", new Date(Date.now() - 15 * 60_000).toISOString());

  // RGPD : une demande sans suite est effacée 2 ans après le dernier échange
  const limite = new Date(); limite.setFullYear(limite.getFullYear() - 2);
  await sb.from("candidatures").delete().lt("updated_at", limite.toISOString());

  // dès le jeudi, les brouillons de la semaine suivante sont prêts à relire
  const jour = new Date(aujourdhuiParis() + "T00:00:00Z").getUTCDay() || 7;
  if (jour >= 4 && await lireReglage(sb, "agents_actifs", true)) bilan.brouillons = await preparerSemaine(sb, lundiProchain(), null);
  return bilan;
}
