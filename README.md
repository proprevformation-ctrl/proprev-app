# Cockpit Proprev

Application de gestion de Proprev Formation : clients, affaires, dossiers de financement (OPCO, CPF, France Travail…),
tâches, factures, mails programmés et signature électronique intégrée.

Plan complet : document « Plan de l'application Cockpit Proprev » du projet.

## Ce qui est en place (étape 1)

| Écran | Rôle |
| --- | --- |
| Tableau de bord | Ce qui demande une action : dépôts urgents, tâches en retard, dossiers en attente, mails et signatures |
| Équipe IA | Agents PDC et alternance, comptes OPCO, administratif, commercial, facturation, Qualiopi : ils préparent mails et tâches, une personne valide ; recherche d'entreprises dans l'annuaire officiel ; rédaction à la demande |
| Fiche de dépôt | Toutes les informations d'un dossier à recopier sur l'espace du financeur, avec ce qui manque |
| Entreprises | Fiches clients, contacts avec consentement de prospection, dossiers et affaires liés |
| Affaires | Pipeline commercial en colonnes, prochaine action datée, valeur pondérée |
| Dossiers et financements | Un dossier par financement, contrôles automatiques avant dépôt et avant facture, apprenants, tâches |
| Facturation | Numérotation unique FA-AAAA-NNN tirée par la base, visible seulement par direction et gestion |
| Sessions et émargement | Une séance par demi-journée ; signature par QR code tournant, lien personnel par mail, appareil du formateur ou feuille papier scannée ; clôture figée ; feuille PDF avec preuves |
| Espaces personnels | Lien propre à chaque apprenant et formateur : signer, tenir la séance, cours, documents (`/espace/…`, sans compte) |
| Formateurs | Coordonnées, statut, SIRET et NDA |
| Cours en ligne | Leçons texte, vidéo, PDF et quiz ; temps mesuré par le serveur ; relevé d'activité PDF (pas de SCORM) |
| Tâches | Une personne, une date, un statut |
| Mails programmés | Écrire maintenant, envoyer à la date choisie, modèles (relance pièces, convocation, relance devis) |
| Signatures | Signature électronique simple gratuite : lien par mail, tracé de la signature, PDF signé avec page de preuve |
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
6. Exécuter `supabase/migrations/0003_emargement_espaces_lms.sql` (émargement, espaces, cours en ligne), avant de déployer le code qui l'utilise.
7. Exécuter `supabase/migrations/0010_numero_facture.sql`.

6. Équipe IA : exécuter `supabase/migrations/0020_equipe_ia.sql` avant de déployer. `ANTHROPIC_API_KEY` est facultative : sans elle, les agents utilisent des modèles de mails et la rédaction à la demande est coupée.

## Développement

```bash
npm install
cp .env.example .env.local   # puis remplir
npm run dev
```
