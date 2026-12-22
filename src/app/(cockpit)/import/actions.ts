"use server";
import { revalidatePath } from "next/cache";
import { moi, peutEcrire } from "@/lib/auth";
import { supabaseServeur } from "@/lib/supabase/server";
import { journaliser } from "@/lib/journal";
import { lireClasseur, lireTexte, preparer, TABLES_LUES, type Base, type Plan } from "@/lib/import";

export type EtatImport = { erreur?: string; fait?: boolean; bilan?: Plan["bilan"]; refus?: Plan["refus"]; liens?: number } | undefined;
type Sb = Awaited<ReturnType<typeof supabaseServeur>>;

/** Lit toute la table, par paquets de 1000 (limite de Supabase par requête). */
async function toutLire(sb: Sb, table: string, tri: string) {
  const lignes: Record<string, unknown>[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await sb.from(table).select("*").order(tri).range(de, de + 999);
    if (error) throw new Error(`Lecture de ${table} : ${error.message}`);
    lignes.push(...data);
    if (data.length < 1000) return lignes;
  }
}

export async function importer(_: EtatImport, f: FormData): Promise<EtatImport> {
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) return { erreur: "L'import est réservé à la direction et à la gestion." };
  const fichier = f.get("fichier");
  const texte = String(f.get("texte") ?? "");
  try {
    const feuilles = fichier instanceof File && fichier.size ? lireClasseur(await fichier.arrayBuffer()) : lireTexte(texte);
    if (!Object.keys(feuilles).length) return { erreur: "Aucune feuille reconnue. Vérifiez le nom des feuilles et la ligne d'en-têtes." };
    const sb = await supabaseServeur();
    const [tables, liens] = await Promise.all([
      Promise.all(TABLES_LUES.map(async (x) => [x, await toutLire(sb, x, "id")] as const)),
      toutLire(sb, "dossier_apprenants", "dossier_id"),
    ]);
    const plan = preparer(feuilles, Object.fromEntries(tables) as Base, new Set(liens.map((l) => `${l.dossier_id}|${l.apprenant_id}`)));
    const resultat = { bilan: plan.bilan, refus: plan.refus, liens: plan.liens.length };
    if (f.get("mode") !== "importer") return resultat;

    const auteur: Record<string, Record<string, string>> = {
      entreprises: { created_by: m.id }, dossiers: { responsable: m.id }, affaires: { responsable: m.id }, taches: { created_by: m.id, responsable: m.id },
    };
    // Chaque envoi est tout ou rien ; en cas d'arrêt au milieu, relancer le même fichier reprend sans doublon.
    for (const c of plan.creations) {
      const { error } = await sb.from(c.table).insert(c.lignes.map((l) => ({ ...l, ...auteur[c.table] })));
      if (error) throw new Error(`${c.table} : ${error.message}. Corrigez puis relancez le même import, sans risque de doublon.`);
    }
    for (const c of plan.complements) {
      const { error } = await sb.from(c.table).update(c.valeurs).eq("id", c.id);
      if (error) throw new Error(`${c.table} : ${error.message}. Corrigez puis relancez le même import, sans risque de doublon.`);
    }
    if (plan.liens.length) {
      const { error } = await sb.from("dossier_apprenants").upsert(plan.liens, { ignoreDuplicates: true });
      if (error) throw new Error(`Inscriptions aux dossiers : ${error.message}`);
    }
    await journaliser(sb, m.id, "import", null, "import", { bilan: plan.bilan, refus: plan.refus.length, inscriptions: plan.liens.length });
    revalidatePath("/", "layout");
    return { ...resultat, fait: true };
  } catch (e) {
    return { erreur: (e as Error).message };
  }
}
