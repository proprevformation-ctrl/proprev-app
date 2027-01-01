"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { Etat } from "@/components/FormEtat";
import type { Donnees } from "@/data/alternance";
import { LIBRE, MODELES, REGLAGES_ORGANISME, REGLAGES_SESSION } from "@/data/qualiopi";
import { moi, peutEcrire } from "@/lib/auth";
import { aujourdhuiParis } from "@/lib/dates";
import { champ, dateFr } from "@/lib/format";
import { journaliser } from "@/lib/journal";
import { inviter } from "@/lib/circuit";
import { archiver, lirePieces, remettre } from "@/lib/qualiopi/archive";
import { controlerReponses, emailValide, indicateursDuNom, lireReponses, titreDuNom } from "@/lib/qualiopi/contenu";
import { avancer, COLONNES_SESSION, contenu, lireDocument, mailRemplir, nomApprenant, type SessionQ } from "@/lib/qualiopi/suivi";
import { creerUn, inscrits, programmer, signataireDe, type Cible, type Personne } from "@/lib/qualiopi/parcours";
import { feuilleEmargement } from "@/lib/pdfSession";
import { empreinte } from "@/lib/signature";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServeur } from "@/lib/supabase/server";

type Sb = Awaited<ReturnType<typeof supabaseServeur>>;
const UUID = /^[0-9a-f-]{36}$/i, EXTENSIONS = ["pdf", "docx", "xlsx", "pptx", "png", "jpg", "jpeg"];
const uuid = (v: string | null) => (v && UUID.test(v) ? v : null);

async function gestion() {
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) throw new Error("Réservé à la direction et à la gestion.");
  return { m, sb: await supabaseServeur() };
}
async function essayer(f: () => Promise<Etat>): Promise<Etat> {
  try { return await f(); } catch (e) {
    if ((e as { digest?: string }).digest?.startsWith("NEXT_")) throw e; // redirection
    console.error("Qualiopi :", e);
    return { erreur: (e as Error).message };
  }
}
const rafraichir = (id?: string) => { revalidatePath("/qualiopi", "layout"); if (id) revalidatePath(`/qualiopi/${id}`); };

/** « Prénom Nom ; e-mail », une personne par ligne. */
function lireListe(t: string | null): Personne[] {
  return (t ?? "").split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    const p = l.split(/[;\t]/).map((x) => x.trim());
    if (!p[0] || !emailValide(p[1])) throw new Error(`Ligne à corriger : « ${l} ». Écrivez : Prénom Nom ; e-mail`);
    return { nom: p[0], email: p[1] };
  });
}
async function lireSession(sb: Sb, id: string | null) {
  if (!id) return null;
  const { data, error } = await sb.from("sessions").select(COLONNES_SESSION).eq("id", id).single();
  if (error) throw new Error(error.message);
  return data as unknown as SessionQ;
}
/** Fait partir les documents tout de suite. Au-delà de douze, la suite part toute seule dans les minutes qui viennent. */
async function lancer(ids: string[]) {
  const admin = supabaseAdmin(), echecs: string[] = [];
  for (const id of ids.slice(12)) await admin.from("documents_qualiopi").update({ statut: "programme", envoyer_le: aujourdhuiParis() }).eq("id", id);
  for (const id of ids.slice(0, 12)) {
    try { const r = await avancer(admin, id, { demande: true }); if (r.echec) echecs.push(r.echec); } catch (e) {
      echecs.push((e as Error).message);
      await admin.from("documents_qualiopi").update({ erreur: (e as Error).message.slice(0, 500) }).eq("id", id);
    }
  }
  return [...new Set(echecs)];
}

