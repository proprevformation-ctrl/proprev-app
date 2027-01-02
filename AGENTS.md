<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Projet

- Langue de l'interface et du code métier : français.
- Toute lecture ou écriture de données passe par `supabaseServeur()` (droits de la personne connectée). `supabaseAdmin()` est réservé aux tâches système (cron, page publique de signature, création de comptes).
- Les règles d'accès vivent dans `supabase/migrations` ; toute nouvelle table active la RLS.
- Ne jamais committer de données personnelles (élèves, clients) ni de secrets : le dépôt est sur GitHub.

## Veille (boîte à outils)

- Les règles sont dans `src/data/demarches.ts`, les actualités dans `src/data/veille.json`. Pas de migration nécessaire.
- Ne changer une règle (délai, montant, pièce) qu'après avoir lu la page source ; mettre à jour `verifieLe` seulement pour les fiches réellement revérifiées.
- `fiabilite: "officiel"` seulement si la règle clé vient d'une page officielle (financeur, ministère, service public). Sinon `"a_confirmer"`.
- Distinguer ce qui est en vigueur (`en_vigueur`) d'un projet ou d'une annonce (`a_suivre`).
- Écrire court, en français simple, avec une action à faire. Garder 20 actualités au plus.
- Toujours passer par une pull request : Prince valide avant la mise en ligne.

## Équipe IA

