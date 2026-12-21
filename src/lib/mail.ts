import "server-only";
import nodemailer from "nodemailer";

export type PieceJointe = { nom: string; contenu: Buffer; type?: string };
export type Mail = { a: string; cc?: string | null; sujet: string; texte: string; pieces?: PieceJointe[] };

/**
 * Envoi d'un e-mail.
 * - Si SMTP_HOST est réglé (ex. Gmail avec un mot de passe d'application), le mail part de cette boîte
 *   et apparaît dans ses « Envoyés ».
 * - Sinon, si BREVO_API_KEY est réglé, il part par Brevo (offre gratuite : 300 mails par jour).
 */
export async function envoyerMail(m: Mail) {
  const expediteur = process.env.MAIL_EXPEDITEUR; // ex. "Proprev Formation <contact@proprev.fr>"
  if (!expediteur) throw new Error("MAIL_EXPEDITEUR n'est pas réglé.");
  const destinataires = m.a.split(/[;,]/).map((x) => x.trim()).filter(Boolean);
  const copies = (m.cc ?? "").split(/[;,]/).map((x) => x.trim()).filter(Boolean);

  if (process.env.SMTP_HOST) {
    const transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT ?? 465),
      secure: Number(process.env.SMTP_PORT ?? 465) === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
    await transport.sendMail({
      from: expediteur, to: destinataires, cc: copies, subject: m.sujet, text: m.texte,
      attachments: m.pieces?.map((p) => ({ filename: p.nom, content: p.contenu, contentType: p.type })),
    });
    return;
  }

  if (process.env.BREVO_API_KEY) {
    const match = /^(.*)<(.+)>$/.exec(expediteur);
    const sender = match ? { name: match[1].trim(), email: match[2].trim() } : { email: expediteur };
    const r = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": process.env.BREVO_API_KEY, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender,
        to: destinataires.map((email) => ({ email })),
        ...(copies.length ? { cc: copies.map((email) => ({ email })) } : {}),
        subject: m.sujet,
        textContent: m.texte,
        ...(m.pieces?.length ? { attachment: m.pieces.map((p) => ({ name: p.nom, content: p.contenu.toString("base64") })) } : {}),
      }),
    });
    if (!r.ok) throw new Error(`Brevo ${r.status} : ${await r.text()}`);
    return;
  }

  throw new Error("Aucun service d'envoi configuré (SMTP_HOST ou BREVO_API_KEY).");
}