export async function creerDocuments(cle: string, sessionId: string | null, _: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { m, sb } = await gestion(), modele = Object.hasOwn(MODELES, cle) ? MODELES[cle] : null;
    if (!modele) return { erreur: "Choisissez un modèle." };
    const session = await lireSession(sb, uuid(sessionId)), bloc = Number(champ(f, "bloc")) || null, quand = champ(f, "quand"), date = champ(f, "envoyer_le");
    if (modele.parBloc && !bloc) return { erreur: "Choisissez le bloc. S'il n'y en a pas dans la liste, ajoutez les blocs dans les réglages de la session." };
    if (quand === "date" && (!date || date < aujourdhuiParis())) return { erreur: "Choisissez une date d'envoi à venir." };
    const ids = f.getAll("cible").filter((x): x is string => typeof x === "string" && UUID.test(x)), cibles: Cible[] = [];
    if (modele.pour === "aucun") cibles.push({ saisi: { nom: champ(f, "nom"), email: champ(f, "email") } });
    else {
      if (!ids.length) return { erreur: "Cochez au moins une personne." };
      const table = { apprenant: "apprenants", formateur: "formateurs", entreprise: "entreprises" }[modele.pour], cols = { apprenant: "id, nom, prenom, email, entreprise_id", formateur: "id, nom, email", entreprise: "id, nom" }[modele.pour];
      const { data, error } = await sb.from(table).select(cols).in("id", ids);
      if (error) throw new Error(error.message);
      (data as unknown as { id: string }[]).forEach((x) => cibles.push({ [modele.pour]: x } as Cible));
    }
    const o = { session, bloc: modele.parBloc ? bloc : null, envoyerLe: quand === "date" ? date : null, joints: f.getAll("joints").filter((x): x is string => typeof x === "string" && UUID.test(x)), membres: modele.membres ? lireListe(champ(f, "membres")) : [], signataire: await signataireDe(sb, session) };
    if (modele.quiSigne && !o.membres.length) return { erreur: `${modele.quiSigne} : ajoutez au moins une personne.` };
    const crees: string[] = [];
    for (const c of cibles) crees.push(await creerUn(sb, m.id, cle, { ...o, cible: c }));
    // fiche de poste, désignation : le nom de la personne dans le titre
    if (modele.quiSigne && o.membres.length === 1) await sb.from("documents_qualiopi").update({ titre: `${modele.nom} · ${o.membres[0].nom}` }).eq("id", crees[0]);
    await journaliser(sb, m.id, "document qualiopi", crees.length === 1 ? crees[0] : null, "création", { modele: cle, nombre: crees.length });
    const echecs = quand === "maintenant" ? await lancer(crees) : [];
    rafraichir();
    if (crees.length === 1) redirect(`/qualiopi/${crees[0]}`);
    const suite = quand === "maintenant" ? "envoi lancé" : quand === "date" ? `envoi programmé le ${dateFr(date)}` : "à compléter ou envoyer depuis la liste";
    return echecs.length ? { erreur: `${crees.length} documents créés, mais certains ne sont pas partis :\n${echecs.join("\n")}` } : { message: `${crees.length} documents créés, ${suite}.` };
  });
}

/** Programme, pour chaque apprenant de la session, tous les documents automatiques du parcours. On peut recommencer : rien n'est créé en double. */
export async function programmerParcours(sessionId: string, _: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { m, sb } = await gestion(), s = await lireSession(sb, uuid(sessionId));
    if (!s) return { erreur: "Session introuvable." };
    const { n, passes } = await programmer(sb, m.id, s, { alternance: f.get("alternance") === "on" });
    await journaliser(sb, m.id, "document qualiopi", null, "parcours programmé", { session: s.id, nombre: n });
    rafraichir();
    return { message: `${n ? `${n} document(s) programmé(s) : chacun partira tout seul à sa date.` : "Rien à ajouter : tout est déjà programmé."}${passes.length ? `\nDate déjà passée, à envoyer à la main si besoin : ${passes.join(", ")}.` : ""}` };
  });
}

export async function enregistrerPersonnes(id: string, _: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { sb } = await gestion(), d = await lireDocument(sb, id);
    if (!d || ["en_signature", "archive", "annule"].includes(d.statut)) return { erreur: "Ce document ne peut plus être modifié." };
    const faux: string[] = [];
    for (const p of d.participants_qualiopi) {
      const nom = champ(f, `nom.${p.id}`), email = champ(f, `email.${p.id}`);
      if (email && !emailValide(email)) { faux.push(email); continue; }
      if (nom === p.nom && email === p.email) continue;
      // une autre adresse : l'ancien lien ne marche plus et le document sera envoyé à la nouvelle
      const v = email !== p.email && p.envoye_le && !p.recu_le ? { envoye_le: null, relances: 0, derniere_relance: null, jeton: Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString("hex") } : {};
      const { error } = await sb.from("participants_qualiopi").update({ nom, email, ...v }).eq("id", p.id);
      if (error) throw new Error(error.message);
    }
    rafraichir(id);
    return faux.length ? { erreur: `Adresse à vérifier : ${faux.join(", ")}` } : { message: "Enregistré." };
  });
}

