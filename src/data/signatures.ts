/** Documents signés ailleurs que dans « Documents Qualiopi », pour l'écran « Qui signe quoi ». Aucun nom de personne ici. */
export type Ailleurs = { nom: string; qui: string; ou: string; lien?: string; note?: string };
const PORTAIL = "Signature simple : si le portail de l'OPCO refuse ou impose sa propre signature, suivez le portail.";
export const AILLEURS: Ailleurs[] = [
  { nom: "Émargement de chaque demi-journée", qui: "Stagiaires, puis formateur", ou: "Sessions et émargement", lien: "/sessions" },
  { nom: "Contrat d'apprentissage (Cerfa 10103)", qui: "Entreprise, apprenti, représentant légal si mineur, centre", ou: "Alternance", lien: "/alternance", note: PORTAIL },
  { nom: "Convention de formation par apprentissage", qui: "Entreprise, centre", ou: "Alternance", lien: "/alternance", note: "Si vous voulez aussi la signature de l'apprenti, faites signer le PDF par les trois." },
  { nom: "Contrat de professionnalisation (Cerfa 12434)", qui: "Entreprise, salarié", ou: "Faire signer un PDF", lien: "/qualiopi/nouveau#libre", note: PORTAIL },
  { nom: "Convention de formation ou contrat avec un particulier", qui: "Entreprise ou particulier, centre", ou: "Dossiers et financements", lien: "/dossiers" },
  { nom: "Convention avec un centre d'examen ou un partenaire", qui: "Partenaire, centre", ou: "Faire signer un PDF", lien: "/qualiopi/nouveau#libre" },
  { nom: "Règlement, procédure, note, organigramme", qui: "Chaque personne concernée, ou la direction", ou: "Faire signer un PDF", lien: "/qualiopi/nouveau#libre" },
  { nom: "Tests et questionnaires de satisfaction", qui: "Personne : la réponse en ligne est datée", ou: "Documents Qualiopi", lien: "/qualiopi", note: "Rien à signer." },
  { nom: "Procès-verbal d'examen et rapport d'audit", qui: "Jury ou auditeur", ou: "Hors du Cockpit", note: "Ils ont leur propre formulaire. Déposez ensuite le document dans les archives." },
];