- Fiches de poste dans `src/data/agents.ts`, règles dans `src/lib/agents/regles.ts` (fonctions pures : pas de base, pas d'IA), passage dans `src/lib/agents/passage.ts`, appels payants à Claude dans `src/lib/agents/claude.ts` (et `src/lib/communication/agents.ts` pour les posts), coupés sauf `IA_PAYANTE=oui` : Prince ne veut pas de coût en plus de l'abonnement.
- Avec l'abonnement : une tâche planifiée Claude suit `docs/agents-claude.md` et passe par `/api/agents/travail` (clé révocable, aucun droit d'envoi).
- Un agent ajoute des lignes dans `propositions_ia`. Il n'envoie rien, ne modifie rien et ne supprime rien : seule une personne valide.
- Interdit : noter, classer ou écarter un candidat ou un apprenant (usage à haut risque du règlement européen sur l'IA, annexe III).
- Ne jamais transmettre à Claude un nom d'apprenant, un e-mail, un téléphone ou les notes d'un dossier. Seule exception, demandée par la direction le 31/12/2026 : la conversation de l'écran Assistant (voir ci-dessous).
- `cle` doit rester stable tant que la situation n'a pas changé, sinon une proposition refusée revient chaque jour.

## Conversation de l'assistant

- Écran `/assistant`, réservé à la direction ; chacun ne voit que ses conversations. Un message réveille une tâche Claude (abonnement) qui suit `docs/assistant-conversation.md` et passe par `/api/agents/conversation`.
- Les fiches lisibles sont listées dans `src/lib/assistant/fiches.ts` : jamais `contrats_alternance`, `questionnaires_alternance` ni `salaries_pdc`. Aucune fiche ne sort sans un message en cours d'un membre actif de la direction.
- Claude lit et répond. Il ne modifie et n'envoie rien.

## Alternance

- Questions du formulaire dans `src/data/alternance.ts`, règles et montants dans `src/lib/alternance/calculs.ts` et `controles.ts` (fonctions pures), documents PDF dans `cerfa.ts` et `documents.ts`.
- À revoir à chaque changement officiel, après lecture de la source : table du SMIC (`calculs.ts`), rythme de paiement des OPCO, participation de l'employeur, modèle du Cerfa (`modeles/`, positions dans `ZONES_CERFA`).
- Les fiches contiennent des données sensibles (numéro de sécurité sociale, handicap) : direction et gestion seulement, jamais dans un journal, un mail, une tâche ou une demande à Claude.
- Un document en cours de signature ou signé ne se modifie pas : il faut annuler le circuit et recommencer.
- Une demande = une société, une formation, un ou plusieurs alternants, chacun avec son dossier et son contrat. Employeur et formation se recopient entre contrats encore modifiables ; jamais les attestations de l'employeur (`sansAttestation`).
- L'ordre des huit rubriques à recopier est dans `src/lib/alternance/demande.ts` (écran et PDF).
- Le dépôt à l'OPCO est fait à la main sur son portail. L'envoi direct (API Convergence) demande, pour chaque OPCO, la clé du CFA et des identifiants d'éditeur.

## Demandes PDC

- Champs et marche à suivre de chaque OPCO dans `src/data/pdc.ts`, contrôles et prix dans `src/lib/pdc/regles.ts` (fonctions pures), documents dans `src/lib/pdc/convention.ts` et `fin.ts`, sur le papier à en-tête `papier.ts`. Ils suivent mot pour mot les modèles vierges PROPREV du 25/12/2026 : ne pas changer un texte sans l'accord de la direction.
- Le programme est rangé avec la formation (`formations.programme`, écran `/formations`) et joint à la convention.
- Certificat et attestation : jamais avant le dernier jour, jamais antidatés, jamais plus d'heures que les heures émargées. Ne jamais y poser une image de signature ou de cachet : seulement une vraie signature en ligne ou sur papier.
- À revoir chaque année : dates limites, plafonds, règles de subrogation (`PORTAILS`).
- `salaries_pdc` contient des données sensibles (numéro de sécurité sociale, handicap) : mêmes règles que l'alternance. Les documents ne reprennent que le nom et la civilité.
- Une demande déposée, ou dont la convention est en signature, ne se modifie plus.

## Mails à envoyer

- Écran `/a-envoyer` : tout mail qui attend un clic est une ligne `a_valider` de `propositions_ia`, de type `mail` (texte libre, envoyé aussitôt par `envoyerProposition`) ou `envoi` (document Qualiopi pour plusieurs personnes d'une session). Un nouveau cas s'ajoute dans `src/lib/agents/regles.ts` ou `src/lib/envois/dus.ts`, pas dans l'écran.
- `dus.ts` ne propose que pour les sessions dont les « Mails aux candidats » ne sont pas lancés, aux mêmes dates que `calendrier.ts`. Ne jamais proposer ce qui part ou se rappelle déjà tout seul.
- `lire.ts` retire ce qui a été réglé depuis le matin ; menu, accueil, écran et alertes comptent avec lui.
- « Ce qui manque » d'une fiche contient aussi des notes de l'équipe : tout mail au candidat passe par `piecesADemander` (`regles.ts`), jamais par le texte brut.
- Alertes (`push.ts`, `passage.ts`, `public/sw.js`) : entre 8 h et 19 h, une par heure au plus, sans nom ni objet, car l'écran du téléphone peut être verrouillé.

## Documents Qualiopi

- Modèles, indicateurs et réglages dans `src/data/qualiopi.ts` : ni nom, ni téléphone, ni adresse dans les textes, ils viennent des réglages ou des fiches. Lecture et contrôle des réponses dans `src/lib/qualiopi/contenu.ts` (fonctions pures), étapes d'un document dans `suivi.ts`, archivage et preuves d'envoi dans `archive.ts`.
- Les intitulés des 33 indicateurs sont des résumés maison, pas le texte officiel. À revoir à chaque changement du référentiel, après lecture de la source.
- Ne pas renommer la clé (`k`, `grille`, `lignes`) d'un champ en service : les réponses déjà reçues y sont attachées.
- Un document archivé est figé par la base. Pour le corriger : le retirer avec un motif et en refaire un, ou une « mention complémentaire ».
- Tout mail d'un document passe par `envoyerEtTracer` : c'est la preuve d'envoi.
- Écran `/qualiopi/signatures` (« Qui signe quoi ») : la liste vient des modèles (`signent`, `membres`, `quiSigne`) ; les documents signés dans un autre écran ou sur un portail sont dans `src/data/signatures.ts`. Un nouveau document à signer s'ajoute dans les modèles, ou passe par « Faire signer un PDF » (`creerLibre`).
- Chacun signe pour lui-même, à la vraie date. Le visa du mois (`viserFeuille`) reprend la feuille d'émargement sans toucher aux dates, seulement quand le mois est fini et toutes ses demi-journées clôturées.
- L'espace personnel ne montre un document à signer que si le nom et l'adresse sont ceux de la personne (`aSigner.ts`) : une boîte mail peut servir à plusieurs.
- Tests de positionnement en ligne : questions et bonnes réponses dans `src/data/tests.ts` (jamais dans un composant client), écran `/qualiopi/tests`. Le résultat est un simple compte, sans IA ; il sert à adapter la formation, jamais à refuser ou classer. La date de réponse est toujours la vraie, même si la formation a commencé. Ne pas renuméroter les questions d'un test en service.

## Mails aux candidats

- Écran `/sessions/[id]/mails`, une session à la fois : rien ne part tant que personne ne l'a lancé (`sessions.mails.actif`). `src/lib/qualiopi/calendrier.ts` dit quoi, quand et avec quelles pièces (fonctions pures) ; l'écran et `candidats.ts` lisent ce même calendrier.
- Règle de la direction : droits et devoirs, livret d'apprentissage et livret d'accueil ne partent qu'aux personnes en contrat d'apprentissage ou de professionnalisation. Les autres reçoivent seulement le règlement intérieur. C'est le type du dossier qui décide (`typeContrat`), jamais un choix à la main.
- Le programme part avec le contrat ou la convention, pas avec la candidature. La convocation attend l'inscription et, si le contrat d'apprentissage est en signature, la signature.
- Un candidat jamais accepté ne reçoit que la candidature et ses rappels. Les personnes d'un dossier automatique gardent les envois de `src/lib/suite`.
- Candidature ou test déjà rendu autrement (papier, mail, Drive) : `noterRecus` garde un document « annulé » au motif `DEJA_RECU`. C'est lui qui empêche tout nouvel envoi ; ne pas l'effacer autrement qu'en décochant la case.
- Les documents d'une même personne prêts le même jour partent dans un seul mail (`mailGroupe` dans `suivi.ts`).

## Fiche navette

- Écran `/sessions/[id]/navette`, une session à la fois, rien ne part sans lancement (`sessions.mails.navette.actif`). Dates, textes et signaux dans `src/lib/qualiopi/navette.ts` (fonctions pures), envois dans `navetteMoteur.ts`, modèle `navette` dans `src/data/qualiopi.ts`.
- Règle de la direction (31/12/2026) : seulement les alternants rattachés à une société (`concerne`). Une personne ne reçoit sa fiche que si son e-mail et celui de son maître d'apprentissage ou tuteur sont connus : saisi sur l'écran, sinon lu dans le contrat. Règle de la direction (31/12/2026) : le mail du maître d'apprentissage est celui de la société. À défaut d'adresse à lui, `lireAlternants` prend donc celle de la société (contrat, sinon premier contact de la fiche qui a un e-mail).
- L'alternant répond à l'abri de son employeur : ne jamais envoyer la fiche remplie à l'entreprise, ni écrire le motif d'un signal dans une tâche ou un mail.
- Rythme par défaut : à chaque fin de bloc, comme dans le dossier Qualiopi du CFA (`RYTHME_DEFAUT`). C'est la fiche de liaison `bilan_bloc`, signée à trois, qui part. Les dates (`sessions.mails.fins`) se saisissent ici ou dans « Mails aux candidats ». La fiche courte `navette` est une option en plus.

## Dossiers automatiques

- `src/lib/suite/etapes.ts` dit où en est un dossier (fonctions pures) ; l'écran et `moteur.ts` lisent les mêmes faits. Une nouvelle étape s'ajoute aux deux endroits.
- Une ligne dans `suites` par dossier : rien ne part sans elle. `envois_suite` réserve chaque envoi avant qu'il parte et sert de preuve : ne jamais envoyer un mail de ce module sans passer par `envoyerUneFois`.
- Le moteur ne signe jamais à la place de quelqu'un, ne crée aucun document de fin avant le dernier jour, et ne compte que les heures émargées. En cas de doute (absence, acompte, contradiction entre émargement et fiche du formateur), il s'arrête et demande à une personne.
- `envoisAvant` : le jour où la convention ou le contrat part à signer, chaque stagiaire reçoit le programme, le règlement intérieur choisi, les horaires, le formateur, l'évaluation et un contact (article L.6353-8 du code du travail). Jamais après le début. La clé d'envoi suit le document : une convention refaite renvoie l'information.
- `src/lib/suite/preuves.ts` range dans le dossier d'audit les documents signés, l'émargement et les preuves d'envoi des dossiers de formation.
- Calendrier repris du dossier modèle de la direction : le programme part avec la convention ou le contrat (jamais avec la convocation), la convocation après la signature, 7 jours avant le début, le positionnement le premier jour, les questionnaires le dernier jour, l'enquête à 6 mois. Une date sur un document est toujours celle du vrai envoi ou de la vraie signature.
- La facture part seule seulement si le dossier est réglé ainsi et qu'aucune vérification n'est demandée. Numéro et PDF sont créés ensemble (`src/lib/pdc/facturer.ts`).
- PostgREST réapplique les filtres `.or()` aux lignes modifiées : sur un `update`, un `.or()` qui porte sur une colonne modifiée ne renvoie rien. Utiliser `.eq()` ou `.is()`.

## Registres et délais

- `src/data/registres.ts` dit quelles étapes, quels champs et quels délais, repris des procédures de la direction ; `src/lib/registres/regles.ts` calcule (fonctions pures) ; `moteur.ts` écrit et envoie. Ne pas renommer une clé en service.
- Signalements et médiations : seule la base décide qui lit (`acces_registre`). Toujours lire avec `supabaseServeur()` dans le Cockpit. Rien de ces fiches dans `journal`, `taches`, un mail ou un message d'erreur : ni nom, ni faits. La personne mise en cause ne doit pas apprendre que la fiche existe (compteurs, références, registre sans nom compris).
- Une étape faite est figée par la base, avec l'heure du serveur et le nom de la personne connectée. On corrige par une mention.
- Absences : rien ne part sans `sessions.absences_depuis`. Seule une demi-journée clôturée par le formateur est lue ; une signature non confirmée attend l'avis d'une personne. L'employeur reçoit la date, jamais le motif. Ce module ne modifie jamais l'émargement.
- Pages publiques : `/parler` (formulaires), `/suivi/<jeton>` (réponse de la personne), `/espace/<jeton>/signaler` (formateur).

## Réponses des financeurs

- Adresses d'envoi et liaisons possibles dans `src/data/financeurs.ts`, lecture des mails dans `src/lib/financeurs/lecture.ts` (fonctions pures), boîte Gmail en lecture seule dans `boite.ts`, rangement dans `passage.ts`.
- Un mail ne modifie jamais un dossier ni une facture : une personne clique. Un accord déclenche les convocations, un faux mail aussi.
- N'ajouter un format reconnu qu'à partir d'un vrai mail reçu ; sinon le message reste « À lire ». Ne jamais ouvrir ni garder un code de connexion.
- Seul un court extrait est gardé, jamais le mail entier. Aucun vrai mail ni nom dans le dépôt.

## Application téléphone

- Même site, installable depuis le navigateur (`src/app/manifest.ts`, `src/components/Installation.tsx`) et par le Play Store (`android/`, voir son README). Icônes tirées de `public/icones/embleme.svg`, redessiné d'après le logo PROPREV.
- `public/sw.js` ne garde que la page « pas d'Internet ». Ne jamais y mettre en cache une page ou une donnée du Cockpit.
- Tout nouvel écran se vérifie aussi à 390 px de large : la page ne doit pas déborder, seuls les tableaux défilent de côté.

## Délégués de classe

- Écran `/sessions/[id]/delegues`, vote de l'élève dans `/espace/[jeton]/delegues`. Règles et messages dans `src/data/delegues.ts`, calculs dans `src/lib/delegues.ts` (fonctions pures), urne, mails et procès-verbal dans `deleguesServeur.ts`.
- Code du travail, R.6352-9 à R.6352-14 : obligatoire au-delà de 500 heures, pendant les cours, entre la 20e et la 40e heure. En retard, on vote quand même : le procès-verbal donne la vraie date et le motif. Ne jamais antidater.
- Secret : le bulletin est chiffré dans l'appareil de l'élève ; l'urne ne garde ni nom, ni heure, ni ordre ; il faut deux codes pour compter. Ne jamais journaliser un bulletin ni un code, ni lire `urne` ou `cle_privee` ailleurs que dans le dépouillement.
- Aucun mail ne part seul : une personne clique, un mail de chaque sorte par élève.

## Cours en ligne

- Un cours préparé se charge en brouillon depuis `/cours` (format dans `lireFichierCours`, `src/lib/cours.ts`). Ne jamais committer le contenu d'un cours : le dépôt est public et le fichier contient les bonnes réponses.
- Un agent Claude peut aussi déposer un cours : `POST /api/agents/cours` (texte brut, même clé que les autres agents), en brouillon seulement ; `?maj=1` met à jour un brouillon de même plan sans perdre la progression. Publier reste un clic dans le Cockpit.
- Les leçons s'affichent avec `src/components/Lecture.tsx` : mise en forme simple, aucun HTML interprété.
- Activités interactives (cartes, tri, ordre, vrai ou faux, calcul, choix) : syntaxe et lecture dans `src/lib/activites.ts`, affichage dans `src/components/Activite.tsx`. Un cours avec une activité mal écrite est refusé au chargement. Elles ne comptent pas dans la note.
- Images : `![légende](nom)` dans une leçon, ou avant la première question d'un quiz. Le fichier est `public/cours-images/nom.webp` et sa fiche (description, auteur, licence, source) est dans `src/lib/images-cours.json`. Seulement des images sous licence libre, crédit affiché, sans personne reconnaissable.
- Points et badges : calculés depuis `progression` (`recompenses`, `src/lib/cours.ts`), rien n'est enregistré en plus.
- `/cours/[id]/relecture` montre tout le cours avec les réponses à l'équipe. Un cours n'est publié qu'après la relecture d'une personne du métier et l'accord de la direction.
