# Cockpit Proprev

Application de gestion de Proprev Formation : clients, affaires, dossiers de financement (OPCO, CPF, France Travail…),
tâches, factures, mails programmés et signature électronique intégrée.

Plan complet : document « Plan de l'application Cockpit Proprev » du projet.

## Ce qui est en place (étape 1)

| Écran | Rôle |
| --- | --- |
| Tableau de bord | Ce qui demande une action : dépôts urgents, tâches en retard, dossiers en attente, mails et signatures |
| Équipe IA | Agents PDC et alternance, comptes OPCO, administratif, commercial, facturation, Qualiopi : ils préparent mails et tâches, une personne valide ; recherche d'entreprises dans l'annuaire officiel ; rédaction à la demande |
| Mails à envoyer | Les mails du jour déjà écrits (pièces manquantes, relances, signatures, questionnaires d'une session) : un clic pour envoyer, alerte sur l'accueil et sur le téléphone |
| Fiche de dépôt | Toutes les informations d'un dossier à recopier sur l'espace du financeur, avec ce qui manque |
| Entreprises | Fiches clients, contacts avec consentement de prospection, dossiers et affaires liés |
| Affaires | Pipeline commercial en colonnes, prochaine action datée, valeur pondérée |
| LinkedIn et Facebook | Quatre agents rédigent les posts de la semaine (candidats, entreprises d'accueil, formations obligatoires, formateurs) ; contrôle automatique, validation humaine obligatoire, envoi par Buffer ou copie à la main |
| Vivier | Demandes reçues par les formulaires publics `/rejoindre/alternant`, `/rejoindre/entreprise` et `/rejoindre/formateur` ; un clic crée la fiche |
| Dossiers et financements | Rangés par type, puis par promotion (OPCO puis session pour le PDC), à chaque étape ; calendrier du mois ou de l'année ; export Excel, PDF et agenda. Un dossier par financement, contrôles automatiques avant dépôt et avant facture, apprenants, tâches |
| Demande PDC | Société, formation, financement et salariés selon la procédure ; convention créée en PDF et signée en ligne ; marche à suivre et valeurs à recopier pour chaque OPCO ; tâches de suivi après le dépôt ; feuilles d'émargement, certificats de réalisation et attestations sur les modèles PROPREV |
| Particulier | Contrat de formation d'une personne qui paie elle-même (articles L.6353-3 à L.6353-7 du code du travail), avec délai et formulaire de rétractation, signé en ligne |
| Dossiers automatiques | Un clic par dossier (PDC, société sans OPCO, particulier), puis tout s'enchaîne : document signé avec le programme, information des stagiaires, session, convocation, émargement, évaluations, certificats et attestations, envois, facture. L'écran ne montre que ce qui attend une personne ; pause à tout moment |
| Formations et programmes | Catalogue : objectifs, durée et programme en PDF de chaque formation, repris dans les demandes PDC |
| Alternance | Une demande pour un ou plusieurs alternants d'une même société, fiches à recopier sur l'espace de l'OPCO, puis chaque contrat de bout en bout : questionnaires en ligne de l'employeur et de l'apprenti (rappel toutes les 48 heures), contrôles, Cerfa 10103*14 et convention remplis, signatures l'une après l'autre, suivi du dépôt et de l'accord OPCO, échéancier au prorata, factures, certificats de réalisation, rupture et avoirs. Réservé à la direction et à la gestion |
| Documents Qualiopi | 54 modèles classés par indicateur : création, envoi, remplissage en ligne par les apprenants, entreprises, formateurs et financeurs, signatures, écran « Qui signe quoi », signature de n'importe quel PDF (déposé ou archivé), visa mensuel de l'émargement, rappels tous les 3 jours, parcours d'une session programmé en un clic, preuve d'envoi, archives figées, dépôt d'un zip existant, dossier d'audit à télécharger ; un test de positionnement en ligne par formation, avec résultat. Réservé à la direction et à la gestion |
| Fiche navette | En alternance, à chaque fin de bloc (rythme du dossier Qualiopi), la fiche de liaison à remplir en ligne par l'apprenti et son maître d'apprentissage ou tuteur, rappels tous les 3 jours, bilan à trois sous 10 jours, signature à trois. En option, une fiche courte chaque mois ou tous les deux mois. Lancée session par session |
| Facturation | Numérotation unique FA-AAAA-NNN tirée par la base, visible seulement par direction et gestion |
| Sessions et émargement | Une séance par demi-journée ; signature par QR code tournant, lien personnel par mail, appareil du formateur ou feuille papier scannée ; un élève compte comme présent s'il a signé et si le formateur a confirmé son nom depuis son lien ; clôture figée ; feuille PDF avec preuves |
| Délégués de classe | Pour chaque session : candidatures en ligne, vote secret à deux tours pendant le cours, dépouillement à deux codes, procès-verbal (ou carence) signé et archivé ; alerte au tableau de bord pour les formations de plus de 500 heures |
| Espaces personnels | Lien propre à chaque apprenant et formateur : signer, tenir la séance, cours, documents (`/espace/…`, sans compte) |
| Formateurs | Coordonnées, statut, SIRET et NDA |
| Cours en ligne | Leçons texte, vidéo, PDF et quiz ; temps mesuré par le serveur ; relevé d'activité PDF (pas de SCORM) |
| Tâches | Une personne, une date, un statut |
| Mails programmés | Écrire maintenant, envoyer à la date choisie, modèles (relance pièces, convocation, relance devis) |
| Signatures | Signature électronique simple gratuite : lien par mail, tracé de la signature, PDF signé avec page de preuve |
| Assistant | Le personnel pose une question : passages du dossier Drive, de la boîte à outils et de la veille montrés aussitôt, puis réponse rédigée par Claude, citations contrôlées, renvoi à la direction en cas de doute |
| Registres et délais | Absences et ruptures, difficultés, réclamations, signalements confidentiels et médiations : étapes datées, alertes avant le retard, formulaires en ligne avec QR code, registres PDF prêts pour l'audit |
| Bilan annuel (BPF) | Prépare les cadres C à G du Cerfa 10443 à partir des factures et dossiers, contrôle la cohérence, exporte en Excel et fige les chiffres au dépôt |
| Boîte à outils | 23 démarches (financements, NDA, Qualiopi, EDOF, RS/RNCP, BPJEPS…) : pièces, délais, sources ; un clic crée le dossier et ses tâches datées |
| Veille réglementaire | Changements récents et action à faire, tenus dans `src/data/veille.json` |
| Importer des données | Fichier Excel ou texte collé : vérification à blanc, puis création de ce qui manque et complément des cases vides, sans rien écraser |
| Équipe et accès | Invitation par e-mail, rôles (direction, gestion, commercial, formateur) ; chacun choisit son mot de passe |

L'ancienne application « Espace Équipe » est rangée dans `legacy/`.

## Technique

- Next.js 16 (App Router, TypeScript), déployé sur Vercel.
- Supabase (PostgreSQL, comptes, stockage privé des documents), région Europe.
- Règles d'accès dans la base (RLS) : chaque requête est faite au nom de la personne connectée.
- Mails : Gmail (SMTP avec mot de passe d'application) ou Brevo.

## En ligne

- Adresse : https://proprev-app.vercel.app (branche `main`).
- Base : Supabase « cockpit-proprev », région Paris, offre gratuite, reliée au projet Vercel.
- Mails : boîte Gmail de Proprev (mot de passe d'application « Cockpit »), envoi des mails programmés toutes les 5 minutes.

## Mise en service

1. Créer un projet Supabase (région Europe), puis exécuter `supabase/migrations/0001_init.sql` dans le SQL Editor.
2. Dans Supabase > Authentication > Providers > Email : désactiver « Allow new users to sign up » (les comptes sont créés depuis l'écran Équipe).
3. Créer le premier compte direction : Authentication > Users > Add user > Send invitation, puis
   `insert into profils (id, nom, email, role) values ('<id du compte>', 'Nom', 'email', 'direction');`
4. Importer ce dépôt dans Vercel et saisir les variables de `.env.example`.
5. Exécuter `supabase/migrations/0002_cron_mails.sql` après avoir remplacé l'adresse de l'application et le secret.
6. Exécuter `supabase/migrations/0003_emargement_espaces_lms.sql` (émargement, espaces, cours en ligne), avant de déployer le code qui l'utilise.
7. Exécuter `supabase/migrations/0010_numero_facture.sql`.
8. Équipe IA : exécuter `supabase/migrations/0020_equipe_ia.sql` avant de déployer. Les appels payants à Claude (`ANTHROPIC_API_KEY`) restent coupés sauf si `IA_PAYANTE=oui`.
9. Agents Claude avec l'abonnement : exécuter `supabase/migrations/0040_agents_claude.sql` avant de déployer, puis créer la clé dans l'écran Équipe IA (voir `docs/agents-claude.md`).
10. Bilan annuel : exécuter `supabase/migrations/0060_bpf.sql` avant de déployer le code qui l'utilise.
11. Alternance : exécuter `supabase/migrations/0070_alternance.sql` avant de déployer le code qui l'utilise, puis remplir l'écran Alternance > Identité du CFA (UAI, représentant, IBAN…).
12. Demandes PDC : exécuter `supabase/migrations/0090_pdc.sql` avant de déployer le code qui l'utilise.
13. Documents Qualiopi : exécuter `supabase/migrations/0080_qualiopi.sql` avant de déployer le code qui l'utilise, puis remplir l'écran Documents Qualiopi > Réglages (référents, signataire, horaires, blocs).
14. Dossiers automatiques : exécuter `supabase/migrations/0100_suites.sql` avant de déployer le code qui l'utilise. Remplir une fois les référents (Documents Qualiopi > Réglages), l'IBAN, la forme juridique et le médiateur de la consommation (fiche de l'organisme), et ranger le règlement intérieur dans Archives.
15. Réponses des financeurs : exécuter `supabase/migrations/0110_messages_financeurs.sql` avant de déployer le code qui l'utilise. La lecture se sert de la même boîte Gmail et du même mot de passe d'application que l'envoi.
16. Présence confirmée par le formateur : exécuter `supabase/migrations/0130_presence_confirmee.sql` avant de déployer le code qui l'utilise.
17. Registres et délais : exécuter `supabase/migrations/0150_registres.sql` avant de déployer le code qui l'utilise. Puis, dans Registres et délais > Réglages : choisir les responsables (les formulaires de signalement et de médiation restent fermés tant que personne n'est choisi) et lancer le suivi des absences session par session.
18. Délégués de classe : exécuter `supabase/migrations/0160_delegues.sql` avant de déployer le code qui l'utilise.

## LinkedIn, Facebook et vivier

1. Exécuter `supabase/migrations/0030_communication.sql`.
2. Publication automatique : relier les pages dans Buffer (offre gratuite), puis saisir `BUFFER_API_KEY` dans Vercel. Sans clé, on copie le post validé.
3. Rédaction par l'IA : saisir `ANTHROPIC_API_KEY` et `IA_PAYANTE=oui` dans Vercel (facturé à l'usage). Sinon, les modèles de `src/lib/communication/modeles.ts` sont utilisés.

L'envoi et la préparation du jeudi passent par la tâche des mails (`/api/cron/mails`). Les faits autorisés sont dans `src/data/communication.ts` : n'y ajouter que des informations vérifiées.
Pas de robot sur LinkedIn (messages, invitations, lecture de profils) : ses règles l'interdisent et la page peut être fermée.

## Assistant du personnel

1. Exécuter `supabase/migrations/0050_assistant.sql`.
2. Réponses rédigées : une tâche planifiée Claude, couverte par l'abonnement, traite les questions en attente (`src/lib/assistant/travail.ts`). L'assistant n'appelle jamais l'API payante.
3. Drive : créer un compte de service Google (API Drive activée) et partager le dossier avec son adresse en lecture seule. Aucune clé à enregistrer : Google fait confiance à la preuve d'identité (OIDC) que Vercel donne au site de production ([méthode](https://vercel.com/docs/oidc/gcp), audience `https://vercel.com/<équipe>`). Saisir `GOOGLE_COMPTE_EMAIL` (adresse du compte), `GOOGLE_FOURNISSEUR` (`projects/<numéro>/locations/global/workloadIdentityPools/<groupe>/providers/<fournisseur>`) et `DRIVE_DOSSIER_ASSISTANT` (identifiant du dossier). Sans cela, l'assistant s'appuie seulement sur la boîte à outils et la veille.

Les fichiers ajoutés, modifiés ou supprimés sont pris en compte à l'ouverture de l'écran et avant chaque recherche. Formats lus : Google Docs, Sheets, Slides, Word, Excel, PDF avec texte.
Chaque extrait cité est recherché mot pour mot dans les documents (`src/lib/assistant/verdict.ts`) : sans preuve, la réponse n'est pas montrée et la question part à la direction.
Ne mettre dans ce dossier ni dossier d'élève ni pièce d'identité : toute l'équipe peut en lire des extraits.

### Conversation de la direction

1. Exécuter `supabase/migrations/0140_conversation.sql`.
2. Créer une tâche Claude sans horaire qui suit `docs/assistant-conversation.md`, puis lui ajouter un déclencheur API ([méthode](https://code.claude.com/docs/en/routines#add-an-api-trigger)).
3. Coller l'adresse et le jeton dans l'écran Assistant. Le jeton ne peut que réveiller cette tâche et n'est plus jamais affiché. Limite de Claude : 30 réveils par heure ; au-delà, le passage horaire reprend les messages.

## Développement

```bash
npm install
cp .env.example .env.local   # puis remplir
npm run dev
```
