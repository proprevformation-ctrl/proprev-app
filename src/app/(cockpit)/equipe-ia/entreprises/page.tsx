import Link from "next/link";
import { CIBLES, TAILLES } from "@/data/cibles";
import { chercherProspects } from "@/lib/annuaire";
import { moi } from "@/lib/auth";
import { supabaseServeur } from "@/lib/supabase/server";
import { ListeProspects } from "../Formulaires";

export default async function RechercheEntreprises({ searchParams }: PageProps<"/equipe-ia/entreprises">) {
  const m = await moi();
  if (m.role === "formateur") return <p className="message alerte">Cette page est réservée à l&apos;équipe administrative et commerciale.</p>;
  const q = await searchParams;
  const texte = (k: string) => (typeof q[k] === "string" ? (q[k] as string).trim().toUpperCase() : "");
  const cible = CIBLES.find((c) => c.code.toUpperCase() === texte("cible"));
  const taille = TAILLES.find((t) => t.code === texte("taille")) ?? TAILLES[1];
  const departement = texte("departement") || "91";
  const page = Math.min(Math.max(Number.parseInt(texte("page")) || 1, 1), 100);
  const valide = /^(\d{2}|2[AB]|97\d)$/.test(departement);
  const res = cible && valide ? await chercherProspects({ naf: cible.naf, departement, taille: taille.code, page }).catch((e) => { console.error("annuaire", e); return null; }) : undefined;
  let connus = new Set<string>();
  if (res?.fiches.length) {
    const { data } = await (await supabaseServeur()).from("entreprises").select("siret").in("siret", res.fiches.map((f) => f.siret));
    connus = new Set((data ?? []).map((x) => x.siret));
  }
  const lien = (p: number) => `/equipe-ia/entreprises?${new URLSearchParams({ cible: cible?.code ?? "", departement, taille: taille.code, page: String(p) })}`;
  return (
    <>
      <div className="entete">
        <div><div className="surtitre"><Link href="/equipe-ia">Équipe IA</Link></div><h1>Chercher des entreprises</h1></div>
        <p>Dans l&apos;annuaire officiel de l&apos;État. Les entreprises opposées à la prospection sont écartées.</p>
      </div>
      <form className="panneau form">
        <label className="plein">Pour quelle offre ?<select name="cible" defaultValue={cible?.code ?? "gotrm"}>{CIBLES.map((c) => <option key={c.code} value={c.code}>{c.nom}</option>)}</select></label>
        <label>Département<input name="departement" defaultValue={departement} maxLength={3} required /></label>
        <label>Taille<select name="taille" defaultValue={taille.code}>{TAILLES.map((t) => <option key={t.code} value={t.code}>{t.nom}</option>)}</select></label>
        <div className="plein"><button className="bouton principal">Chercher</button></div>
      </form>
      {!valide && <p className="message erreur">Écrivez un numéro de département, par exemple 91.</p>}
      {res === null && <p className="message erreur">L&apos;annuaire officiel ne répond pas. Réessayez dans quelques minutes.</p>}
      {res && <>
        <ListeProspects key={lien(page)} fiches={res.fiches.map((f) => ({ ...f, connu: connus.has(f.siret) }))} total={res.total} offre={cible!.nom} />
        <div className="barre">
          {page > 1 && <Link className="bouton" href={lien(page - 1)}>Page précédente</Link>}
          {page * 25 < res.total && page < 100 && <Link className="bouton" href={lien(page + 1)}>Page suivante</Link>}
        </div>
      </>}
    </>
  );
}
