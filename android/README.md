# Application Android du Cockpit (Play Store)

Petite application qui ouvre `https://proprev-app.vercel.app` en plein écran (Trusted Web Activity). Le contenu vient du site :
une mise à jour du Cockpit n'oblige pas à renvoyer l'application. On ne la refabrique que pour le nom, l'icône ou une exigence de Google.

- Fabriquer : `CLE_ENVOI=/chemin/cle-envoi.jks CLE_ENVOI_MDP=… gradle bundleRelease` (SDK Android 36, Java 17 ou plus). Résultat : `app/build/outputs/bundle/release/app-release.aab`.
- La clé d'envoi et son mot de passe ne vont jamais dans le dépôt, qui est public. Ils sont dans les fichiers du projet, dossier `application-android`.
- Augmenter `versionCode` à chaque envoi.
- Après le premier envoi, Google signe avec sa propre clé : ajouter son empreinte SHA-256 (Play Console, « Signature d'application ») dans `public/.well-known/assetlinks.json`, sinon une barre d'adresse s'affiche en haut de l'application.
