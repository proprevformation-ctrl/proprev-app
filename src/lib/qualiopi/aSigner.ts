import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Acces } from "../acces";
import { nomComplet } from "../emargement";

const pareil = (a?: string | null, b?: string | null) => !!a && a.trim().toLowerCase() === b?.trim().toLowerCase();
/** Documents Qualiopi qu'une personne doit remplir ou signer, pour son espace. Même nom et même adresse exigés : une boîte mail peut servir à plusieurs personnes. */
export async function aFaireEnLigne(admin: SupabaseClient, a: Acces): Promise<{ titre: string; href: string; signer: boolean }[]> {
  const { data: fiche } = await admin.from(a.type === "apprenant" ? "apprenants" : "formateurs").select("email").eq("id", a.id).maybeSingle();
  const email = fiche?.email?.trim() as string | undefined, nom = nomComplet(a), maintenant = new Date().toISOString();
  if (!email) return [];
  const exact = email.replace(/[\\%_]/g, "\\$&"); // ilike sans joker : seule la casse est ignorée
  const [{ data: remplir }, { data: signer }] = await Promise.all([
    admin.from("participants_qualiopi").select("jeton, nom, email, documents_qualiopi!inner(titre, statut)").eq("role", a.type).eq("documents_qualiopi.statut", "envoye").ilike("email", exact).not("envoye_le", "is", null).is("recu_le", null).gt("expire_le", maintenant).order("envoye_le").limit(50),
    admin.from("signatures").select("jeton, titre, signataire_nom, signataire_email, groupe").eq("statut", "en_attente").ilike("signataire_email", exact).gt("expire_le", maintenant).not("groupe", "is", null).order("created_at").limit(50),
  ]);
  const groupes = (signer ?? []).map((s) => s.groupe), { data: docs } = groupes.length ? await admin.from("documents_qualiopi").select("groupe").in("groupe", groupes).eq("statut", "en_signature") : { data: [] };
  return [
    ...(remplir ?? []).filter((p) => pareil(p.nom, nom)).map((p) => ({ titre: (p.documents_qualiopi as unknown as { titre: string }).titre, href: `/document/${p.jeton}`, signer: false })),
    ...(signer ?? []).filter((s) => pareil(s.signataire_nom, nom) && docs?.some((d) => d.groupe === s.groupe)).map((s) => ({ titre: s.titre, href: `/signer/${s.jeton}`, signer: true })),
  ];
}
