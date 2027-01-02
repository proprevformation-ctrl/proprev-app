import "server-only";
import type { PDFImage } from "pdf-lib";
import type { SupabaseClient } from "@supabase/supabase-js";
import { aConfirmer, cleEmargement, estPresent, horaire, nomComplet, type Emargement, type Seance } from "./emargement";
import { dateFr, dateHeureFr } from "./format";
import { lireOrganisme } from "./pdc/demande";
import { nb } from "./pdc/convention";
import { nouveauPapier, type Cellule } from "./pdc/papier";
import { dureeMinutes } from "./pdc/regles";
import { supabaseAdmin } from "./supabase/admin";

type Apprenant = { id: string; nom: string; prenom: string | null; entreprises: { nom: string } | null };
type Ligne = Emargement & { annule_le: string | null; apprenants: Apprenant | null; formateurs: { nom: string } | null };
type Demi = Omit<Seance, "secret"> & { empreinte_cloture: string | null; formateurs: { nom: string } | null; emargements: Ligne[] };

async function telecharger(chemin: string) {
  const { data } = await supabaseAdmin().storage.from("documents").download(chemin);
  if (!data) throw new Error("Une signature ou une feuille papier n'a pas pu être lue. Réessayez.");
  return new Uint8Array(await data.arrayBuffer());
}

/**
 * Feuilles d'émargement signées, présentées comme une feuille papier : un jour par feuille, matin et après-midi.
 * Seules les demi-journées clôturées y sont : avant, une signature peut encore changer. Null s'il n'y en a aucune.
 */