/** Partie réservée à l'organisme. */
export async function enregistrerInterne(id: string, _: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { m, sb } = await gestion(), d = await lireDocument(sb, id), p = d?.participants_qualiopi.find((x) => x.role === "proprev");
    if (!d || !p) return { erreur: "Document introuvable." };
    const { sections } = await contenu(sb, d), r = lireReponses(sections, "proprev", f), e = f.get("intention") === "brouillon" ? ["brouillon"] : controlerReponses(sections, "proprev", r);
    const { error } = await sb.from("participants_qualiopi").update({ reponses: r, recu_le: e.length ? null : new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", p.id);
    if (error) throw new Error(error.message);
    await journaliser(sb, m.id, "document qualiopi", id, "partie interne enregistrée");
    rafraichir(id);
    if (e[0] === "brouillon") return { message: "Enregistré. Vous pourrez finir plus tard." };
    return e.length ? { erreur: `Enregistré, mais il reste à corriger :\n${e.join("\n")}` } : { message: "Votre partie est complète. Passez à l'étape suivante en haut de la page." };
  });
}

const FAITS = { envoye: "Le document est envoyé. Un rappel part tous les 3 jours sans réponse.", a_traiter: "Il reste votre partie à remplir ci-dessous.", en_signature: "La demande de signature est envoyée. Les suivants recevront leur lien à leur tour.", archive: "Le document est archivé." };
export async function continuer(id: string, _e: Etat, _f: FormData): Promise<Etat> { // eslint-disable-line @typescript-eslint/no-unused-vars
  return essayer(async () => {
    const { m, sb } = await gestion();
    const r = await avancer(supabaseAdmin(), id, { demande: true });
    await journaliser(sb, m.id, "document qualiopi", id, `étape : ${r.etat}`);
    rafraichir(id);
    return r.echec ? { erreur: r.echec } : { message: FAITS[r.etat] };
  });
}

/** Renvoie le lien à la personne qu'on attend, ou le document définitif s'il est archivé. */
export async function relancer(id: string, participantId: string, _e: Etat, _f: FormData): Promise<Etat> { // eslint-disable-line @typescript-eslint/no-unused-vars
  return essayer(async () => {
    const { sb } = await gestion(), admin = supabaseAdmin(), d = await lireDocument(sb, id), p = d?.participants_qualiopi.find((x) => x.id === participantId);
    if (!d || !p) return { erreur: "Document introuvable." };
    if (!emailValide(p.email)) return { erreur: "L'adresse e-mail manque." };
    if (d.statut === "archive") {
      const { data } = await admin.storage.from("documents").download(d.fichier!);
      if (!data) return { erreur: "Fichier introuvable." };
      await remettre(admin, d, { nom: p.nom, email: p.email! }, new Uint8Array(await data.arrayBuffer()), await lirePieces(admin, d.joints));
      await admin.from("documents_qualiopi").update({ erreur: null }).eq("id", id);
    } else if (d.statut === "envoye" && !p.recu_le) {
      await mailRemplir(admin, d, p, !!p.envoye_le && !p.erreur);
      await admin.from("participants_qualiopi").update({ erreur: null, envoye_le: p.envoye_le ?? new Date().toISOString(), derniere_relance: new Date().toISOString(), expire_le: new Date(Date.now() + 60 * 864e5).toISOString() }).eq("id", p.id);
      await admin.from("documents_qualiopi").update({ erreur: null }).eq("id", id);
    } else return { erreur: "Rien à renvoyer à cette personne pour le moment." };
    rafraichir(id);
    return { message: `Mail envoyé à ${p.email}.` };
  });
}
export async function relancerSignature(id: string, signatureId: string, _e: Etat, _f: FormData): Promise<Etat> { // eslint-disable-line @typescript-eslint/no-unused-vars
  return essayer(async () => {
    const { sb } = await gestion();
    const { data: s } = await sb.from("signatures").update({ expire_le: new Date(Date.now() + 30 * 864e5).toISOString(), derniere_relance: new Date().toISOString() }).eq("id", signatureId).eq("statut", "en_attente").select("id, jeton, titre, signataire_nom, signataire_email").maybeSingle();
    if (!s) return { erreur: "Cette signature n'est plus attendue." };
    await inviter(s, true);
    rafraichir(id);
    return { message: `Rappel envoyé à ${s.signataire_email}.` };
  });
}

