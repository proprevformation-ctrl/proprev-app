import "server-only";
import { CHAMPS_CFA, type Donnees } from "@/data/alternance";
import { chercherSiret } from "../annuaire";
import { decouperAdresse, lireCfa, type Organisme } from "../alternance/dossier";
import type { Salarie } from "./regles";

export type Demande = {
  id: string; dossier_id: string; donnees: Donnees; updated_at: string;
  dossiers: { id: string; statut: string; financeur: string | null; numero_financeur: string | null; date_depot: string | null; entreprise_id: string | null; organismes: (Organisme & { qualiopi: string | null }) | null };
  salaries_pdc: (Salarie & { apprenant_id: string; created_at: string; updated_at: string })[];
};
export const COLONNES_PDC = "*, dossiers!inner(id, statut, financeur, numero_financeur, date_depot, entreprise_id, organismes(id, nom, siret, nda, uai, qualiopi, adresse, cfa)), salaries_pdc(id, apprenant_id, donnees, created_at, updated_at)";

const POUR_CONVENTION = ["denomination", "siret", "nda", "region", "voie", "cp", "commune", "representant_nom", "representant_qualite"];
/** Identité de l'organisme : la même fiche que pour l'alternance, sans ce qui ne concerne que le CFA. */
export function lireOrganisme(o: Organisme | null): { organisme: Donnees; manques: string[] } {
  const { cfa } = lireCfa(o);
  return { organisme: cfa, manques: CHAMPS_CFA.flatMap((b) => b.champs).filter((c) => POUR_CONVENTION.includes(c.k) && !cfa[c.k]).map((c) => c.l) };
}

type Entreprise = { nom: string; siret: string | null; effectif: number | null; idcc: string | null; opco: string | null; adresse: string | null; dirigeant: string | null; compte_opco: string | null };
/** Ce qu'on sait déjà de la société : fiche du Cockpit, contact, puis annuaire officiel. */
export async function preremplirSociete(e: Entreprise, opco: string | undefined, contact: { email: string | null; telephone: string | null } | null): Promise<Donnees> {
  const siret = e.siret?.replace(/\D/g, "") ?? "", officiel = siret.length === 14 ? await chercherSiret(siret).catch(() => null) : null;
  const idcc = (e.idcc ?? officiel?.idcc ?? "").match(/\d+/g) ?? [], a = decouperAdresse(e.adresse ?? officiel?.adresse);
  return sansVide({
    denomination: e.nom, siret, opco, effectif: e.effectif == null ? "" : String(e.effectif), idcc: idcc.length === 1 ? idcc[0] : "", naf: officiel?.activite?.replace(/\W/g, "") ?? "",
    voie: [a.numero, a.voie].filter(Boolean).join(" "), cp: a.cp, commune: a.commune, signataire_nom: e.dirigeant ?? officiel?.dirigeant ?? "",
    courriel: contact?.email, telephone: contact?.telephone, compte_ouvert: e.compte_opco === "Ouvert" ? "oui" : e.compte_opco === "À ouvrir" ? "non" : "",
  });
}
export const sansVide = (d: Record<string, string | null | undefined>) => Object.fromEntries(Object.entries(d).filter((x): x is [string, string] => !!x[1]));
