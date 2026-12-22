import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AGENTS, SUJETS, sujetPar, sujetsDe, type Agent, type Reseau, type Sujet } from "@/data/communication";
import { ajouterJours, aujourdhuiParis, heureParis } from "@/lib/dates";
import { iaBranchee } from "@/lib/agents/claude";
import { bloque, controlerPost } from "./controles";
import { posteModele } from "./modeles";

const RESEAUX: Reseau[] = ["linkedin", "facebook"];
const Reponse = z.object({ linkedin: z.string(), facebook: z.string() });

export { iaBranchee };

export function lienFormulaire(a: Agent, reseau: Reseau) {
  return `${(process.env.APP_URL ?? "").replace(/\/$/, "")}/rejoindre/${a.formulaire}?src=${reseau}`;
}

const CONSIGNES = `Tu écris les publications de Proprev Formation, un organisme de formation d'Île-de-France, pour sa page LinkedIn et sa page Facebook.

Écris en français simple et concret, avec le vouvoiement. La première phrase doit donner envie de lire la suite. Fais des paragraphes courts et termine par une invitation à remplir le formulaire, avec le lien fourni recopié tel quel.
LinkedIn : 80 à 150 mots, 3 mots-dièse au plus à la fin. Facebook : 50 à 100 mots, ton plus direct, sans mot-dièse. Un emoji au plus par publication.

Appuie-toi uniquement sur les faits fournis. Si une information manque (date, prix, places, taux de réussite, témoignage), n'en parle pas : ces textes engagent l'organisme, et une publicité de formation trompeuse est interdite par le Code du travail.
Ne parle ni du CPF, ni de gratuité ou de prise en charge totale, ni de garantie d'emploi ou de réussite. Adresse-toi à tout le monde, sans critère d'âge ni de sexe.`;

/** Tout ce qu'un texte a le droit d'affirmer sur ce sujet. */
export function faitsUtilisables(a: Agent, s: Sujet) {
  return [
    ...s.faits,
    ...(s.titre ? [`Métiers visés : ${s.titre.metiers}`, `Compétences : ${s.titre.competences.join(" ; ")}`, ...(s.titre.acces ? [`Accès : ${s.titre.acces}`] : [])] : []),
    ...(a.cible === "formateurs" ? [`Profil de formateur recherché : ${s.profilFormateur}. Indépendant ou salarié.`] : []),
  ];
}

async function redigerParIA(a: Agent, s: Sujet, angle: string, precedents: string[]) {
  const client = new Anthropic({ timeout: 45_000, maxRetries: 1 });
  const r = await client.beta.messages.parse({
    model: "claude-opus-5-6",
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: zodOutputFormat(Reponse) },
    system: CONSIGNES,
    messages: [{
      role: "user",
      content: [
        `Objectif : ${a.mission}.`,
        `Sujet : ${s.nom}.`,
        `Angle : ${angle}.`,
        `Faits utilisables :\n${faitsUtilisables(a, s).map((f) => "- " + f).join("\n")}`,
        `Lien LinkedIn : ${lienFormulaire(a, "linkedin")}\nLien Facebook : ${lienFormulaire(a, "facebook")}`,
        precedents.length ? `Publications récentes, à ne pas répéter :\n${precedents.map((p) => `<publication>${p}</publication>`).join("\n")}` : "",
      ].filter(Boolean).join("\n\n"),
    }],
  });
  if (r.stop_reason !== "end_turn" || !r.parsed_output) throw new Error(`Réponse inutilisable : ${r.stop_reason}`);
  return r.parsed_output;
}