export async function feuillesSignees(sb: SupabaseClient, id: string, du = "0001-01-01", au = "9999-12-31") {
  const [{ data: s }, { data: ins, error: e1 }, { data, error: e2 }] = await Promise.all([
    sb.from("sessions").select("intitule, lieu, distanciel, organismes(*), formateurs(nom)").eq("id", id).maybeSingle(),
    sb.from("session_apprenants").select("apprenants(id, nom, prenom, entreprises(nom))").eq("session_id", id),
    sb.from("seances").select("id, session_id, date, debut, fin, formateur_id, cloturee_le, cloturee_par, empreinte_cloture, formateurs(nom), emargements(*, apprenants(id, nom, prenom, entreprises(nom)), formateurs(nom))")
      .eq("session_id", id).gte("date", du).lte("date", au).not("cloturee_le", "is", null).order("date").order("debut"),
  ]);
  if (e1 || e2) throw new Error((e1 ?? e2)!.message);
  const seances = ((data ?? []) as unknown as Demi[]).map((x) => ({ ...x, emargements: x.emargements.filter((e) => !e.annule_le) }));
  if (!s || !seances.length) return null;
  const { organisme } = lireOrganisme(s.organismes as unknown as Parameters<typeof lireOrganisme>[0]);
  const formateurSession = (s.formateurs as unknown as { nom: string } | null)?.nom;
  const vide = "à compléter", pdf = await nouveauPapier(`Feuille d'émargement ${s.intitule}`, { ...organisme, denomination: organisme.denomination || "PROPREV FORMATION", siret: organisme.siret || vide, nda: organisme.nda || vide, region: organisme.region || "" }), { texte } = pdf;

  const images = new Map<string, PDFImage>(), aLire = seances.flatMap((x) => x.emargements).filter((e) => e.fichier);
  for (let i = 0; i < aLire.length; i += 12) await Promise.all(aLire.slice(i, i + 12).map(async (e) => { images.set(e.id, await pdf.doc.embedPng(await telecharger(e.fichier!))); }));
  const heure = (iso: string) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });
  const inscrits = (ins ?? []).map((x) => x.apprenants as unknown as Apprenant);

  for (const [k, date] of [...new Set(seances.map((x) => x.date))].entries()) {
    const jour = seances.filter((x) => x.date === date), moments = [["Matin", jour.filter((x) => x.debut < "13:00")], ["Après-midi", jour.filter((x) => x.debut >= "13:00")]] as const;
    // une personne retirée de la session après avoir signé reste sur la feuille
    const apprenants = [...new Map([...inscrits, ...jour.flatMap((x) => x.emargements.flatMap((e) => (e.apprenants ? [e.apprenants] : [])))].map((a) => [a.id, a])).values()].sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
    const cellule = (l: readonly Demi[], de: (e: Ligne) => boolean): Cellule => {
      if (!l.length) return { t: "—" };
      const faits = l.flatMap((x) => x.emargements.filter(de)), e = faits[0];
      if (!e) return { t: "Absent" };
      const reserve = faits.some(aConfirmer) ? "présence non confirmée" : null;
      return e.fichier ? { images: faits.flatMap((f) => images.get(f.id) ?? []), note: `Signature électronique, ${heure(e.signe_le)}${reserve ? `\n${reserve}` : ""}` } : { t: "Signé sur papier", note: reserve ?? undefined };
    };
    const quand = (l: readonly Demi[]) => l.map(horaire).join(", ") || "—";
    // chaque page porte son en-tête : une page seule reste identifiable
    const entete = (nouvelle: boolean) => {
      if (nouvelle) pdf.nouvellePage();
      pdf.grandTitre("FEUILLE D'ÉMARGEMENT", "Signature électronique");
      texte(["Formation : ", [s.intitule]], { apres: 2 });
      texte(["Date : ", [dateFr(date)], " — Durée : ", [`${nb(jour.reduce((t, x) => t + dureeMinutes(x), 0) / 60)} h`], " — Lieu : ", [s.distanciel ? "à distance" : s.lieu ?? vide]], { apres: 8 });
    };
    const PAR_PAGE = 13, AVEC_FORMATEUR = 9;
    entete(k > 0);
    for (let i = 0; i < apprenants.length; i += PAR_PAGE) {
      if (i) entete(true);
      pdf.tableau(["Nom et prénom", "Entreprise", ...moments.map(([nom, l]) => `${nom}\n${quand(l)}`), "Heures"], apprenants.slice(i, i + PAR_PAGE).map((a) => [
        { t: nomComplet(a), gras: true }, { t: a.entreprises?.nom ?? "" }, ...moments.map(([, l]) => cellule(l, (e) => cleEmargement(e) === `a:${a.id}`)),
        { t: `${nb(jour.filter((x) => x.emargements.some((e) => e.apprenant_id === a.id && estPresent(e))).reduce((t, x) => t + dureeMinutes(x), 0) / 60)} h` },
      ]), [125, 95, 118, 118, 42], 37);
    }
    if ((apprenants.length % PAR_PAGE || (apprenants.length ? PAR_PAGE : 0)) > AVEC_FORMATEUR) entete(true);
    const nomFormateur = [...new Set(jour.map((x) => x.emargements.find((e) => e.formateur_id)?.formateurs?.nom ?? x.formateurs?.nom ?? formateurSession).filter(Boolean))].join("\n");
    pdf.tableau(["Formateur", ...moments.map(([nom]) => nom)], [[{ t: nomFormateur, gras: true }, ...moments.map(([, l]) => cellule(l, (e) => !!e.formateur_id))]], [220, 139, 139], 40);
    texte("Document signé électroniquement (signature électronique au sens du règlement européen n° 910/2014, dit eIDAS). L'heure indiquée est celle de chaque signature. Les heures comptées sont celles où l'élève a signé et où le formateur a confirmé sa présence.", { taille: 7.5, italique: true, apres: 2 });
    for (const x of jour) texte(`${dateFr(date)}, ${horaire(x)} : clôturée par ${x.cloturee_par} le ${dateHeureFr(x.cloturee_le)}. Empreinte SHA-256 : ${x.empreinte_cloture ?? "—"}`, { taille: 6.5, apres: 1 });
    // les feuilles papier scannées de ces demi-journées suivent, pour un seul document
    const { data: papiers, error } = await sb.from("documents_session").select("fichier").eq("type", "feuille_papier").in("seance_id", jour.map((x) => x.id)).order("created_at");
    if (error) throw new Error(error.message);
    for (const d of papiers ?? []) await pdf.joindre(await telecharger(d.fichier));
  }
  return pdf.doc.save();
}