/** Annule la signature en cours : le document redevient modifiable. */
export async function reprendre(id: string) {
  const { m, sb } = await gestion(), d = await lireDocument(sb, id);
  if (d?.statut !== "en_signature" || !d.groupe) return;
  const { data } = await sb.from("documents_qualiopi").update({ statut: "a_traiter", groupe: null }).eq("id", id).eq("statut", "en_signature").select("id");
  if (data?.length) await sb.from("signatures").update({ statut: "annule" }).eq("groupe", d.groupe);
  await journaliser(sb, m.id, "document qualiopi", id, "signature annulée");
  rafraichir(id);
}
/** Rouvre la partie d'une personne pour qu'elle corrige ses réponses. */
export async function rouvrir(id: string, participantId: string, _e: Etat, _f: FormData): Promise<Etat> { // eslint-disable-line @typescript-eslint/no-unused-vars
  return essayer(async () => {
    const { m, sb } = await gestion(), d = await lireDocument(sb, id);
    if (!d || !["envoye", "a_traiter"].includes(d.statut)) return { erreur: "Ce document ne peut plus être corrigé." };
    const { error } = await sb.from("participants_qualiopi").update({ recu_le: null, envoye_le: null, relances: 0, derniere_relance: null }).eq("id", participantId).eq("document_id", id);
    if (error) throw new Error(error.message);
    await journaliser(sb, m.id, "document qualiopi", id, "réponses rouvertes");
    const r = await avancer(supabaseAdmin(), id, { demande: true });
    rafraichir(id);
    return r.echec ? { erreur: r.echec } : { message: "La personne reçoit de nouveau son lien, avec ses réponses à corriger." };
  });
}
export async function annuler(id: string, _: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { m, sb } = await gestion(), motif = champ(f, "motif");
    if (!motif) return { erreur: "Indiquez pourquoi : la trace est gardée." };
    const { data: d, error } = await sb.from("documents_qualiopi").update({ statut: "annule", motif, updated_at: new Date().toISOString() }).eq("id", id).select("groupe, archive_le").single();
    if (error) throw new Error(error.message);
    if (d.groupe && !d.archive_le) await sb.from("signatures").update({ statut: "annule" }).eq("groupe", d.groupe);
    await journaliser(sb, m.id, "document qualiopi", id, "annulé", { motif });
    rafraichir(id);
    return { message: "Document retiré. Il reste consultable avec son motif." };
  });
}
export async function classer(id: string, _: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { sb } = await gestion(), titre = champ(f, "titre");
    const indicateurs = [...new Set((champ(f, "indicateurs") ?? "").match(/\d+/g)?.map(Number) ?? [])].filter((n) => n >= 1 && n <= 33).sort((a, b) => a - b);
    const { error } = await sb.from("documents_qualiopi").update({ ...(titre ? { titre } : {}), indicateurs, expire_le: champ(f, "expire_le") }).eq("id", id);
    if (error) throw new Error(error.message);
    rafraichir(id);
    return { message: "Classement enregistré." };
  });
}

