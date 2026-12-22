"use server";
import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { demarche } from "@/data/demarches";
import { moi, peutEcrire } from "@/lib/auth";
import { ajouterJours, aujourdhuiParis } from "@/lib/dates";
import { champ, dateFr } from "@/lib/format";
import { journaliser } from "@/lib/journal";
import { supabaseServeur } from "@/lib/supabase/server";

/** Crée le dossier d'une démarche et une tâche datée par étape. */
export async function lancerDemarche(code: string, f: FormData) {
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) throw new Error("Seules la direction et la gestion peuvent lancer une démarche.");
  const d = demarche(code);
  if (!d) throw new Error("Démarche inconnue.");
  const sb = await supabaseServeur();
  const jour = aujourdhuiParis();
  const debut = champ(f, "date_debut");
  const fin = champ(f, "date_fin");
  if (debut && fin && fin < debut) throw new Error("Le dernier jour doit être après le premier jour.");
  const responsable = champ(f, "responsable") ?? m.id;
  const entreprise_id = champ(f, "entreprise_id");
  const notes = [
    d.titre, `Délai : ${d.delai}`, "", ...(d.conditions ? ["À vérifier avant de se lancer :", ...d.conditions.map((c) => `[ ] ${c}`), ""] : []), "Pièces à réunir :", ...d.pieces.map((p) => `[ ] ${p}`), "",
    ...(d.attention ? [`Attention : ${d.attention}`] : []), `Règles vérifiées le ${dateFr(d.verifieLe)}.`,
  ].join("\n");

  const { data: dossier, error } = await sb.from("dossiers").insert({
    reference: `${code.toUpperCase()}-${jour.replaceAll("-", "")}-${randomBytes(2).toString("hex").toUpperCase()}`,
    type: d.typeDossier, financeur: d.financeur, entreprise_id, organisme_id: champ(f, "organisme_id"),
    date_debut: debut, date_fin: fin, responsable, notes,
  }).select("id").single();
  if (error) throw new Error(error.message);

  const reperes = { debut, fin, lancement: jour };
  const { error: e2 } = await sb.from("taches").insert(d.etapes.map((e) => {
    const base = reperes[e.repere];
    return { titre: e.titre, echeance: base ? ajouterJours(base, e.jours) : null, responsable, dossier_id: dossier.id, entreprise_id, created_by: m.id };
  }));
  if (e2) throw new Error(`Le dossier est créé, mais pas ses tâches : ${e2.message}`);
  await journaliser(sb, m.id, "dossier", dossier.id, "démarche lancée", { code });
  redirect(`/dossiers/${dossier.id}`);
}
