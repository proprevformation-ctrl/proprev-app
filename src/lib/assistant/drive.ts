import "server-only";
import * as XLSX from "xlsx";

/**
 * Lecture du dossier Google Drive partagé avec le compte de service du Cockpit.
 * Le compte ne voit que ce dossier, en lecture seule : le reste du Drive lui est fermé.
 */
export type FichierDrive = { id: string; name: string; mimeType: string; modifiedTime: string; size?: string; webViewLink?: string };

const DOSSIER = "application/vnd.google-apps.folder";
const TAILLE_MAX = 15 * 1024 * 1024;

const PORTEE = "https://www.googleapis.com/auth/drive.readonly";

export const driveBranche = () => Boolean(process.env.GOOGLE_COMPTE_EMAIL && process.env.GOOGLE_FOURNISSEUR && process.env.DRIVE_DOSSIER_ASSISTANT);

/** Preuve d'identité que Vercel remet au site à chaque requête (OIDC) ; en local, `vercel env pull` la fournit. */
function preuveVercel() {
  const vercel = (globalThis as { [cle: symbol]: { get?: () => { headers?: Record<string, string> } | undefined } | undefined })[Symbol.for("@vercel/request-context")];
  const preuve = vercel?.get?.()?.headers?.["x-vercel-oidc-token"] ?? process.env.VERCEL_OIDC_TOKEN;
  if (!preuve) throw new Error("Vercel n'a pas fourni la preuve d'identité du site.");
  return preuve;
}

async function demander(url: string, corps: object, autorisation?: string) {
  const r = await fetch(url, {
    method: "POST", body: JSON.stringify(corps), signal: AbortSignal.timeout(10_000), cache: "no-store",
    headers: { "content-type": "application/json", ...(autorisation ? { authorization: `Bearer ${autorisation}` } : {}) },
  });
  if (!r.ok) throw new Error(`Google refuse la connexion (${r.status}).`);
  return r.json();
}

let jeton: { valeur: string; expire: number } | null = null;

/** Aucune clé enregistrée : Google échange la preuve de Vercel contre un accès d'une heure au compte de service. */
async function jetonAcces() {
  if (jeton && jeton.expire > Date.now() + 60_000) return jeton.valeur;
  const echange = await demander("https://sts.googleapis.com/v1/token", {
    grantType: "urn:ietf:params:oauth:grant-type:token-exchange",
    audience: `//iam.googleapis.com/${process.env.GOOGLE_FOURNISSEUR}`,
    scope: "https://www.googleapis.com/auth/cloud-platform",
    requestedTokenType: "urn:ietf:params:oauth:token-type:access_token",
    subjectTokenType: "urn:ietf:params:oauth:token-type:jwt",
    subjectToken: preuveVercel(),
  }) as { access_token: string };
  const acces = await demander(
    `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${encodeURIComponent(process.env.GOOGLE_COMPTE_EMAIL!)}:generateAccessToken`,
    { scope: [PORTEE], lifetime: "3600s" }, echange.access_token,
  ) as { accessToken: string; expireTime: string };
  jeton = { valeur: acces.accessToken, expire: Date.parse(acces.expireTime) };
  return jeton.valeur;
}

async function appel(chemin: string) {
  const r = await fetch(`https://www.googleapis.com/drive/v3/${chemin}`, {
    headers: { authorization: `Bearer ${await jetonAcces()}` }, signal: AbortSignal.timeout(20_000), cache: "no-store",
  });
  if (!r.ok) throw new Error(`Google Drive répond ${r.status}.`);
  return r;
}