// ---------- Dépôt de fichiers : directement du navigateur au stockage privé, sans limite de 4 Mo ----------
export async function preparerDepot(nom: string, taille: number): Promise<{ chemin: string; jeton: string } | { erreur: string }> {
  await gestion();
  const ext = nom.split(".").at(-1)?.toLowerCase() ?? "";
  if (!EXTENSIONS.includes(ext)) return { erreur: "format non accepté (PDF, Word, Excel, PowerPoint ou image)" };
  if (taille > 45 * 1024 * 1024) return { erreur: "plus de 45 Mo" };
  const { data, error } = await supabaseAdmin().storage.from("documents").createSignedUploadUrl(`qualiopi/depots/${crypto.randomUUID()}.${ext}`);
  return error ? { erreur: error.message } : { chemin: data.path, jeton: data.token };
}
export async function enregistrerDepot(chemin: string, nom: string, sessionId: string | null): Promise<{ etat: "ajoute" | "complete" } | { erreur: string }> {
  const { m, sb } = await gestion(), admin = supabaseAdmin();
  if (!/^qualiopi\/depots\/[0-9a-f-]{36}\.[a-z]{3,4}$/.test(chemin)) return { erreur: "fichier inconnu" };
  const { data: f } = await admin.storage.from("documents").download(chemin);
  if (!f) return { erreur: "fichier non reçu" };
  const hash = empreinte(new Uint8Array(await f.arrayBuffer())), indicateurs = indicateursDuNom(nom);
  const fusionner = async () => {
    const { data: x } = await sb.from("documents_qualiopi").select("id, indicateurs").eq("empreinte", hash).is("modele", null).eq("statut", "archive").maybeSingle();
    if (!x) return false;
    await sb.from("documents_qualiopi").update({ indicateurs: [...new Set([...x.indicateurs, ...indicateurs])].sort((a, b) => a - b) }).eq("id", x.id);
    await admin.storage.from("documents").remove([chemin]);
    return true;
  };
  if (await fusionner()) return { etat: "complete" };
  const { error } = await sb.from("documents_qualiopi").insert({ titre: titreDuNom(nom), indicateurs, session_id: uuid(sessionId), statut: "archive", fichier: chemin, empreinte: hash, archive_le: new Date().toISOString(), created_by: m.id });
  if (error) { if (error.code === "23505" && await fusionner()) return { etat: "complete" }; return { erreur: error.message }; }
  return { etat: "ajoute" };
}
export async function finirDepot(nombre: number) {
  const { m, sb } = await gestion();
  await journaliser(sb, m.id, "document qualiopi", null, "fichiers déposés", { nombre });
  rafraichir();
}

type Pdf = { titre: string; chemin: string; indicateurs: number[]; sessionId: string | null };
/** Un PDF à remettre ou à faire signer : toutes les personnes sur le même exemplaire, l'une après l'autre. */
async function creerPdf(sb: Sb, par: string, x: Pdf, personnes: Personne[], signer: boolean, apprenantId: string | null = null) {
  const { data: d, error } = await sb.from("documents_qualiopi").insert({ modele: LIBRE, titre: x.titre, indicateurs: x.indicateurs, session_id: x.sessionId, apprenant_id: apprenantId, fichier: x.chemin, created_by: par }).select("id").single();
  if (error) throw new Error(error.message);
  const { error: e2 } = await sb.from("participants_qualiopi").insert(personnes.map((p, i) => ({ document_id: d.id, role: `${signer ? "membre" : "destinataire"}${i + 1}`, ordre: i + 1, ...p })));
  if (e2) { await sb.from("documents_qualiopi").delete().eq("id", d.id); throw new Error(e2.message); }
  await journaliser(sb, par, "document qualiopi", d.id, "création", { modele: LIBRE });
  return d.id as string;
}

