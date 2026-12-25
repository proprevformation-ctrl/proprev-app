import { BLOCS_CONNUS, type Bloc, type Champ, type Grille, type Lignes, type Modele, type Role, type Section } from "@/data/qualiopi";

export type Reponses = Record<string, string>;
export type Variables = Record<string, string>;
/** Section prête à afficher : variables remplacées, lignes des grilles connues. */
export type GrillePrete = Omit<Grille, "lignes"> & { lignes: string[] };
export type BlocPret = Exclude<Bloc, Grille> | GrillePrete;
export type SectionPrete = Omit<Section, "blocs"> & { blocs: BlocPret[] };

export const estChamp = (b: BlocPret): b is Champ => "k" in b;
export const estGrille = (b: BlocPret): b is GrillePrete => "grille" in b;
export const estLignes = (b: BlocPret): b is Lignes => "colonnes" in b;

/** « Bloc 1 : titre » suivi de ses compétences, une par ligne avec un tiret. */
export function lireBlocs(texte?: string | null, rncp?: string | null) {
  const blocs: { titre: string; competences: string[] }[] = [];
  for (const l of (texte?.trim() || BLOCS_CONNUS[rncp?.replace(/\D/g, "") ?? ""] || "").split("\n").map((x) => x.trim()).filter(Boolean)) {
    const m = /^[-•*–]\s*(.+)$/.exec(l);
    if (!m) blocs.push({ titre: l, competences: [] });
    else { if (!blocs.length) blocs.push({ titre: "Compétences", competences: [] }); blocs.at(-1)!.competences.push(m[1]); }
  }
  return blocs;
}

/** Un objectif par ligne, avec ou sans tiret. */
export const lireObjectifs = (t?: string | null) => (t ?? "").split("\n").map((x) => x.trim().replace(/^[-•*–]\s*/, "")).filter(Boolean);

const VIDE = "à préciser";
export function developper(m: Modele, v: Variables, blocs: ReturnType<typeof lireBlocs>, bloc: number | null, stagiaires: string[] = []): { sections: SectionPrete[]; manques: string[] } {
  const manques = new Set<string>();
  const t = (s: string) => s.replace(/\{(\w+)\}/g, (_, k: string) => { if (v[k]) return v[k]; manques.add(k); return VIDE; });
  const lignes = (l: Grille["lignes"]) => {
    if (Array.isArray(l)) return l.map(t);
    if (l === "objectifs" || l === "stagiaires") {
      const x = l === "stagiaires" ? stagiaires : lireObjectifs(v.objectifs);
      if (!x.length) manques.add(l);
      return x;
    }
    const r = l === "blocs" ? blocs.map((b) => b.titre) : l === "bloc" ? blocs[(bloc ?? 0) - 1]?.competences ?? [] : blocs.flatMap((b) => b.competences.length ? b.competences : [b.titre]);
    if (!r.length) manques.add("blocs");
    return r;
  };
  const sections = m.sections.map((s) => ({ ...s, titre: t(s.titre), blocs: s.blocs.map((b): BlocPret => {
    if ("p" in b) return { p: t(b.p) };
    if ("ul" in b) return { ul: b.ul.map(t) };
    if ("info" in b) return { info: b.info.map(([a, c]) => [a, t(c)] as [string, string]).filter(([, c]) => !c.startsWith("Non renseigné")) };
    if ("grille" in b) return { ...b, lignes: lignes(b.lignes) };
    return b;
  }) }));
  return { sections, manques: [...manques] };
}

/** Rôles qui ont quelque chose à remplir, dans l'ordre du document. */
export const remplissent = (m: Modele) => [...new Set(m.sections.flatMap((s) => (s.role ? [s.role] : [])))];

const blocsDe = (sections: SectionPrete[], role: Role) => sections.filter((s) => s.role === role).flatMap((s) => s.blocs);

