import Image from "next/image";
import { images } from "@/lib/activites";

/** Photo d'un cours avec sa légende et le crédit exigé par sa licence. */
export default function ImageCours({ nom, legende, priorite }: { nom: string; legende?: string; priorite?: boolean }) {
  const i = images[nom];
  if (!i) return null;
  return (
    <figure className="imageCours">
      <Image src={`/cours-images/${nom}.webp`} alt={i.alt} width={1200} height={675} sizes="(max-width: 860px) 100vw, 800px" priority={priorite} />
      <figcaption>{legende && <span>{legende}</span>} <small>Photo : <a href={i.source} target="_blank" rel="noreferrer">{i.auteur}</a>, {i.licence}, recadrée</small></figcaption>
    </figure>
  );
}
