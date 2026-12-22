import "server-only";
import type { Reseau } from "@/data/communication";

/**
 * Publication par Buffer, qui a l'accord officiel de LinkedIn et de Facebook pour publier sur les pages.
 * Aucun robot ne se connecte aux comptes : LinkedIn l'interdit et peut fermer la page.
 */
export type Canal = { id: string; name: string; service: string };
export type Canaux = Partial<Record<Reseau, string>>;

/** L'appel a pu aboutir côté Buffer : ne jamais renvoyer automatiquement. */
export class ReponsePerdue extends Error {}

export const bufferBranche = () => Boolean(process.env.BUFFER_API_KEY);

async function appel<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  let r: Response;
  try {
    r = await fetch("https://api.buffer.com", {
      method: "POST", cache: "no-store", signal: AbortSignal.timeout(20_000),
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.BUFFER_API_KEY}` },
      body: JSON.stringify({ query, variables }),
    });
  } catch { throw new ReponsePerdue("Buffer n'a pas répondu. Regardez sur la page si le post est parti avant de réessayer."); }
  if (r.status === 401) throw new Error("Buffer refuse la clé : il faut la renouveler.");
  if (r.status === 429) throw new Error("Limite de Buffer atteinte : réessayez plus tard.");
  if (r.status >= 500) throw new ReponsePerdue(`Buffer est en panne (${r.status}). Regardez sur la page si le post est parti avant de réessayer.`);
  const j = await r.json() as { data?: T; errors?: { message: string }[] };
  if (j.errors?.length || !j.data) throw new Error(`Buffer : ${j.errors?.[0]?.message ?? r.status}`);
  return j.data;
}

export async function listerCanaux(): Promise<Canal[]> {
  const { account } = await appel<{ account: { organizations: { id: string }[] } }>("query { account { organizations { id } } }");
  const listes = await Promise.all(account.organizations.map((o) =>
    appel<{ channels: Canal[] }>("query($id: OrganizationId!) { channels(input: { organizationId: $id }) { id name service } }", { id: o.id })));
  return listes.flatMap((l) => l.channels).filter((c) => c.service === "linkedin" || c.service === "facebook");
}

/** Page à utiliser : celle choisie dans les réglages, sinon la seule connectée. */
export function choisirCanal(canaux: Canal[], choix: Canaux, reseau: Reseau) {
  const dispo = canaux.filter((c) => c.service === reseau);
  const canal = dispo.find((c) => c.id === choix[reseau]) ?? (dispo.length === 1 ? dispo[0] : undefined);
  if (!canal) throw new Error(dispo.length ? "Plusieurs pages sont connectées : choisissez laquelle utiliser." : "Aucune page connectée dans Buffer pour ce réseau.");
  return canal;
}

export async function publier(canal: Canal, texte: string, ia: boolean) {
  const { createPost: r } = await appel<{ createPost: { post?: { id: string }; message?: string } }>(
    `mutation($input: CreatePostInput!) { createPost(input: $input) {
      ... on PostActionSuccess { post { id } }
      ... on MutationError { message }
    } }`,
    { input: { channelId: canal.id, text: texte, schedulingType: "automatic", mode: "shareNow", aiAssisted: ia,
      ...(canal.service === "facebook" ? { metadata: { facebook: { type: "post" } } } : {}) } },
  );
  if (!r.post) throw new Error(`Buffer : ${r.message ?? "publication refusée"}`);
  return r.post.id;
}

export async function etatPost(id: string) {
  const { post } = await appel<{ post: { status: string; externalLink: string | null; error: { message: string } | null } }>(
    "query($id: PostId!) { post(input: { id: $id }) { status externalLink error { message } } }", { id });
  return post;
}
