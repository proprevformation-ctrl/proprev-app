"use server";
import type { Etat } from "@/components/FormEtat";
import { PUBLIC } from "@/data/registres";
import { aujourdhuiParis } from "@/lib/dates";
import { champ } from "@/lib/format";
import { emailValide } from "@/lib/qualiopi/contenu";
import { champsPublics, lire } from "@/lib/registres/lecture";
import { accuser, ouvrirFiche, prevenirResponsable } from "@/lib/registres/moteur";
import { ouvertAuPublic, type Public } from "@/lib/registres/public";
import { supabaseAdmin } from "@/lib/supabase/admin";

const PAR_HEURE = 60, PAR_ADRESSE = 3;
export async function envoyerDemande(sujet: Public, _: Etat, f: FormData): Promise<Etat> {
  if (!Object.hasOwn(PUBLIC, sujet)) return { erreur: "Formulaire inconnu." };
  if (f.get("site_web")) return { message: "Merci, votre demande est bien reçue." }; // champ invisible : seul un robot le remplit
  const o = (await ouvertAuPublic())[sujet], d = PUBLIC[sujet];
  if (!o) return { erreur: "Ce formulaire n'est pas encore ouvert." };
  const { r, e } = lire(champsPublics(sujet), f, aujourdhuiParis()), nom = champ(f, "nom")?.slice(0, 160) ?? null, email = d.nom ? champ(f, "email")?.toLowerCase().slice(0, 200) ?? null : null;
  if (d.nom && !nom) e.push("Votre nom : à remplir.");
  if (d.nom && !emailValide(email)) e.push("Votre e-mail : adresse à vérifier.");
  if (e.length) return { erreur: e.join("\n") };
  const sb = supabaseAdmin(), depuis = (ms: number) => new Date(Date.now() - ms).toISOString(), public_ = () => sb.from("fiches_registre").select("id", { count: "exact", head: true }).eq("source", "public").eq("registre", sujet);
  const [{ count: rafale }, { count: memes }] = await Promise.all([public_().gte("created_at", depuis(36e5)), email ? public_().eq("email", email).gte("created_at", depuis(864e5)) : Promise.resolve({ count: 0 })]);
  if ((rafale ?? 0) >= PAR_HEURE || (memes ?? 0) >= PAR_ADRESSE) return { erreur: "Trop de demandes en ce moment. Réessayez plus tard, ou parlez-nous sur place." };
  const contact = d.nom ? null : champ(f, "contact")?.slice(0, 300), ecarte = o.ecartables.find((x) => x.role === f.get("ecarte"))?.role ?? null;
  try {
    const fiche = await ouvrirFiche(sb, { registre: sujet, source: "public", ecarte, nom, email, donnees: { ...r, ...(contact ? { contact } : {}) } });
    const echec = email ? await accuser(sb, fiche) : null;
    if (echec) console.error("Registre, accusé non parti :", echec); // l'étape reste à faire, avec son délai
    await prevenirResponsable(sb, fiche);
    return { message: sujet === "signalement" ? `Merci d'avoir parlé. Votre signalement est reçu, sous la référence ${fiche.reference}. Il est lu aujourd'hui par la personne désignée, en toute confidentialité.\n\nEn cas de danger, appelez le 17 ou le 112.` : `Merci, votre demande est bien reçue sous la référence ${fiche.reference}.${echec ? "" : " Un accusé de réception vous est envoyé par e-mail."}` };
  } catch (x) { console.error("Demande non enregistrée :", (x as Error).message); return { erreur: "Un problème est survenu et votre demande n'est pas enregistrée. Réessayez dans quelques minutes, ou parlez-nous sur place." }; }
}
