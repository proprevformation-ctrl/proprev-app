# Cockpit Proprev

Application de gestion de Proprev Formation : clients, affaires, dossiers de financement (OPCO, CPF, France Travail…),
tâches, factures, mails programmés et signature électronique intégrée.

Plan complet : document « Plan de l'application Cockpit Proprev » du projet.

## Ce qui est en place (étape 1)

| Écran | Rôle |
| --- | --- |
| Tableau de bord | Ce qui demande une action : dépôts urgents, tâches en retard, dossiers en attente, mails et signatures |
| Entreprises | Fiches clients, contacts avec consentement de prospection, dossiers et affaires liés |
| Affaires | Pipeline commercial en colonnes, prochaine action datée, valeur pondérée |
| Dossiers et financements | Un dossier par financement, contrôles automatiques avant dépôt et avant facture, apprenants, tâches |
| Facturation | Numérotation unique FA-AAAA-NNN tirée par la base, visible seulement par direction et gestion |
| Tâches | Une personne, une date, un statut |
| Mails programmés | Écrire maintenant, envoyer à la date choisie, modèles (relance pièces, convocation, relance devis) |
| Signatures | Signature électronique simple gratuite : lien par mail, tracé de la signature, PDF signé avec page de preuve |
| Assistant | IA qui répond au personnel à partir du dossier Drive, de la boîte à outils et de la veille ; citations contrôlées, renvoi à la direction en cas de doute |
| Boîte à outils | 21 démarches (financements, NDA, Qualiopi, EDOF, RS/RNCP…) : pièces, délais, sources ; un clic crée le dossier et ses tâches datées |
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
6. Exécuter `supabase/migrations/0010_numero_facture.sql`.

## Assistant du personnel

1. Exécuter `supabase/migrations/0020_assistant.sql`.
2. Saisir `ANTHROPIC_API_KEY` dans Vercel. Sans clé, l'écran s'affiche mais ne répond pas.
3. Drive : créer un compte de service Google (API Drive activée), partager le dossier avec son adresse en lecture seule, puis saisir `GOOGLE_COMPTE_EMAIL`, `GOOGLE_COMPTE_CLE` et `DRIVE_DOSSIER_ASSISTANT`. Sans cela, l'assistant s'appuie seulement sur la boîte à outils et la veille.

Les fichiers ajoutés, modifiés ou supprimés sont pris en compte à l'ouverture de l'écran et avant chaque réponse. Formats lus : Google Docs, Sheets, Slides, Word, Excel, PDF avec texte.
Chaque extrait cité est recherché mot pour mot dans les documents (`src/lib/assistant/verdict.ts`) : sans preuve, la réponse n'est pas montrée et la question part à la direction.
Ne mettre dans ce dossier ni dossier d'élève ni pièce d'identité : toute l'équipe peut en lire des extraits.

## Développement

```bash
npm install
cp .env.example .env.local   # puis remplir
npm run dev
```
