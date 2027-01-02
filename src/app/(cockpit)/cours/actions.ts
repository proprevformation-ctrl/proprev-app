"use server";
import { redirect } from "next/navigation";
import { moi, peutEcrire } from "@/lib/auth";
import { lireFichierCours, lireQuiz, TYPES_LECON, urlHttps } from "@/lib/cours";
import { champ } from "@/lib/format";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServeur } from "@/lib/supabase/server";

async function gestion() {
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) throw new Error("Réservé à la direction et à la gestion.");
  return { m, sb: await supabaseServeur() };
}
const refus = (id: string, t: string): never => redirect(`/cours/${id}?erreur=${encodeURIComponent(t)}`);

export async function creerCours(f: FormData) {
  const { m, sb } = await gestion();
  const { data, error } = await sb.from("cours").insert({ titre: champ(f, "titre"), description: champ(f, "description"), created_by: m.id }).select("id").single();
  if (error) throw new Error(error.message);
  redirect(`/cours/${data.id}`);
}

/** Charge un cours écrit dans un fichier texte. Il reste en brouillon : seul un clic sur « Publié » l'ouvre aux apprenants. */
export async function chargerCours(f: FormData) {
  const { m, sb } = await gestion();
  const non = (t: string): never => redirect(`/cours?erreur=${encodeURIComponent(t)}`);
  const x = f.get("fichier");
  if (!(x instanceof File) || !x.size || x.size > 2e6) return non("Choisissez un fichier texte de moins de 2 Mo.");
  const lu = lireFichierCours(await x.text());
  if ("erreur" in lu) return non(lu.erreur);
  const { data: meme } = await sb.from("cours").select("id").eq("titre", lu.titre).limit(1);
  if (meme?.length) return non(`Le cours « ${lu.titre} » existe déjà.`);
  const { data, error } = await sb.from("cours").insert({ titre: lu.titre, description: lu.description, created_by: m.id }).select("id").single();
  if (error) return non(error.message);
  const { error: e2 } = await sb.from("lecons").insert(lu.lecons.map((l, i) => ({ ...l, cours_id: data.id, ordre: i + 1 })));
  if (e2) { await sb.from("cours").delete().eq("id", data.id); return non(e2.message); }
  redirect(`/cours/${data.id}?ok=1`);
}

export async function modifierCours(id: string, f: FormData) {
  const { sb } = await gestion();
  const { error } = await sb.from("cours").update({ titre: champ(f, "titre") ?? undefined, description: champ(f, "description"), publie: f.get("publie") === "on" }).eq("id", id);
  if (error) refus(id, error.message);
  redirect(`/cours/${id}?ok=1`);
}

export async function enregistrerLecon(cours: string, id: string | null, type: string, f: FormData) {
  const { sb } = await gestion();
  if (!(type in TYPES_LECON)) refus(cours, "Type de leçon inconnu.");
  const v: Record<string, unknown> = {
    cours_id: cours, type, titre: champ(f, "titre"), contenu: champ(f, "contenu"), ordre: Number(champ(f, "ordre")) || 1,
    duree_minutes: Math.max(1, Math.round(Number(champ(f, "duree_minutes")) || 10)),
  };
  if (type === "video") { v.url = urlHttps(champ(f, "url")); if (!v.url) refus(cours, "Collez l'adresse complète de la vidéo (https://…)."); }
  if (type === "quiz") {
    const q = lireQuiz(champ(f, "quiz") ?? "");
    if ("erreur" in q) return refus(cours, q.erreur);
    v.questions = q.questions; v.seuil = Math.min(100, Math.max(0, Math.round(Number(champ(f, "seuil") ?? 70))));
  }
  const x = f.get("fichier");
  if (type === "document" && x instanceof File && x.size) {
    if (x.type !== "application/pdf" || x.size > 3.9e6) refus(cours, "Le document doit être un PDF de moins de 4 Mo.");
    const chemin = `cours/${cours}/${crypto.randomUUID()}.pdf`;
    const { error } = await supabaseAdmin().storage.from("documents").upload(chemin, new Uint8Array(await x.arrayBuffer()), { contentType: "application/pdf" });
    if (error) refus(cours, error.message);
    v.fichier = chemin;
  } else if (type === "document" && !id) refus(cours, "Ajoutez le PDF de la leçon.");
  const { error } = id ? await sb.from("lecons").update(v).eq("id", id) : await sb.from("lecons").insert(v);
  if (error) refus(cours, error.message);
  redirect(`/cours/${cours}?ok=1`);
}

export async function supprimerLecon(cours: string, id: string) {
  const { sb } = await gestion();
  const { error } = await sb.from("lecons").delete().eq("id", id);
  if (error) refus(cours, "Des apprenants ont déjà suivi cette leçon : elle est gardée comme preuve.");
  redirect(`/cours/${cours}`);
}
