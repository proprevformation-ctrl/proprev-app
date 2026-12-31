"use server";
import { revalidatePath } from "next/cache";
import type { Etat } from "@/components/FormEtat";
import { moi, peutEcrire } from "@/lib/auth";
import { aujourdhuiParis } from "@/lib/dates";
import { champ } from "@/lib/format";
import { journaliser } from "@/lib/journal";
import { emailValide } from "@/lib/qualiopi/contenu";
import { creerUn, signataireDe } from "@/lib/qualiopi/parcours";
import { nomApprenant } from "@/lib/qualiopi/suivi";
import { lireTests } from "@/lib/qualiopi/tests";
import { supabaseServeur } from "@/lib/supabase/server";

/** Prépare le test des personnes cochées. Les mails partent ensuite avec les envois programmés, en journée. */
export async function envoyerTests(sessionId: string, _: Etat, f: FormData): Promise<Etat> {
  try {
    const m = await moi();
    if (!peutEcrire(m.role, "tout")) return { erreur: "Réservé à la direction et à la gestion." };
    const sb = await supabaseServeur(), g = (await lireTests(sb)).find((x) => x.s.id === sessionId);
    if (!g?.test) return { erreur: "Aucun test n'est prévu pour cette formation." };
    const choisis = new Set(f.getAll("personne").map(String)), sans: string[] = [], faux: string[] = [], partants = [];
    for (const { a, doc } of g.lignes) {
      const saisi = champ(f, `email.${a.id}`);
      if (saisi && !emailValide(a.email)) {
        if (!emailValide(saisi)) { faux.push(nomApprenant(a)); continue; }
        const { error } = await sb.from("apprenants").update({ email: saisi }).eq("id", a.id);
        if (error) throw new Error(error.message);
        a.email = saisi;
      }
      if (!choisis.has(a.id) || doc) continue; // un seul test en cours par personne
      if (emailValide(a.email)) partants.push(a); else sans.push(nomApprenant(a));
    }
    const signataire = await signataireDe(sb, g.s);
    let n = 0;
    try {
      for (const a of partants) { await creerUn(sb, m.id, g.test, { session: g.s, cible: { apprenant: a }, envoyerLe: aujourdhuiParis(), signataire }); n++; }
    } finally { if (n) await journaliser(sb, m.id, "session", sessionId, "tests de positionnement envoyés", { nombre: n }); revalidatePath("/qualiopi", "layout"); }
    const reste = [...(faux.length ? [`Adresse à vérifier : ${faux.join(", ")}.`] : []), ...(sans.length ? [`Sans adresse e-mail, non envoyé : ${sans.join(", ")}.`] : [])].join("\n");
    const fait = n ? `${n} test(s) prêt(s). Les mails partent dans les minutes qui viennent, entre 8 h et 19 h.` : "";
    return reste ? { erreur: [fait, reste].filter(Boolean).join("\n") } : { message: fait || "Enregistré. Personne à qui envoyer le test." };
  } catch (e) { console.error("Tests de positionnement :", e); return { erreur: (e as Error).message }; }
}
