"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { unzip } from "fflate";
import { createClient } from "@supabase/supabase-js";
import { enregistrerDepot, finirDepot, preparerDepot } from "../actions";

type F = { nom: string; octets: Blob };
const TYPES: Record<string, string> = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg" };
const MAX = 600 * 1024 * 1024;

/** Ouvre un zip dans le navigateur, en gardant le nom des dossiers (ils donnent l'indicateur). */
function ouvrirZip(z: File): Promise<F[]> {
  return new Promise((ok, non) => {
    z.arrayBuffer().then((b) => {
      let total = 0;
      unzip(new Uint8Array(b), { filter: (f) => { const garder = !f.name.endsWith("/") && !/(^|\/)(__MACOSX|\.)/.test(f.name); if (garder) total += f.originalSize; return garder && total <= MAX; } },
        (e, l) => e ? non(new Error("Ce zip ne s'ouvre pas.")) : total > MAX ? non(new Error("Ce zip est trop gros : déposez-le en plusieurs fois.")) : ok(Object.entries(l).map(([nom, o]) => ({ nom, octets: new Blob([o as Uint8Array<ArrayBuffer>], { type: TYPES[nom.split(".").at(-1)!.toLowerCase()] ?? "application/octet-stream" }) }))));
    }, non);
  });
}

export default function Depot({ sessions, session }: { sessions: { id: string; nom: string }[]; session: string }) {
  const [choisie, setChoisie] = useState(session), [avance, setAvance] = useState<string | null>(null), [fin, setFin] = useState<{ ok: string; refus: string[] } | null>(null), routeur = useRouter();
  async function deposer(l: FileList | null) {
    if (!l?.length) return;
    setFin(null); setAvance("Lecture des fichiers…");
    const refus: string[] = [], fichiers: F[] = [];
    for (const f of l) {
      try { if (/\.zip$/i.test(f.name)) fichiers.push(...(await ouvrirZip(f))); else fichiers.push({ nom: f.webkitRelativePath || f.name, octets: f }); } catch (e) { refus.push(`${f.name} : ${(e as Error).message}`); }
    }
    const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
    let ajoutes = 0, completes = 0;
    for (const [i, f] of fichiers.entries()) {
      setAvance(`Fichier ${i + 1} sur ${fichiers.length}…`);
      try {
        const p = await preparerDepot(f.nom, f.octets.size);
        if ("erreur" in p) { refus.push(`${f.nom} : ${p.erreur}`); continue; }
        const { error } = await sb.storage.from("documents").uploadToSignedUrl(p.chemin, p.jeton, f.octets, { contentType: f.octets.type || "application/octet-stream" });
        if (error) { refus.push(`${f.nom} : ${error.message}`); continue; }
        const r = await enregistrerDepot(p.chemin, f.nom, choisie || null);
        if ("erreur" in r) refus.push(`${f.nom} : ${r.erreur}`); else if (r.etat === "ajoute") ajoutes++; else completes++;
      } catch { refus.push(`${f.nom} : connexion interrompue`); }
    }
    if (ajoutes + completes) await finirDepot(ajoutes + completes);
    setAvance(null); setFin({ ok: `${ajoutes} document(s) archivé(s).${completes ? ` ${completes} fichier(s) déjà présents : seuls leurs indicateurs ont été ajoutés.` : ""}`, refus });
    routeur.refresh();
  }
  return (
    <section className="panneau" style={{ display: "grid", gap: 12 }}>
      <h2>Déposer des documents existants</h2>
      <p>Choisissez vos fichiers ou un zip entier. Le Cockpit lit l&apos;indicateur dans le nom du fichier ou du dossier (« INDI 9… », « indi_12_14_… ») et ne garde qu&apos;une fois un fichier présent dans plusieurs dossiers.</p>
      <div className="barre">
        <select value={choisie} onChange={(e) => setChoisie(e.target.value)} aria-label="Session de ces documents" style={{ width: "auto", flex: "0 1 320px" }}><option value="">Documents de l&apos;organisme, sans session</option>{sessions.map((s) => <option key={s.id} value={s.id}>{s.nom}</option>)}</select>
        <label className="bouton">{avance ?? "Choisir les fichiers ou le zip"}<input type="file" className="cache" multiple disabled={!!avance} accept=".zip,.pdf,.docx,.xlsx,.pptx,.png,.jpg,.jpeg" onChange={(e) => { deposer(e.target.files); }} /></label>
      </div>
      {avance && <p className="discret" role="status">Gardez cette page ouverte pendant le dépôt.</p>}
      {fin && <><p className="message ok" role="status">{fin.ok}</p>{fin.refus.length > 0 && <p className="message erreur" style={{ whiteSpace: "pre-line" }}>{`Non déposés :\n${fin.refus.join("\n")}`}</p>}</>}
    </section>
  );
}
