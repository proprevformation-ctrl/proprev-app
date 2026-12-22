import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PROFILS, type Profil } from "@/data/communication";
import FormDemande from "./FormDemande";

const lire = (p: string) => (Object.hasOwn(PROFILS, p) ? (p as Profil) : null);

export async function generateMetadata({ params }: PageProps<"/rejoindre/[profil]">): Promise<Metadata> {
  const p = lire((await params).profil);
  if (!p) return {};
  const { titre, intro } = PROFILS[p];
  return { title: `${titre} · Proprev Formation`, description: intro, openGraph: { title: titre, description: intro, siteName: "Proprev Formation", locale: "fr_FR", type: "website" } };
}

export default async function Rejoindre({ params, searchParams }: PageProps<"/rejoindre/[profil]">) {
  const p = lire((await params).profil);
  if (!p) notFound();
  const { src } = await searchParams;
  return (
    <main style={{ padding: "24px 16px" }}>
      <div className="page" style={{ maxWidth: 720 }}>
        <div><div className="surtitre">Proprev Formation</div><h1>{PROFILS[p].titre}</h1><p>{PROFILS[p].intro}</p></div>
        <FormDemande profil={p} source={typeof src === "string" ? src : null} />
        <p className="discret">
          Vos données servent uniquement à traiter votre demande. Seule l&apos;équipe de Proprev Formation y a accès. Elles sont effacées 2 ans après notre dernier échange.
          Pour les consulter, les corriger ou les supprimer, écrivez à <a href="mailto:administratif@proprevformation.fr">administratif@proprevformation.fr</a>. Vous pouvez aussi saisir la CNIL (cnil.fr).
          Proprev Formation, 229 rue Saint-Honoré, 75001 Paris. Déclaration d&apos;activité enregistrée sous le n° 11757253475 auprès du préfet de la région Île-de-France. Cet enregistrement ne vaut pas agrément de l&apos;État.
        </p>
      </div>
    </main>
  );
}