/** Rédige la version LinkedIn et la version Facebook. L'IA écrit si elle est branchée ; sinon, ou en cas d'échec, un modèle prend le relais. */
export async function rediger(a: Agent, s: Sujet, numero: number, precedents: string[] = []) {
  const angle = a.angles[numero % a.angles.length];
  let ia: z.infer<typeof Reponse> | null = null;
  if (iaBranchee()) {
    try { ia = await redigerParIA(a, s, angle, precedents); } catch (e) { console.error("Agent rédacteur :", (e as Error).message); }
  }
  return RESEAUX.map((reseau) => {
    const texte = ia?.[reseau].trim();
    // un texte de l'IA qui enfreint une règle bloquante, ou sans le bon lien, est remplacé par le modèle
    const bon = texte && !bloque(controlerPost(texte, reseau)) && texte.includes(lienFormulaire(a, reseau));
    return { reseau, angle, texte: bon ? texte : posteModele(a, s, numero, reseau, lienFormulaire(a, reseau)), redige_par: bon ? "ia" : "modele" };
  });
}

/** Lundi de la semaine suivante (AAAA-MM-JJ). */
export function lundiProchain(aujourdhui = aujourdhuiParis()) {
  const j = new Date(aujourdhui + "T00:00:00Z").getUTCDay() || 7;
  return ajouterJours(aujourdhui, 8 - j);
}

/** Formateurs connus par sujet : vivier (hors écartés) et fiches formateurs. */
export async function couvertureFormateurs(sb: SupabaseClient) {
  const { data } = await sb.from("candidatures").select("sujets").eq("type", "formateur").neq("statut", "ecarte");
  return Object.fromEntries(SUJETS.map((s) => [s.code, (data ?? []).filter((c) => (c.sujets as string[]).includes(s.code)).length]));
}

/** Prépare les brouillons d'une semaine : un post par agent et par réseau. Sans effet si la semaine est déjà prête. */
export async function preparerSemaine(sb: SupabaseClient, lundi: string, qui: string | null) {
  const [{ data: deja, error }, { data: passes }, couverture] = await Promise.all([
    sb.from("publications").select("cible").eq("semaine", lundi),
    sb.from("publications").select("cible, sujet, reseau, texte").not("semaine", "is", null).lt("semaine", lundi).order("semaine", { ascending: false }).limit(80),
    couvertureFormateurs(sb),
  ]);
  if (error) throw new Error(error.message);
  const aFaire = AGENTS.filter((a) => !(deja ?? []).some((d) => d.cible === a.cible));
  const lots = await Promise.all(aFaire.map(async (a) => {
    const historique = (passes ?? []).filter((p) => p.cible === a.cible && p.reseau === "linkedin");
    const fois = (s: Sujet) => historique.filter((h) => h.sujet === s.code).length;
    let possibles = sujetsDe(a);
    if (a.cible === "formateurs") {
      // une semaine sur deux pour les titres professionnels, l'autre pour la formation qui manque le plus de formateurs
      const total = (f: Sujet["famille"]) => possibles.filter((s) => s.famille === f).reduce((n, s) => n + fois(s), 0);
      const famille = total("titre") <= total("obligatoire") ? "titre" : "obligatoire";
      possibles = possibles.filter((s) => s.famille === famille);
    }
    const sujet = [...possibles].sort((x, y) =>
      fois(x) - fois(y) || (a.cible === "formateurs" ? couverture[x.code] - couverture[y.code] : 0))[0];
    const textes = await rediger(a, sujet, fois(sujet), historique.slice(0, 4).map((h) => h.texte));
    const prevue = heureParis(`${ajouterJours(lundi, a.jour - 1)}T${a.heure}`);
    return textes.map((t) => ({ ...t, semaine: lundi, cible: a.cible, sujet: sujet.code, prevue_le: prevue, created_by: qui }));
  }));
  const lignes = lots.flat();
  if (!lignes.length) return 0;
  const { error: e2 } = await sb.from("publications").upsert(lignes, { onConflict: "semaine,cible,reseau", ignoreDuplicates: true });
  if (e2) throw new Error(e2.message);
  return lignes.length;
}

export const nomSujet = (code: string) => sujetPar(code)?.nom ?? code;
