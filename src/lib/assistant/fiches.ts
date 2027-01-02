import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { STATUTS_DOSSIER, STATUTS_TACHE, TYPES_DOSSIER } from "@/lib/format";
import { masquer, ressemblance } from "./ressemblance";

/**
 * Ce que l'assistant de la direction peut lire dans le Cockpit.
 * Jamais les contrats d'alternance ni les salariés PDC : ils portent le numéro de sécurité sociale et le handicap.
 */
const SESSION = "id, intitule, date_debut, date_fin, lieu";
const DOSSIER = "id, reference, type, statut, financeur, numero_financeur, date_depot, date_debut, date_fin, montant_demande, montant_accorde, notes";
type Genre = "apprenant" | "entreprise" | "formateur" | "candidature" | "contact" | "session";
const GENRES: Record<Genre, { table: string; colonnes: string }> = {
  apprenant: { table: "apprenants", colonnes: `id, nom, prenom, email, telephone, etat_dossier, pieces_manquantes, created_at, entreprises(id, nom, opco, siret), session_apprenants(sessions(${SESSION})), dossier_apprenants(dossiers(${DOSSIER}))` },
  entreprise: { table: "entreprises", colonnes: `id, nom, siret, opco, effectif, dirigeant, activite, apporteur, compte_opco, adresse, notes, contacts(nom, fonction, email, telephone), affaires(titre, etape, montant, prochaine_action, prochaine_date), apprenants(id, nom, prenom, etat_dossier, pieces_manquantes), dossiers(${DOSSIER})` },
  formateur: { table: "formateurs", colonnes: "id, nom, email, telephone, statut, siret, nda, tarif_jour, specialites" },
  candidature: { table: "candidatures", colonnes: "id, type, nom, email, telephone, ville, societe, siret, sujets, experience, message, statut, notes, created_at" },
  contact: { table: "contacts", colonnes: "id, nom, fonction, email, telephone, entreprises(id, nom)" },
  session: { table: "sessions", colonnes: `${SESSION}, distanciel, formateurs(nom), session_apprenants(apprenants(id, nom, prenom, email, telephone, etat_dossier, pieces_manquantes, entreprises(nom)))` },
};
const LIENS: Partial<Record<Genre, string>> = { entreprise: "/entreprises/", session: "/sessions/" };

type Ligne = Record<string, unknown> & { id: string };
const NOMS = ["nom", "prenom", "email", "telephone", "siret", "societe", "intitule"] as const;

/** Les noms de la base, en clair, à la place des codes ; les notes sans numéro sensible. */
function lisible(v: unknown, cle = ""): unknown {
  if (Array.isArray(v)) return v.map((x) => lisible(x, cle));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null && !(Array.isArray(x) && !x.length)).map(([k, x]) => [k, lisible(x, (v as { reference?: unknown }).reference !== undefined ? `dossier.${k}` : k)]));
  if (typeof v !== "string") return v;
  if (cle === "dossier.type") return TYPES_DOSSIER[v] ?? v;
  if (cle === "dossier.statut") return STATUTS_DOSSIER[v] ?? v;
  // un identifiant, un SIRET ou un téléphone n'est pas une note
  return /^(id|siret|nda|telephone|numero_financeur)$|\.numero_financeur$|\.id$/.test(cle) ? v : masquer(v);
}

/** PostgREST s'arrête à 1 000 lignes : on lit la suite. */
async function toutLire(sb: SupabaseClient, table: string, colonnes: string) {
  const lignes: Ligne[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await sb.from(table).select(colonnes).order("id").range(de, de + 999);
    if (error) throw new Error(`${table} : ${error.message}`);
    lignes.push(...(data as unknown as Ligne[]));
    if (data.length < 1000) return lignes;
  }
}

/** Fiches dont le nom, le mail, le téléphone ou le SIRET ressemble à la recherche, de la plus proche à la moins proche. */
export async function chercherFiches(sb: SupabaseClient, recherche: string, n = 8) {
  const chiffres = recherche.replace(/\D/g, "");
  const trouves: { genre: Genre; id: string; note: number }[] = [];
  await Promise.all((Object.keys(GENRES) as Genre[]).map(async (genre) => {
    const colonnes = NOMS.filter((c) => new RegExp(`(^|, )${c}(,|$)`).test(GENRES[genre].colonnes.replace(/\w+\((?:[^()]|\([^()]*\))*\)/g, "")));
    for (const l of await toutLire(sb, GENRES[genre].table, ["id", ...colonnes].join(", "))) {
      const numero = chiffres.length >= 9 && [l.telephone, l.siret].some((x) => typeof x === "string" && x.replace(/\D/g, "").endsWith(chiffres.slice(-9)));
      const mail = typeof l.email === "string" && l.email.length > 5 && recherche.toLowerCase().includes(l.email.toLowerCase());
      const note = numero || mail ? 1 : ressemblance(recherche, colonnes.filter((c) => c !== "telephone").map((c) => l[c] ?? "").join(" "));
      if (note >= 0.5) trouves.push({ genre, id: l.id, note });
    }
  }));
  trouves.sort((a, b) => b.note - a.note);
  return Promise.all(trouves.slice(0, n).map(async ({ genre, id, note }) => ({ genre, ressemblance: Math.round(note * 100) / 100, ...(await lireFiche(sb, genre, id)) })));
}

async function lireFiche(sb: SupabaseClient, genre: Genre, id: string) {
  const { data, error } = await sb.from(GENRES[genre].table).select(GENRES[genre].colonnes).eq("id", id).maybeSingle();
  if (error) throw new Error(`${genre} : ${error.message}`);
  return { lien: LIENS[genre] ? `${LIENS[genre]}${id}` : null, fiche: lisible(data) };
}

/** Listes courtes, pour « combien », « lesquels », « qu'est-ce qui reste à faire ». */
const LISTES: Record<string, { table: string; colonnes: string; ordre: string }> = {
  sessions: { table: "sessions", colonnes: `${SESSION}, formateurs(nom), session_apprenants(count)`, ordre: "date_debut" },
  apprenants: { table: "apprenants", colonnes: "id, nom, prenom, etat_dossier, pieces_manquantes, entreprises(nom), session_apprenants(sessions(intitule, date_debut))", ordre: "nom" },
  dossiers: { table: "dossiers", colonnes: `${DOSSIER.replace(", notes", "")}, entreprises(nom), dossier_apprenants(apprenants(nom, prenom))`, ordre: "date_debut" },
  taches: { table: "taches", colonnes: "id, titre, statut, priorite, echeance, entreprises(nom), profils!taches_responsable_fkey(nom)", ordre: "echeance" },
  factures: { table: "factures", colonnes: "id, numero, date_facture, payeur, montant_ht, canal, statut, echeance, dossiers(reference)", ordre: "date_facture" },
};
export const NOMS_LISTES = Object.keys(LISTES);

export async function lireListe(sb: SupabaseClient, nom: string) {
  const l = LISTES[nom];
  const { data, error, count } = await sb.from(l.table).select(l.colonnes, { count: "exact" }).order(l.ordre, { ascending: l.ordre === "nom", nullsFirst: false }).limit(1000);
  if (error) throw new Error(`${nom} : ${error.message}`);
  const lignes = nom === "taches" ? (data as unknown as { statut: string }[]).map((t) => ({ ...t, statut: STATUTS_TACHE[t.statut] ?? t.statut })) : data;
  return { total: count, lignes: lisible(lignes) };
}
