"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { PDFDocument } from "pdf-lib";
import { BLOCS_FORMATION } from "@/data/pdc";
import type { Etat } from "@/components/FormEtat";
import { nombre } from "@/lib/alternance/calculs";
import { erreursBlocs } from "@/lib/alternance/controles";
import { lireChamps } from "@/lib/alternance/dossier";
import { moi, peutEcrire } from "@/lib/auth";
import { champ } from "@/lib/format";
import { journaliser } from "@/lib/journal";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServeur } from "@/lib/supabase/server";

async function gestion() {
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) throw new Error("Réservé à la direction et à la gestion.");
  return { m, sb: await supabaseServeur() };
}

export async function creerFormation(_: Etat, f: FormData): Promise<Etat> {
  const { m, sb } = await gestion(), intitule = champ(f, "intitule");
  if (!intitule) return { erreur: "Écrivez l'intitulé." };
  const { data: connue } = await sb.from("formations").select("id").eq("intitule", intitule).limit(1);
  if (connue?.[0]) redirect(`/formations/${connue[0].id}`);
  const { data, error } = await sb.from("formations").insert({ intitule }).select("id").single();
  if (error) return { erreur: error.message };
  await journaliser(sb, m.id, "formation", data.id, "création");
  redirect(`/formations/${data.id}`);
}

export async function enregistrerFormation(id: string, _: Etat, f: FormData): Promise<Etat> {
  const { m, sb } = await gestion(), d = lireChamps(BLOCS_FORMATION, f), e = erreursBlocs(BLOCS_FORMATION, d);
  if (!d.intitule) return { erreur: "Écrivez l'intitulé." };
  if (e.length) return { erreur: e.join("\n") };
  const { data: double } = await sb.from("formations").select("id").eq("intitule", d.intitule).neq("id", id).limit(1);
  if (double?.length) return { erreur: "Une autre formation porte déjà cet intitulé." };
  const { error } = await sb.from("formations").update({ intitule: d.intitule, duree_heures: nombre(d.heures), domaine: d.domaine ?? null, objectif_pro: d.objectif_pro ?? null, objectifs: d.objectifs ?? null, contenu: d.contenu ?? null }).eq("id", id);
  if (error) return { erreur: error.message };
  await journaliser(sb, m.id, "formation", id, "modification");
  revalidatePath("/formations");
  revalidatePath(`/formations/${id}`);
  return { message: "Enregistré. Les prochaines demandes reprendront ces textes." };
}

/** Range le PDF du programme avec la formation. L'ancien fichier est gardé : des conventions déjà signées ont pu s'en servir. */
export async function deposerProgramme(id: string, _: Etat, f: FormData): Promise<Etat> {
  const { m, sb } = await gestion(), x = f.get("fichier");
  if (!(x instanceof File) || !x.size) return { erreur: "Choisissez le PDF du programme." };
  if (x.type !== "application/pdf" || x.size > 3.9e6) return { erreur: "Le programme doit être un PDF de moins de 4 Mo." };
  const octets = new Uint8Array(await x.arrayBuffer());
  try { await PDFDocument.load(octets); } catch { return { erreur: "Ce PDF est protégé ou abîmé : il ne pourrait pas être joint à la convention. Enregistrez-le à nouveau en PDF, puis réessayez." }; }
  const chemin = `programmes/${id}/${crypto.randomUUID()}.pdf`;
  const { error: e1 } = await supabaseAdmin().storage.from("documents").upload(chemin, octets, { contentType: "application/pdf" });
  if (e1) return { erreur: e1.message };
  const { error } = await sb.from("formations").update({ programme: chemin, programme_nom: x.name.slice(0, 200), programme_le: new Date().toISOString() }).eq("id", id);
  if (error) return { erreur: error.message };
  await journaliser(sb, m.id, "formation", id, "programme déposé");
  revalidatePath("/formations");
  revalidatePath(`/formations/${id}`);
  revalidatePath("/dossiers/pdc/[id]", "page");
  return { message: "Programme rangé. Il sera joint aux conventions de cette formation." };
}