/** Tous les fichiers du dossier, sous-dossiers compris. Échoue en bloc si une page manque : une liste partielle ferait croire à des suppressions. */
export async function listerFichiers(): Promise<FichierDrive[]> {
  const racine = process.env.DRIVE_DOSSIER_ASSISTANT!;
  // un dossier non partagé donne une liste vide, sans erreur : on vérifie d'abord qu'il est visible
  await appel(`files/${encodeURIComponent(racine)}?fields=id&supportsAllDrives=true`);
  const fichiers = new Map<string, FichierDrive>();
  const vus = new Set([racine]);
  let niveau = [racine];
  while (niveau.length) {
    const suivant: string[] = [];
    for (let i = 0; i < niveau.length; i += 20) {
      const parents = niveau.slice(i, i + 20).map((id) => `'${id}' in parents`).join(" or ");
      let page = "";
      do {
        const p = new URLSearchParams({
          q: `(${parents}) and trashed = false`, pageSize: "1000", supportsAllDrives: "true", includeItemsFromAllDrives: "true",
          fields: "nextPageToken, files(id, name, mimeType, modifiedTime, size, webViewLink)", ...(page ? { pageToken: page } : {}),
        });
        const d = await (await appel(`files?${p}`)).json() as { files: FichierDrive[]; nextPageToken?: string };
        for (const f of d.files) {
          if (f.mimeType !== DOSSIER) fichiers.set(f.id, f);
          else if (!vus.has(f.id)) { vus.add(f.id); suivant.push(f.id); }
        }
        page = d.nextPageToken ?? "";
      } while (page);
    }
    niveau = suivant;
  }
  return [...fichiers.values()];
}

/** Les octets d'un PDF du dossier. */
export async function telechargerPdf(id: string) {
  return new Uint8Array(await (await appel(`files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`)).arrayBuffer());
}

function lireTableur(contenu: Buffer) {
  const classeur = XLSX.read(contenu, { type: "buffer" });
  return classeur.SheetNames.map((n) => `Feuille ${n}\n${XLSX.utils.sheet_to_csv(classeur.Sheets[n], { FS: " | ", blankrows: false })}`).join("\n\n");
}

async function lirePdf(contenu: Buffer) {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const { text } = await extractText(await getDocumentProxy(new Uint8Array(contenu)), { mergePages: false });
  return text.map((t, i) => `Page ${i + 1}\n${t}`).join("\n\n");
}

async function lireWord(contenu: Buffer) {
  const mammoth = (await import("mammoth")).default;
  return (await mammoth.extractRawText({ buffer: contenu })).value;
}

const TABLEUR = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Texte d'un fichier, ou la raison (en clair, pour la direction) pour laquelle il ne peut pas être lu. */
export async function lireFichier(f: FichierDrive): Promise<{ texte: string } | { probleme: string }> {
  const exporter = async (type: string) => Buffer.from(await (await appel(`files/${f.id}/export?mimeType=${encodeURIComponent(type)}`)).arrayBuffer());
  const telecharger = async () => Buffer.from(await (await appel(`files/${f.id}?alt=media&supportsAllDrives=true`)).arrayBuffer());
  if (Number(f.size ?? 0) > TAILLE_MAX) return { probleme: "Fichier de plus de 15 Mo : déposez une version plus légère." };
  let texte: string;
  switch (f.mimeType) {
    case "application/vnd.google-apps.document":
    case "application/vnd.google-apps.presentation":
      texte = (await exporter("text/plain")).toString("utf8"); break;
    case "application/vnd.google-apps.spreadsheet":
      texte = lireTableur(await exporter(TABLEUR)); break;
    case "application/vnd.google-apps.shortcut":
      return { probleme: "Raccourci : déposez une copie du fichier dans le dossier." };
    case "application/pdf":
      texte = await lirePdf(await telecharger()); break;
    case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
      texte = await lireWord(await telecharger()); break;
    case TABLEUR:
    case "application/vnd.ms-excel":
      texte = lireTableur(await telecharger()); break;
    default:
      if (!f.mimeType.startsWith("text/")) return { probleme: "Format non lu : utilisez Google Docs, Word, Excel ou PDF." };
      texte = (await telecharger()).toString("utf8");
  }
  if (texte.replace(/Page \d+|Feuille .+/g, "").replace(/\s/g, "").length < 40) return { probleme: "Aucun texte trouvé : c'est sans doute un scan ou une image." };
  return { texte };
}
