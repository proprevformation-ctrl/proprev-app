import { cookies } from "next/headers";
import { lireAcces, lireSeance } from "@/lib/acces";
import { adresseIp, etatSeance, lirePasse, personnesSeance } from "@/lib/emargement";
import { empreinte } from "@/lib/signature";
import { supabaseAdmin } from "@/lib/supabase/admin";

const non = (erreur: string, status: number) => Response.json({ erreur }, { status });

export async function POST(request: Request) {
  const c = await request.json().catch(() => null) as { seance?: string; passe?: string; jeton?: string; personne?: string; signature?: string } | null;
  const image = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(c?.signature ?? ""));
  if (!c?.seance || !image || image[1].length > 500_000) return non("Signature illisible. Effacez et recommencez.", 400);
  const png = Buffer.from(image[1], "base64");
  if (png.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") return non("Signature illisible. Effacez et recommencez.", 400);

  const seance = await lireSeance(String(c.seance));
  if (!seance) return non("Séance introuvable.", 404);
  const etat = etatSeance(seance);
  if (etat === "close") return non("Cette séance est clôturée.", 409);
  if (etat !== "ouverte") return non(etat === "a_venir" ? "La signature ouvre 30 minutes avant le début." : "La journée est passée. Voyez avec votre formateur pour une feuille papier.", 409);

  const admin = supabaseAdmin();
  const { toutes } = await personnesSeance(admin, seance);
  let mode: "qr" | "tablette" | "lien";
  let personne;
  if (c.jeton) {
    const a = await lireAcces(String(c.jeton));
    if (!a) return non("Ce lien n'est plus valable.", 403);
    mode = "lien";
    personne = toutes.find((p) => p.id === a.id && p.role === a.type);
  } else {
    const m = lirePasse(seance, String(c.passe ?? ""));
    if (!m) return non("Le code a expiré. Scannez de nouveau le QR code affiché en classe.", 403);
    mode = m;
    personne = toutes.find((p) => p.cle === c.personne);
  }
  if (!personne) return non("Cette personne n'est pas inscrite à la séance.", 403);

  // en classe, un téléphone signe pour une seule personne par séance
  const boite = await cookies();
  const temoin = `sig_${seance.id.slice(0, 8)}`;
  if (mode === "qr" && boite.get(temoin) && boite.get(temoin)!.value !== personne.cle) return non("Ce téléphone a déjà signé pour une autre personne. Demandez au formateur de vous faire signer sur son appareil.", 409);

  const chemin = `emargements/${seance.id}/${crypto.randomUUID()}.png`;
  const { error: e1 } = await admin.storage.from("documents").upload(chemin, png, { contentType: "image/png" });
  if (e1) return non("Enregistrement impossible. Réessayez.", 500);
  const { error } = await admin.from("emargements").insert({
    seance_id: seance.id, [personne.role === "apprenant" ? "apprenant_id" : "formateur_id"]: personne.id, mode,
    fichier: chemin, empreinte: empreinte(png), ip: adresseIp(request.headers), agent: (request.headers.get("user-agent") ?? "").slice(0, 300),
  });
  if (error) {
    await admin.storage.from("documents").remove([chemin]);
    if (error.code === "23505") return non(`${personne.nom} a déjà signé cette séance.`, 409);
    return non(/clôturée/.test(error.message) ? "Cette séance est clôturée." : "Enregistrement impossible. Réessayez.", 409);
  }
  if (mode === "qr") boite.set(temoin, personne.cle, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 86400, path: "/" });
  return Response.json({ ok: true });
}
