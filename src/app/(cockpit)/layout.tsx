import Image from "next/image";
import { Preparation } from "@/components/Installation";
import Nav from "@/components/Nav";
import { moi, peutEcrire } from "@/lib/auth";
import { mesEnvois } from "@/lib/envois/lire";
import { ROLES } from "@/lib/format";
import { deconnexion } from "../connexion/actions";

export default async function CockpitLayout({ children }: LayoutProps<"/">) {
  const m = await moi();
  const envois = m.role === "formateur" ? 0 : (await mesEnvois()).length;
  const liens = [
    { href: "/", label: "Tableau de bord" },
    ...(m.role !== "formateur" ? [{ href: "/a-envoyer", label: "Mails à envoyer", nombre: envois }] : []),
    ...(m.role !== "formateur" ? [{ href: "/equipe-ia", label: "Équipe IA" }] : []),
    { groupe: "Clients" },
    { href: "/entreprises", label: "Entreprises" },
    { href: "/affaires", label: "Affaires" },
    ...(m.role !== "formateur" ? [{ href: "/vivier", label: "Vivier" }] : []),
    { href: "/communication", label: "LinkedIn et Facebook" },
    { groupe: "Formation" },
    { href: "/dossiers", label: "Dossiers et financements" },
    ...(peutEcrire(m.role, "tout") ? [{ href: "/financeurs", label: "Réponses des financeurs" }, { href: "/automatique", label: "Dossiers automatiques" }, { href: "/alternance", label: "Alternance" }] : []),
    { href: "/sessions", label: "Sessions et émargement" },
    ...(peutEcrire(m.role, "tout") ? [{ href: "/qualiopi", label: "Documents Qualiopi" }, { href: "/registres", label: "Registres et délais" }] : []),
    { href: "/formateurs", label: "Formateurs" },
    { href: "/formations", label: "Formations et programmes" },
    { href: "/cours", label: "Cours en ligne" },
    { href: "/taches", label: "Tâches" },
    ...(peutEcrire(m.role, "tout") ? [{ href: "/bpf", label: "Bilan annuel (BPF)" }] : []),
    { groupe: "Outils" },
    ...(m.role !== "formateur" ? [{ href: "/assistant", label: "Assistant" }] : []),
    { href: "/boite-a-outils", label: "Boîte à outils" },
    { href: "/veille", label: "Veille réglementaire" },
    { href: "/mails", label: "Mails programmés" },
    { href: "/signatures", label: "Signatures" },
    ...(peutEcrire(m.role, "tout") ? [{ href: "/import", label: "Importer des données" }] : []),
    ...(m.role === "direction" ? [{ href: "/equipe", label: "Équipe et accès" }] : []),
    { href: "/application", label: "Application téléphone" },
  ];
  const barre = [
    { href: "/", label: "Accueil", icone: "accueil" as const },
    { href: "/dossiers", label: "Dossiers", icone: "dossiers" as const },
    { href: "/sessions", label: "Sessions", icone: "sessions" as const },
    { href: "/taches", label: "Tâches", icone: "taches" as const },
  ];
  return (
    <div className="app">
      <Preparation />
      <aside className="rail">
        <div className="marque"><Image unoptimized src="/icones/embleme.svg" alt="" width={26} height={31} /><span>COCKPIT PROPREV<small>Proprev Formation · OAS</small></span></div>
        <Nav liens={liens} barre={barre}>
          <div className="pied">
            <span><b>{m.nom}</b><br />{ROLES[m.role]}</span>
            <form action={deconnexion}><button className="bouton petit">Se déconnecter</button></form>
          </div>
        </Nav>
      </aside>
      <main><div className="page">{children}</div></main>
    </div>
  );
}
