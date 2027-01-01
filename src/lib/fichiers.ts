/** Le type est lu dans le fichier lui-même, pas dans son nom. */
export function typeReel(o: Uint8Array) {
  const t = Buffer.from(o.slice(0, 8)).toString("latin1");
  return t.startsWith("%PDF-") ? ["application/pdf", "pdf"] : t.startsWith("\x89PNG") ? ["image/png", "png"] : t.startsWith("\xff\xd8\xff") ? ["image/jpeg", "jpg"] : null;
}