/** Lit le formulaire d'une personne : seulement les champs prévus pour elle, et seulement les choix proposés. */
export function lireReponses(sections: SectionPrete[], role: Role, f: FormData): Reponses {
  const r: Reponses = {};
  const mettre = (k: string, max: number, options?: string[]) => {
    const v = f.get(k);
    const x = typeof v === "string" ? v.replace(/\r\n/g, "\n").trim().slice(0, max) : "";
    if (x && (!options || options.includes(x))) r[k] = x;
  };
  for (const b of blocsDe(sections, role)) {
    if (estGrille(b)) b.lignes.forEach((_, i) => mettre(`${b.grille}.${i}`, 100, b.options));
    else if (estLignes(b)) for (let i = 0; i < b.n; i++) b.colonnes.forEach((_, j) => mettre(`${b.lignes}.${i}.${j}`, 300));
    else if (estChamp(b)) {
      if (b.type === "cases") { const x = f.getAll(b.k).filter((o): o is string => typeof o === "string" && b.options!.includes(o)); if (x.length) r[b.k] = x.join("\n"); }
      else if (b.type !== "fichier") mettre(b.k, b.type === "long" ? 5000 : 400, b.options);
    }
  }
  return r;
}

/** Ce qui manque ou n'est pas correct, en clair. `pieces` : clés des fichiers déjà reçus. */
export function controlerReponses(sections: SectionPrete[], role: Role, r: Reponses, pieces: string[] = []): string[] {
  const e: string[] = [];
  for (const b of blocsDe(sections, role)) {
    if (estGrille(b)) { if (!b.facultatif && b.options.length && b.lignes.some((_, i) => !r[`${b.grille}.${i}`])) e.push(`${b.l ?? "Tableau de réponses"} : répondez à chaque ligne.`); }
    else if (estChamp(b)) {
      const v = b.type === "fichier" ? (pieces.includes(b.k) ? "ok" : "") : r[b.k], requis = b.requis || (b.si && r[b.si[0]] === b.si[1]);
      if (!v) { if (requis) e.push(`${b.l} : à remplir.`); }
      else if (b.type === "email" && !emailValide(v)) e.push(`${b.l} : adresse e-mail à vérifier.`);
      else if (b.type === "date" && !dateValide(v)) e.push(`${b.l} : date à vérifier.`);
      else if (b.type === "nombre" && !/^\d+([.,]\d+)?$/.test(v.replace(/\s/g, ""))) e.push(`${b.l} : indiquez un nombre.`);
    }
  }
  return e;
}
export const emailValide = (v?: string | null) => !!v && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(v);
export const dateValide = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(new Date(v).getTime()) && new Date(v).toISOString().startsWith(v);

/** Indicateurs lus dans le nom d'un fichier ou de son dossier : « INDI 23 24 25 VEILLE/indi_23_24_25_Registre.pdf ». */
export function indicateursDuNom(chemin: string): number[] {
  const n = new Set<number>();
  for (const m of chemin.matchAll(/(?:^|[/_ \-])ind(?:i|ic|icateurs?)?[\s_.\-]*((?:\d{1,2}(?!\d)[\s_.,\-]*)+)/gi)) for (const x of m[1].match(/\d{1,2}/g) ?? []) if (+x >= 1 && +x <= 33) n.add(+x);
  return [...n].sort((a, b) => a - b);
}
export function titreDuNom(chemin: string) {
  const nom = chemin.split("/").at(-1)!.replace(/\.[a-z0-9]{2,5}$/i, "");
  return nom.replace(/^(?:\d{2}_)?(?:indi(?:_\d{1,2})+_)?/i, "").replace(/_+/g, " ").trim() || nom;
}
/** Nom sans caractère gênant pour un fichier ou un dossier. */
export const nomFichier = (t: string, max = 90) => t.replace(/[^\p{L}\p{N} _.,()'-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, max).replace(/[. ]+$/, "") || "document";
