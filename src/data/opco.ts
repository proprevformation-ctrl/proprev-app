/** Les 11 opérateurs de compétences et leur site. `espace` : adresse de l'espace en ligne, seulement si elle a été vérifiée. */
export const OPCOS: { nom: string; site: string; espace?: string }[] = [
  { nom: "AKTO", site: "https://www.akto.fr", espace: "https://monespace.akto.fr" },
  { nom: "OPCO EP", site: "https://www.opcoep.fr" },
  { nom: "OPCO Mobilités", site: "https://www.opcomobilites.fr" },
  { nom: "Constructys", site: "https://www.constructys.fr" },
  { nom: "AFDAS", site: "https://www.afdas.com" },
  { nom: "Atlas", site: "https://www.opco-atlas.fr" },
  { nom: "Uniformation", site: "https://www.uniformation.fr" },
  { nom: "OCAPIAT", site: "https://www.ocapiat.fr" },
  { nom: "OPCO 2i", site: "https://www.opco2i.fr" },
  { nom: "OPCO Commerce", site: "https://www.lopcommerce.com" },
  { nom: "OPCO Santé", site: "https://www.opco-sante.fr" },
];
/** Outil commun des OPCO : donne l'OPCO d'une entreprise à partir de son SIRET. */
export const TROUVER_OPCO = "https://www.cfadock.fr";

const simple = (t: string) => t.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
/** Retrouve l'OPCO saisi librement (« Opco Ep », « OPCO mobilites »). */
export const opco = (saisie?: string | null) => (saisie ? OPCOS.find((o) => simple(o.nom) === simple(saisie)) : undefined);
