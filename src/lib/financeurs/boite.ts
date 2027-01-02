import "server-only";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { FINANCEURS } from "@/data/financeurs";
import { sansInteret, type MailRecu } from "./lecture";

export type MailBoite = MailRecu & { id: string; recu_le: string; suspect: boolean };
type Serveur = { host: string; port: number; secure: boolean; user: string; pass: string };

/** Même boîte Gmail et même mot de passe d'application que l'envoi des mails : rien de plus à régler. */
export function boiteReliee(): Serveur | null {
  const { SMTP_HOST, SMTP_USER, SMTP_PASS } = process.env;
  return SMTP_HOST === "smtp.gmail.com" && SMTP_USER && SMTP_PASS ? { host: "imap.gmail.com", port: 993, secure: true, user: SMTP_USER, pass: SMTP_PASS } : null;
}

const MAX_MAILS = 25, MAX_OCTETS = 1_000_000;

/** Gmail note en tête de chaque mail si l'expéditeur est le vrai. Seul un échec net est signalé. */
const suspect = (verdicts: string) => /\bdmarc=fail\b/i.test(verdicts);

/** Mail sans version texte. Les cases d'un tableau restent séparées, sinon un numéro de facture se colle au montant. */
const enTexte = async (html: string) => (await simpleParser(`Content-Type: text/html; charset=utf-8\r\n\r\n${html.replace(/<\/t[dh]>/gi, "&nbsp;$&")}`, { skipImageLinks: true })).text ?? "";

/**
 * Lit les mails des financeurs reçus depuis une date, du plus ancien au plus récent, sans les marquer comme lus.
 * Gmail ne renvoie que les mails de ces expéditeurs ; le texte n'est ouvert que s'il est utile et pas déjà connu.
 */
export async function lireBoite(s: Serveur, depuis: Date, connus: (ids: string[]) => Promise<Set<string>>): Promise<{ mails: MailBoite[]; reste: boolean }> {
  const client = new ImapFlow({ host: s.host, port: s.port, secure: s.secure, auth: { user: s.user, pass: s.pass }, logger: false, connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 60_000 });
  client.on("error", (e: Error) => console.error("Boîte mail :", e.message)); // sans écouteur, une coupure arrêterait tout le passage
  await client.connect();
  try {
    // « Tous les messages » : un mail archivé ou rangé dans un libellé compte aussi
    const dossier = (await client.list()).find((x) => x.specialUse === "\\All")?.path ?? "INBOX";
    await client.mailboxOpen(dossier, { readOnly: true });
    const de = FINANCEURS.flatMap((f) => f.domaines).join(" OR ");
    const uids = await client.search({ gmraw: `from:(${de}) -in:sent after:${Math.floor(depuis.getTime() / 1000)}` }, { uid: true });
    if (!uids || !uids.length) return { mails: [], reste: false };
    const entetes = [];
    for await (const m of client.fetch(uids, { uid: true, envelope: true, internalDate: true }, { uid: true })) {
      const adresse = m.envelope?.from?.[0]?.address ?? "", sujet = m.envelope?.subject ?? "";
      if (m.emailId && !sansInteret(adresse, sujet)) entetes.push({ uid: m.uid, id: BigInt(m.emailId).toString(16), de: adresse, sujet, recu_le: new Date(m.internalDate ?? Date.now()).toISOString() });
    }
    const deja = await connus(entetes.map((e) => e.id));
    const neufs = entetes.filter((e) => !deja.has(e.id)).sort((a, b) => a.recu_le.localeCompare(b.recu_le));
    const mails: MailBoite[] = [];
    for (const { uid, ...e } of neufs.slice(0, MAX_MAILS)) {
      const { content } = await client.download(String(uid), undefined, { uid: true, maxBytes: MAX_OCTETS });
      // un mail illisible s'affiche quand même, à ouvrir dans Gmail : il ne bloque pas les suivants
      const lu = content && await simpleParser(content, { skipHtmlToText: true, skipTextToHtml: true }).catch(() => null);
      const verdict = lu?.headerLines.find((h) => h.key === "authentication-results" && /:\s*mx\.google\.com/i.test(h.line))?.line ?? "";
      // l'OPCO EP envoie parfois du code de page web à la place de la version texte
      const texte = lu?.text && !/<\/(div|p|td|a)>/i.test(lu.text) ? lu.text : await enTexte(lu?.html || lu?.text || "");
      mails.push({ ...e, texte, suspect: suspect(verdict) });
    }
    return { mails, reste: neufs.length > MAX_MAILS };
  } finally {
    await client.logout().catch(() => client.close());
  }
}