/** PDF déposé ou déjà dans les archives, à remettre ou à faire signer par une ou plusieurs personnes. L'original archivé ne change pas : la version signée est un nouveau document. */
export async function creerLibre(_: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { m, sb } = await gestion(), titre = champ(f, "titre"), fichier = f.get("fichier"), mode = champ(f, "mode"), signer = mode !== "remettre", session = await lireSession(sb, uuid(champ(f, "session_id")));
    const cochees = f.getAll("personne").filter((x): x is string => typeof x === "string").join("\n"), vues = new Set<string>();
    const personnes = lireListe(`${cochees}\n${champ(f, "personnes") ?? ""}`).filter((p) => { const k = `${p.nom}|${p.email}`.toLowerCase(); return !vues.has(k) && vues.add(k); });
    if (!personnes.length) return { erreur: "Choisissez au moins une personne." };
    const saisis = [...new Set((champ(f, "indicateurs") ?? "").match(/\d+/g)?.map(Number).filter((n) => n >= 1 && n <= 33) ?? [])], pdfs: Pdf[] = [];

    const ids = f.getAll("archive").filter((x): x is string => typeof x === "string" && UUID.test(x));
    if (ids.length) {
      const { data, error } = await sb.from("documents_qualiopi").select("titre, fichier, indicateurs, session_id").in("id", ids).is("modele", null).eq("statut", "archive");
      if (error) throw new Error(error.message);
      for (const x of data) if (/\.pdf$/i.test(x.fichier)) pdfs.push({ titre: x.titre, chemin: x.fichier, indicateurs: saisis.length ? saisis : x.indicateurs, sessionId: session?.id ?? x.session_id });
    }
    const depose = fichier instanceof File && fichier.size > 0;
    if (!pdfs.length && !depose) return { erreur: "Déposez un PDF ou cochez un document des archives." };
    const copies = mode === "chacun" ? personnes.length : 1;
    if ((pdfs.length + (depose ? 1 : 0)) * copies > 60) return { erreur: "Plus de 60 documents d'un coup : faites-le en plusieurs fois." };
    if (depose) {
      if (!titre) return { erreur: "Donnez un titre au PDF déposé." };
      if (fichier.size > 3.9 * 1024 * 1024) return { erreur: "Le PDF dépasse 4 Mo : compressez-le, ou déposez-le d'abord dans les archives." };
      const octets = new Uint8Array(await fichier.arrayBuffer());
      if (Buffer.from(octets.slice(0, 5)).toString() !== "%PDF-") return { erreur: "Le fichier doit être un PDF." };
      const chemin = `qualiopi/depots/${crypto.randomUUID()}.pdf`, { error } = await supabaseAdmin().storage.from("documents").upload(chemin, octets, { contentType: "application/pdf" });
      if (error) throw new Error(error.message);
      pdfs.push({ titre, chemin, indicateurs: saisis, sessionId: session?.id ?? null });
    }
    const eleves = session ? await inscrits(sb, session.id) : [], meme = (a?: string | null, b?: string | null) => !!a && a.toLowerCase() === b?.toLowerCase();
    const eleve = (p: Personne) => eleves.find((a) => meme(a.email, p.email) && meme(nomApprenant(a), p.nom))?.id ?? null;
    const crees: string[] = [];
    for (const x of pdfs) {
      if (mode === "chacun") for (const p of personnes) crees.push(await creerPdf(sb, m.id, { ...x, titre: personnes.length > 1 ? `${x.titre} · ${p.nom}` : x.titre }, [p], true, eleve(p)));
      else crees.push(await creerPdf(sb, m.id, x, personnes, signer, personnes.length === 1 ? eleve(personnes[0]) : null));
    }
    const echecs = await lancer(crees);
    rafraichir();
    if (crees.length === 1) redirect(`/qualiopi/${crees[0]}`);
    const bilan = `${crees.length} documents ${signer ? "à signer" : "à remettre"} créés.${crees.length > 12 ? " Les 12 premiers sont partis, la suite part toute seule en journée." : ""}`;
    return echecs.length ? { erreur: `${bilan}\nÀ vérifier :\n${echecs.join("\n")}` } : { message: bilan };
  });
}

