import { supabaseAdmin } from "@/lib/supabase/admin";
import { envoyerMail } from "@/lib/mail";
import { apposerSignature, empreinte } from "@/lib/signature";
import { finirCircuit, inviterSuivant } from "@/lib/circuit";

export async function POST(request: Request, ctx: RouteContext<"/api/signer/[jeton]">) {
  const { jeton } = await ctx.params;
  const corps = await request.json().catch(() => null) as { signature?: string; accord?: boolean } | null;
  if (!corps?.accord) return Response.json({ erreur: "Cochez la case d'accord avant de signer." }, { status: 400 });
  const m = /^data:image\/png;base64,(.+)$/.exec(corps.signature ?? "");
  if (!m || m[1].length > 2_000_000) return Response.json({ erreur: "Signature illisible." }, { status: 400 });

  const admin = supabaseAdmin();
  const { data: s } = await admin.from("signatures").select("*").eq("jeton", jeton).maybeSingle();
  if (!s || s.statut !== "en_attente" || new Date(s.expire_le) < new Date()) return Response.json({ erreur: "Ce lien n'est plus valable." }, { status: 410 });

  const { data: fichier, error } = await admin.storage.from("documents").download(s.fichier_original);
  if (error || !fichier) return Response.json({ erreur: "Document introuvable." }, { status: 500 });
  const original = new Uint8Array(await fichier.arrayBuffer());
  if (empreinte(original) !== s.empreinte_originale) return Response.json({ erreur: "Le document a été modifié depuis l'envoi : signature refusée." }, { status: 409 });

  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "inconnue";
  const agent = request.headers.get("user-agent") ?? "inconnu";
  const signeLe = new Date();
  const signe = await apposerSignature(original, Buffer.from(m[1], "base64"), {
    titre: s.titre, signataire: s.signataire_nom, email: s.signataire_email, signeLe, ip, agent,
    empreinteOriginale: s.empreinte_originale, reference: s.id, zone: s.zone,
  });
  const chemin = s.groupe ? s.fichier_original.replace(/[^/]+$/, `signe-${s.ordre}.pdf`) : s.fichier_original.replace(/original\.pdf$/, "signe.pdf");
  const { error: e2 } = await admin.storage.from("documents").upload(chemin, signe, { contentType: "application/pdf", upsert: true });
  if (e2) return Response.json({ erreur: "Enregistrement impossible." }, { status: 500 });

  // ne passe en « signé » que si la demande est toujours en attente (pas de double signature)
  const { data: maj } = await admin.from("signatures").update({
    statut: "signe", fichier_signe: chemin, empreinte_signee: empreinte(signe), signe_le: signeLe.toISOString(), ip_signature: ip, agent_signature: agent,
  }).eq("id", s.id).eq("statut", "en_attente").select("id");
  if (!maj?.length) return Response.json({ erreur: "Déjà signé." }, { status: 409 });
  await admin.from("journal").insert({ qui: null, objet: "signature", objet_id: s.id, action: "signée", details: { ip } });
  // document à plusieurs signataires : au suivant, ou copie finale à tous
  if (s.groupe) {
    if (!(await inviterSuivant(admin, s.groupe, s.ordre, chemin, empreinte(signe)))) await finirCircuit(admin, s.groupe, signe);
    return Response.json({ ok: true });
  }
  if (s.dossier_id) await admin.from("taches").insert({ titre: `Document signé : ${s.titre} (${s.signataire_nom})`, dossier_id: s.dossier_id, responsable: s.created_by, statut: "a_faire" });

  try {
    await envoyerMail({
      a: s.signataire_email,
      sujet: `Document signé : ${s.titre}`,
      texte: `Bonjour ${s.signataire_nom},\n\nVous avez signé « ${s.titre} » le ${signeLe.toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}. Vous trouverez votre copie signée en pièce jointe.\n\nBien cordialement,\nL'équipe Proprev Formation`,
      pieces: [{ nom: `${s.titre.replace(/[^\p{L}\p{N} _-]/gu, "").slice(0, 80) || "document"} - signé.pdf`, contenu: Buffer.from(signe), type: "application/pdf" }],
    });
  } catch {
    // la signature est enregistrée même si la copie n'a pas pu partir
  }
  return Response.json({ ok: true });
}
