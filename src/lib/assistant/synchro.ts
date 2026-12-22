import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DEMARCHES } from "@/data/demarches";
import veille from "@/data/veille.json";
import { dateFr } from "@/lib/format";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { driveBranche, lireFichier, listerFichiers } from "./drive";
import { decouper, normaliser } from "./texte";

type Fiche = { cle: string; source: "drive" | "outil" | "direction"; titre: string; lien: string | null; version: string; modifie_le: string | null; a_confirmer?: boolean };
const PASSAGES_MAX = 400;

/** Enregistre un document et remplace ses passages. La version est posée en dernier : un arrêt en cours de route fait relire le document. */
export async function enregistrer(sb: SupabaseClient, f: Fiche, contenu: { texte: string } | { probleme: string }) {
  const tous = "texte" in contenu ? decouper(contenu.texte) : [];
  const passages = tous.slice(0, PASSAGES_MAX);
  const probleme = "probleme" in contenu ? contenu.probleme : tous.length > PASSAGES_MAX ? "Document très long : seul le début est lu. Découpez-le en plusieurs fichiers." : null;
  const verifier = ({ error }: { error: { message: string } | null }) => { if (error) throw new Error(error.message); };
  const { data, error } = await sb.from("assistant_documents")
    .upsert({ ...f, a_confirmer: f.a_confirmer ?? false, probleme, version: "en cours", lu_le: new Date().toISOString() }, { onConflict: "cle" }).select("id").single();
  if (error) throw new Error(error.message);
  verifier(await sb.from("assistant_passages").delete().eq("document_id", data.id));
  if (passages.length) {
    verifier(await sb.from("assistant_passages").insert(passages.map((texte, rang) => ({
      document_id: data.id, rang, texte, titre_norm: normaliser(f.titre), texte_norm: normaliser(texte),
    }))));
  }
  verifier(await sb.from("assistant_documents").update({ version: f.version }).eq("id", data.id));
}

/** Boîte à outils et veille du Cockpit, sous forme de documents. */
function fichesCockpit() {
  const fiches = [
    ...DEMARCHES.map((d) => ({
      cle: `outil:${d.code}`, titre: `Boîte à outils : ${d.titre}`, lien: `/boite-a-outils/${d.code}`, date: d.verifieLe, a_confirmer: d.fiabilite !== "officiel",
      texte: [
        d.titre, d.resume, `Qui dépose : ${d.quiDepose}`, `Financeur : ${d.financeur}`, `Délai : ${d.delai}`, d.montant && `Montant : ${d.montant}`,
        `Pièces : ${d.pieces.join(" ; ")}`, `Étapes : ${d.etapes.map((e) => e.titre).join(" ; ")}`, d.attention && `Attention : ${d.attention}`,
        `Sources : ${d.sources.map((s) => s.nom).join(", ")} (vérifié le ${dateFr(d.verifieLe)})`,
      ].filter(Boolean).join("\n"),
    })),
    ...veille.actualites.map((a) => ({
      cle: `veille:${a.date}:${a.titre}`, titre: `Veille : ${a.titre}`, lien: "/veille", date: a.date, a_confirmer: a.statut !== "en_vigueur",
      texte: `${a.titre} (${dateFr(a.date)}, ${a.statut === "en_vigueur" ? "en vigueur" : "à suivre, pas encore en vigueur"})\n${a.resume}\nÀ faire : ${a.action}\nSource : ${a.source.nom}`,
    })),
  ];
  return fiches.map((f) => ({ ...f, version: createHash("sha256").update(JSON.stringify(f)).digest("hex").slice(0, 16) }));
}

/**
 * Met les documents de l'assistant à jour : ajouts, modifications et suppressions du Drive.
 * Seuls les fichiers changés sont relus. Appelée avant chaque réponse et à l'ouverture de l'écran.
 * Un verrou évite deux lectures en même temps ; `budgetMs` borne la durée, la suite se fait à l'appel suivant.
 */
export async function synchroniser(budgetMs = 15_000) {
  const sb = supabaseAdmin();
  const depart = Date.now();
  for (;;) {
    const { data: verrou, error } = await sb.rpc("reserver_lecture");
    if (error) throw new Error(error.message);
    if (verrou) break;
    // une autre lecture est en cours : on attend qu'elle finisse, sinon la recherche porterait sur d'anciens documents
    if (Date.now() - depart > budgetMs) return;
    await new Promise((r) => setTimeout(r, 400));
  }

  let complet = true;
  let erreur: string | null = null;
  try {
    const { data: connus, error: e } = await sb.from("assistant_documents").select("id, cle, source, version").neq("source", "direction").limit(5000);
    if (e) throw new Error(e.message);
    const version = new Map((connus ?? []).map((d) => [d.cle, d.version]));
    const supprimer = async (source: "drive" | "outil", gardes: Set<string>) => {
      const ids = (connus ?? []).filter((d) => d.source === source && !gardes.has(d.cle)).map((d) => d.id);
      for (let i = 0; i < ids.length; i += 100) {
        const { error: e2 } = await sb.from("assistant_documents").delete().in("id", ids.slice(i, i + 100));
        if (e2) throw new Error(e2.message);
      }
    };

    const fiches = fichesCockpit();
    for (const { texte, date, ...f } of fiches) {
      if (version.get(f.cle) !== f.version) await enregistrer(sb, { ...f, source: "outil", modifie_le: `${date}T00:00:00Z` }, { texte });
    }
    await supprimer("outil", new Set(fiches.map((f) => f.cle)));

    if (driveBranche()) {
      const fichiers = await listerFichiers();
      await supprimer("drive", new Set(fichiers.map((f) => `drive:${f.id}`)));
      const aLire = fichiers.filter((f) => version.get(`drive:${f.id}`) !== `${f.modifiedTime}|${f.name}`);
      const echecs: string[] = [];
      while (aLire.length) {
        if (Date.now() - depart > budgetMs) { complet = false; break; }
        await Promise.all(aLire.splice(0, 4).map(async (f) => {
          try {
            await enregistrer(sb, {
              cle: `drive:${f.id}`, source: "drive", titre: f.name, lien: f.webViewLink ?? `https://drive.google.com/file/d/${f.id}/view`,
              version: `${f.modifiedTime}|${f.name}`, modifie_le: f.modifiedTime,
            }, await lireFichier(f));
          } catch (e3) {
            // un fichier abîmé ne bloque pas les autres ; il sera retenté à la prochaine lecture
            console.error("Assistant, lecture d'un fichier :", (e3 as Error).message);
            echecs.push(f.name);
          }
        }));
      }
      if (echecs.length) {
        complet = false;
        erreur = `Fichier(s) non lu(s) : ${echecs.slice(0, 5).join(", ")}${echecs.length > 5 ? "…" : ""}`;
      }
    }
  } catch (e) {
    complet = false;
    erreur = (e as Error).message.slice(0, 300);
  }
  await sb.from("assistant_etat").update({ debut: null, complet, erreur, ...(complet ? { fin: new Date().toISOString() } : {}) }).eq("id", 1);
}
