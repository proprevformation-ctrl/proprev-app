import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

export type Seance = {
  id: string; session_id: string; date: string; debut: string; fin: string; formateur_id: string | null;
  secret: string; cloturee_le: string | null; cloturee_par: string | null;
};
export type ModePasse = "qr" | "tablette";

const FENETRE = 30; // le QR code change toutes les 30 secondes

function sceller(secret: string, texte: string) {
  return createHmac("sha256", secret).update(texte).digest("hex").slice(0, 32);
}
function egal(a: string, b: string) {
  return a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

export function codeQr(s: Pick<Seance, "id" | "secret">, ms = Date.now()) {
  const f = Math.floor(ms / 1000 / FENETRE);
  return `${f.toString(36)}.${sceller(s.secret, `qr|${s.id}|${f}`)}`;
}

/** Un code reste accepté 60 à 90 secondes : le temps de scanner et d'ouvrir la page. */
export function codeQrValide(s: Pick<Seance, "id" | "secret">, code: string, ms = Date.now()) {
  const [f36, sceau] = code.split(".");
  const f = parseInt(f36, 36);
  const age = Math.floor(ms / 1000 / FENETRE) - f;
  return Boolean(sceau) && age >= 0 && age <= 2 && egal(sceau, sceller(s.secret, `qr|${s.id}|${f}`));
}

/** Autorise à signer pendant quelques minutes, après un scan valide ou depuis l'appareil du formateur. */
export function creerPasse(s: Pick<Seance, "id" | "secret">, mode: ModePasse, minutes: number, ms = Date.now()) {
  const exp = ms + minutes * 60_000;
  return `${mode}.${exp}.${sceller(s.secret, `passe|${s.id}|${mode}|${exp}`)}`;
}
export function lirePasse(s: Pick<Seance, "id" | "secret">, passe: string, ms = Date.now()): ModePasse | null {
  const [mode, exp, sceau] = passe.split(".");
  if ((mode !== "qr" && mode !== "tablette") || !sceau || !(Number(exp) > ms)) return null;
  return egal(sceau, sceller(s.secret, `passe|${s.id}|${mode}|${exp}`)) ? mode : null;
}

/** Date et heure de Paris : { jour: "AAAA-MM-JJ", minutes: depuis minuit }. */
export function maintenantParis(d = new Date()) {
  const [jour, heure] = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" }).format(d).split(" ");
  const [h, m] = heure.split(":").map(Number);
  return { jour, minutes: h * 60 + m };
}

export type EtatSeance = "a_venir" | "ouverte" | "passee" | "close";
export const LIBELLES_ETAT: Record<EtatSeance, string> = { a_venir: "À venir", ouverte: "Signature ouverte", passee: "À clôturer", close: "Clôturée" };

/** La signature ouvre 30 minutes avant le début et ferme à la fin de la journée. */
export function etatSeance(s: Pick<Seance, "date" | "debut" | "cloturee_le">, d = new Date()): EtatSeance {
  if (s.cloturee_le) return "close";
  const { jour, minutes } = maintenantParis(d);
  if (s.date < jour) return "passee";
  const [h, m] = s.debut.split(":").map(Number);
  return s.date === jour && minutes >= h * 60 + m - 30 ? "ouverte" : "a_venir";
}

export const horaire = (s: Pick<Seance, "debut" | "fin">) => `${s.debut.slice(0, 5)} - ${s.fin.slice(0, 5)}`;

export type Personne = { cle: string; id: string; nom: string; role: "apprenant" | "formateur" };
export type Emargement = {
  id: string; apprenant_id: string | null; formateur_id: string | null; mode: string; fichier: string | null; empreinte: string | null;
  signe_le: string; ip: string | null; document_id: string | null; seance_id: string;
  confirme_le: string | null; confirme_par: string | null;
};

/** Un élève compte comme présent s'il a signé et si le formateur a confirmé son nom. */
export const estPresent = (e: Pick<Emargement, "apprenant_id" | "confirme_le">) => Boolean(e.apprenant_id && e.confirme_le);
export const aConfirmer = (e: Pick<Emargement, "apprenant_id" | "confirme_le">) => Boolean(e.apprenant_id && !e.confirme_le);

export const nomComplet = (p: { nom: string; prenom?: string | null }) => [p.prenom, p.nom].filter(Boolean).join(" ");

/** Personnes attendues à une séance : les apprenants inscrits et le formateur. */
export async function personnesSeance(sb: SupabaseClient, s: Pick<Seance, "session_id" | "formateur_id">) {
  const [{ data: ins }, { data: ses }] = await Promise.all([
    sb.from("session_apprenants").select("apprenants(id, nom, prenom)").eq("session_id", s.session_id),
    sb.from("sessions").select("formateur_id").eq("id", s.session_id).single(),
  ]);
  const formateurId = s.formateur_id ?? ses?.formateur_id;
  const { data: f } = formateurId ? await sb.from("formateurs").select("id, nom").eq("id", formateurId).single() : { data: null };
  const apprenants = (ins ?? []).map((i) => i.apprenants as unknown as { id: string; nom: string; prenom: string | null })
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr"))
    .map((a): Personne => ({ cle: `a:${a.id}`, id: a.id, nom: nomComplet(a), role: "apprenant" }));
  const formateur: Personne | null = f ? { cle: `f:${f.id}`, id: f.id, nom: f.nom, role: "formateur" } : null;
  return { apprenants, formateur, toutes: formateur ? [formateur, ...apprenants] : apprenants };
}

export async function emargementsSeance(sb: SupabaseClient, seanceId: string) {
  const { data, error } = await sb.from("emargements").select("id, seance_id, apprenant_id, formateur_id, mode, fichier, empreinte, signe_le, ip, document_id, confirme_le, confirme_par")
    .eq("seance_id", seanceId).is("annule_le", null).order("signe_le");
  if (error) throw new Error(error.message);
  return data as Emargement[];
}
export const cleEmargement = (e: Pick<Emargement, "apprenant_id" | "formateur_id">) => (e.apprenant_id ? `a:${e.apprenant_id}` : `f:${e.formateur_id}`);

/** Empreinte de la liste des signatures et des présences confirmées : toute modification ultérieure se verrait. */
export function empreinteListe(l: Emargement[]) {
  const lignes = l.map((e) => [e.id, cleEmargement(e), e.mode, e.empreinte ?? e.document_id, new Date(e.signe_le).toISOString(), ...(e.confirme_le ? [new Date(e.confirme_le).toISOString(), e.confirme_par] : [])].join("|")).sort();
  return createHash("sha256").update(lignes.join("\n")).digest("hex");
}

/** Fige une séance et l'empreinte de ses signatures. Renvoie false si elle vient d'être clôturée. */
export async function figerSeance(admin: SupabaseClient, id: string, par: string) {
  const liste = await emargementsSeance(admin, id);
  const { data, error } = await admin.from("seances").update({ cloturee_le: new Date().toISOString(), cloturee_par: par, empreinte_cloture: empreinteListe(liste) })
    .eq("id", id).is("cloturee_le", null).select("id");
  if (error || !data?.length) return null;
  // une signature arrivée au même instant doit entrer dans l'empreinte ; après la clôture, la base n'en accepte plus
  const finale = empreinteListe(await emargementsSeance(admin, id));
  if (finale !== empreinteListe(liste)) await admin.from("seances").update({ empreinte_cloture: finale }).eq("id", id);
  return { signatures: liste.length };
}

export function adresseIp(h: Headers) {
  return (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || "inconnue";
}
