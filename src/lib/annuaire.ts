import "server-only";
import { z } from "zod";

/**
 * Annuaire officiel des entreprises (recherche-entreprises.api.gouv.fr) : gratuit, sans clé, 7 appels par seconde.
 * Les entreprises qui s'opposent à la prospection sont écartées de la recherche de prospects.
 */
const Etablissement = z.object({
  siret: z.string(), adresse: z.string().nullish(), libelle_commune: z.string().nullish(), code_postal: z.string().nullish(),
  liste_idcc: z.array(z.string()).nullish(), activite_principale: z.string().nullish(),
});
const Reponse = z.object({
  total_results: z.number(),
  results: z.array(z.object({
    siren: z.string(), nom_complet: z.string(), activite_principale: z.string().nullish(), opposition_diffusion_commerciale: z.boolean().nullish(),
    siege: Etablissement.nullish(), matching_etablissements: z.array(Etablissement).nullish(),
    dirigeants: z.array(z.object({ nom: z.string().nullish(), prenoms: z.string().nullish(), denomination: z.string().nullish(), qualite: z.string().nullish() })).nullish(),
  })),
});
export type Fiche = { siret: string; nom: string; adresse: string | null; ville: string | null; activite: string | null; idcc: string | null; dirigeant: string | null };

async function appeler(parametres: Record<string, string>) {
  const r = await fetch(`https://recherche-entreprises.api.gouv.fr/search?${new URLSearchParams(parametres)}`, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new Error(`annuaire : ${r.status}`);
  return Reponse.parse(await r.json());
}
type Resultat = z.infer<typeof Reponse>["results"][number];
function fiche(r: Resultat, e: z.infer<typeof Etablissement>): Fiche {
  const d = r.dirigeants?.[0];
  return {
    siret: e.siret, nom: r.nom_complet, adresse: e.adresse ?? null, ville: [e.code_postal, e.libelle_commune].filter(Boolean).join(" ") || null,
    activite: e.activite_principale ?? r.activite_principale ?? null, idcc: e.liste_idcc?.join(", ") || null,
    dirigeant: d ? d.denomination ?? ([d.prenoms?.split(" ")[0], d.nom].filter(Boolean).join(" ") || null) : null,
  };
}

export async function chercherProspects(c: { naf: string[]; departement: string; taille: string; page: number }) {
  const rep = await appeler({ activite_principale: c.naf.join(","), departement: c.departement, tranche_effectif_salarie: c.taille, etat_administratif: "A", page: String(c.page), per_page: "25" });
  const dansLeDepartement = (e?: z.infer<typeof Etablissement> | null) => Boolean(e?.code_postal?.startsWith(c.departement.replace(/^2[AB]$/, "20")));
  const fiches = rep.results.filter((r) => !r.opposition_diffusion_commerciale).flatMap((r) => {
    // le siège peut être ailleurs : on garde l'établissement du département demandé
    const e = dansLeDepartement(r.siege) ? r.siege : r.matching_etablissements?.find(dansLeDepartement) ?? r.siege;
    return e ? [fiche(r, e)] : [];
  });
  return { total: rep.total_results, fiches };
}

export async function chercherSiret(siret: string): Promise<Fiche | null> {
  const rep = await appeler({ q: siret, per_page: "1" });
  const r = rep.results[0];
  const e = r && [r.siege, ...(r.matching_etablissements ?? [])].find((x) => x?.siret === siret);
  return e ? fiche(r, e) : null;
}