/** Feuille d'émargement d'un mois fini, relue et visée par le référent. Elle reprend les signatures reçues, sans rien changer aux dates ni aux présences. */
export async function viserFeuille(sessionId: string, _: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { m, sb } = await gestion(), s = await lireSession(sb, uuid(sessionId)), mois = champ(f, "mois") ?? "", [p] = lireListe(`${champ(f, "nom") ?? ""} ; ${champ(f, "email") ?? ""}`);
    if (!s || !/^\d{4}-(0[1-9]|1[0-2])$/.test(mois)) return { erreur: "Choisissez un mois." };
    const du = `${mois}-01`, au = new Date(Date.UTC(+mois.slice(0, 4), +mois.slice(5), 0)).toISOString().slice(0, 10);
    if (au >= aujourdhuiParis()) return { erreur: "Ce mois n'est pas fini : la feuille se vise une fois le mois terminé." };
    const { data: seances, error } = await sb.from("seances").select("cloturee_le").eq("session_id", s.id).gte("date", du).lte("date", au);
    if (error) throw new Error(error.message);
    if (!seances.length) return { erreur: "Aucune demi-journée ce mois-ci dans cette session." };
    const ouvertes = seances.filter((x) => !x.cloturee_le).length;
    if (ouvertes) return { erreur: `${ouvertes} demi-journée(s) de ce mois ne sont pas clôturées. Clôturez-les d'abord dans la session.` };
    const titre = `Feuille d'émargement visée, ${new Date(`${du}T12:00:00Z`).toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}`;
    const { data: deja } = await sb.from("documents_qualiopi").select("id").eq("session_id", s.id).eq("titre", titre).neq("statut", "annule").limit(1);
    if (deja?.length) return { erreur: "La feuille de ce mois est déjà visée ou en attente de signature." };
    const octets = await feuilleEmargement(sb, s.id, du, au);
    if (!octets) return { erreur: "Session introuvable." };
    const chemin = `qualiopi/depots/${crypto.randomUUID()}.pdf`, { error: e } = await supabaseAdmin().storage.from("documents").upload(chemin, octets, { contentType: "application/pdf" });
    if (e) throw new Error(e.message);
    const id = await creerPdf(sb, m.id, { titre, chemin, indicateurs: [9, 15], sessionId: s.id }, [p], true), echecs = await lancer([id]);
    rafraichir();
    return echecs.length ? { erreur: echecs.join("\n") } : { message: `Demande de visa envoyée à ${p.nom}.` };
  });
}
/** Version papier signée puis scannée : elle devient la version archivée. */
export async function deposerPapier(id: string, _: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { m, sb } = await gestion(), fichier = f.get("fichier"), d = await lireDocument(sb, id);
    if (!d || ["archive", "annule"].includes(d.statut)) return { erreur: "Ce document est déjà archivé ou annulé." };
    if (!(fichier instanceof File) || !fichier.size || fichier.size > 3.9 * 1024 * 1024) return { erreur: "Choisissez un PDF de 4 Mo au plus." };
    const octets = new Uint8Array(await fichier.arrayBuffer());
    if (Buffer.from(octets.slice(0, 5)).toString() !== "%PDF-") return { erreur: "Le fichier doit être un PDF." };
    if (d.groupe) await sb.from("signatures").update({ statut: "annule" }).eq("groupe", d.groupe).neq("statut", "signe");
    await archiver(supabaseAdmin(), id, octets);
    await journaliser(sb, m.id, "document qualiopi", id, "version papier déposée");
    rafraichir(id);
    return { message: "La version papier est archivée." };
  });
}

// ---------- Réglages ----------
const lireReglages = (champs: { k: string }[], f: FormData) => Object.fromEntries(champs.flatMap(({ k }) => { const v = champ(f, k); return v ? [[k, v.replace(/\r\n/g, "\n").slice(0, 8000)]] : []; }));
export async function enregistrerReglages(table: "organismes" | "sessions", id: string, _: Etat, f: FormData): Promise<Etat> {
  return essayer(async () => {
    const { m, sb } = await gestion();
    if (table !== "organismes" && table !== "sessions") return { erreur: "Réglage inconnu." };
    const v = lireReglages(table === "organismes" ? REGLAGES_ORGANISME : REGLAGES_SESSION, f) as Donnees;
    for (const k of ["signataire_email", "contact_email"]) if (v[k] && !emailValide(v[k])) return { erreur: `Adresse à vérifier : ${v[k]}` };
    const { error } = await sb.from(table).update({ qualiopi_infos: v }).eq("id", id);
    if (error) throw new Error(error.message);
    await journaliser(sb, m.id, table === "organismes" ? "organisme" : "session", id, "réglages Qualiopi");
    rafraichir();
    return { message: "Enregistré." };
  });
}
