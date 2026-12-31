import "server-only";
import { z } from "zod";
import { deposerReponse, questionsATraiter, ReponseQuestion } from "@/lib/assistant/travail";
import { messagesOublies } from "@/lib/assistant/conversation";
import { deposerPosts, PostRendu, postsAFaire } from "@/lib/communication/travail";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { Mail } from "./regles";

/** Par passage, pour ménager l'abonnement et garder une liste lisible. */
const MAX_REDACTIONS = 15;
const MAX_FICHES = 5;

type Entreprise = { id: string; nom: string; siret: string | null; activite: string | null; adresse: string | null; effectif: number | null };

/** Ce que Claude doit écrire. Aucun destinataire, contact, apprenant ni note interne n'en sort. Les questions du personnel partent avec des passages du dossier Drive de l'assistant. */
export async function travailAFaire() {
  const sb = supabaseAdmin();
  const [posts, mails, reglages, affaires] = await Promise.all([
    postsAFaire(sb),
    sb.from("propositions_ia").select("id, agent, statut, titre, consigne, contenu").eq("type", "mail").eq("redige_par", "regles")
      .in("statut", ["a_rediger", "a_valider"]).not("consigne", "is", null).order("statut").order("priorite").order("created_at").limit(100),
    sb.from("agents_ia").select("code").eq("actif", false),
    sb.from("affaires").select("titre, entreprises!inner(id, nom, siret, activite, adresse, effectif)").eq("etape", "prospect")
      .order("prochaine_date", { nullsFirst: false }).order("id").limit(200),
  ]);
  for (const r of [mails, reglages, affaires]) if (r.error) throw new Error(r.error.message);
  const eteints = new Set(reglages.data!.map((a) => a.code));

  const prospects = new Map<string, Entreprise & { offre: string }>();
  for (const a of affaires.data!) {
    const e = a.entreprises as unknown as Entreprise;
    if (!prospects.has(e.id)) prospects.set(e.id, { ...e, offre: a.titre });
  }
  const { data: faites, error } = await sb.from("propositions_ia").select("cle").like("cle", "fiche:%").limit(10000);
  if (error) throw new Error(error.message);
  const connues = new Set(faites.map((f) => f.cle));

  return {
    // une panne de l'assistant ne bloque ni les mails ni les fiches
    questions: await questionsATraiter(sb).catch((e: Error) => { console.error("Assistant, questions :", e.message); return []; }),
    // messages de la direction restés sans réponse : voir docs/assistant-conversation.md
    conversations: await messagesOublies(sb).then((n) => (n ? [{ en_attente: n }] : [])).catch((e: Error) => { console.error("Conversation :", e.message); return []; }),
    redactions: mails.data!.filter((p) => !eteints.has(p.agent)).slice(0, MAX_REDACTIONS).map((p) => {
      const { sujet, corps } = p.contenu as Mail;
      return { id: p.id, consigne: p.consigne, modele: corps ? { sujet, corps } : null };
    }),
    fiches: [...prospects.values()].filter((e) => !connues.has(`fiche:${e.id}`)).slice(0, MAX_FICHES)
      .map(({ id, ...e }) => ({ entreprise_id: id, ...e })),
    posts,
  };
}

export const Rendu = z.object({
  questions: z.array(ReponseQuestion).max(20).default([]),
  redactions: z.array(z.object({ id: z.guid(), sujet: z.string().trim().min(3).max(200), corps: z.string().trim().min(20).max(5000) })).max(50).default([]),
  fiches: z.array(z.object({
    entreprise_id: z.guid(), texte: z.string().trim().min(20).max(3000),
    sources: z.array(z.url({ protocol: /^https?$/ }).max(500)).min(1).max(8),
  })).max(20).default([]),
  posts: z.array(PostRendu).max(20).default([]),
});

/** Range les textes de Claude parmi les propositions à valider. Rien n'est envoyé, et le destinataire ne vient jamais de Claude. */
export async function deposer(r: z.infer<typeof Rendu>) {
  const sb = supabaseAdmin();
  const refus: string[] = [];
  let acceptes = 0;

  // les citations sont contrôlées par le Cockpit ; en cas de doute, la question part à la direction
  for (const q of r.questions) {
    try {
      if (await deposerReponse(sb, q)) acceptes++;
      else refus.push(`${q.id} : question déjà traitée`);
    } catch (e) {
      refus.push(`${q.id} : ${(e as Error).message}`);
    }
  }

  for (const m of r.redactions) {
    const { data: p } = await sb.from("propositions_ia").select("contenu").eq("id", m.id).eq("type", "mail").maybeSingle();
    if (!p) { refus.push(`${m.id} : demande inconnue`); continue; }
    // la condition sur le statut protège un mail qu'une personne vient de traiter
    const { data, error } = await sb.from("propositions_ia").update({
      statut: "a_valider", redige_par: "claude", contenu: { destinataire: (p.contenu as Mail).destinataire, sujet: m.sujet, corps: m.corps },
    }).eq("id", m.id).eq("redige_par", "regles").not("consigne", "is", null).in("statut", ["a_rediger", "a_valider"]).select("id");
    if (error || !data.length) refus.push(`${m.id} : ${error?.message ?? "déjà traitée"}`);
    else acceptes++;
  }

  for (const f of r.fiches) {
    const { data: a } = await sb.from("affaires").select("titre, entreprises!inner(nom)").eq("entreprise_id", f.entreprise_id).eq("etape", "prospect").limit(1).maybeSingle();
    if (!a) { refus.push(`${f.entreprise_id} : pas de prospect à préparer`); continue; }
    const nom = (a.entreprises as unknown as { nom: string }).nom;
    const { data, error } = await sb.from("propositions_ia").upsert({
      agent: "prospection", type: "note", cle: `fiche:${f.entreprise_id}`, titre: `Fiche avant appel : ${nom}`,
      pourquoi: `Prospect à appeler pour « ${a.titre} ». Informations publiques trouvées sur internet, à vérifier.`,
      contenu: { texte: `${f.texte}\n\nSources :\n${f.sources.join("\n")}` }, priorite: 2, redige_par: "claude", entreprise_id: f.entreprise_id,
    }, { onConflict: "cle", ignoreDuplicates: true }).select("id");
    if (error || !data.length) refus.push(`${f.entreprise_id} : ${error?.message ?? "fiche déjà faite"}`);
    else acceptes++;
  }

  const posts = await deposerPosts(sb, r.posts);
  acceptes += posts.acceptes;
  refus.push(...posts.refus);

  await sb.from("executions_ia").insert({ agent: "claude_abonnement", propositions: acceptes, erreur: refus.length ? refus.join(" ; ").slice(0, 500) : null });
  return { acceptes, refus };
}
