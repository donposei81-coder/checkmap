# CheckMap pour iPhone (Capacitor)

L'appli iPhone reprend `index.html` tel quel, avec en plus :
- le widget « Mon quartier » (petit et moyen) : score, verdict et temps de marche du dernier quartier analysé ;
- trois raccourcis Siri : « Score de mon quartier avec CheckMap », « Analyse ce quartier avec CheckMap », « Analyse une adresse avec CheckMap » ;
- le partage natif du bilan (image, PDF) et la position via iOS.

## Sans Mac : envoi automatique depuis GitHub
Le fichier `.github/workflows/iphone.yml` compile l'appli sur un Mac de GitHub et l'envoie sur App Store Connect (TestFlight).

1. Dans App Store Connect : *Utilisateurs et accès* > *Intégrations* > *Clés API d'App Store Connect* > *+*, rôle **Admin**. Télécharger le fichier `.p8` (une seule fois possible), noter l'*ID de la clé* et l'*Issuer ID*.
2. Sur GitHub : *Settings* > *Secrets and variables* > *Actions* > *New repository secret*, créer `ASC_KEY_ID`, `ASC_ISSUER_ID` et `ASC_KEY_P8` (tout le contenu du fichier `.p8`).
3. Onglet *Actions* > *Envoyer l'appli iPhone* > *Run workflow*, indiquer le numéro de version.

La signature est automatique (certificat de distribution géré par Apple dans le cloud) ; le numéro de compilation augmente tout seul à chaque lancement.

## Ce qu'il faut (avec un Mac)
- Un Mac avec Xcode (App Store) et Node.js (https://nodejs.org).
- Un compte Apple Developer (99 € par an) pour installer sur un iPhone hors câble et publier sur l'App Store.

## Identifiants à créer sur developer.apple.com
Dans *Certificates, Identifiers & Profiles* > *Identifiers* :
1. **App Group** : bouton *+*, choisir *App Groups*, identifiant `group.com.aminerifi.checkmap`.
2. **App ID de l'appli** : `com.aminerifi.checkmap`, cocher la capacité *App Groups*, *Configure*, sélectionner `group.com.aminerifi.checkmap`.
3. **App ID du widget** : `com.aminerifi.checkmap.widget`, cocher *App Groups* et sélectionner le même groupe.

(Xcode peut créer ces identifiants tout seul avec la signature automatique, mais l'App Group doit être coché sur les deux cibles.)

## Installation
Dans le Terminal, depuis ce dossier :

```
chmod +x installer-ios.sh
./installer-ios.sh
```

L'identifiant par défaut est `com.aminerifi.checkmap` (`com.checkmap.app` était déjà pris chez Apple). Pour un autre identifiant :

```
APP_ID=fr.votrenom.checkmap ./installer-ios.sh
```

Le script installe Capacitor, crée le projet `ios/`, ajoute le code natif (`natif-ios/`), la cible du widget, l'App Group partagé, les autorisations (position, appareil photo, photos), passe le projet en français et en iOS 17 minimum, puis ouvre Xcode.

Dans Xcode :
1. Cliquer sur le projet « App » à gauche, cible **App**, onglet *Signing & Capabilities* : choisir votre *Team*.
2. Même chose pour la cible **MonQuartierWidget**.
3. Brancher l'iPhone, le choisir en haut de la fenêtre, puis ▶︎.

Si Xcode signale un souci d'App Group : dans *Signing & Capabilities* de chaque cible, *+ Capability* > *App Groups*, cocher `group.<identifiant de l'appli>`.

## Après une modification de l'appli web
```
npm run ios
```
(recopie `index.html` dans le projet et ouvre Xcode).

## Réglages dans index.html
En haut du script :
- `SITE_URL` : adresse publique de la version web. Sert aux liens partagés depuis l'iPhone et à trouver les fréquences des transports.
- `FREQ_URL` : adresse des fichiers de fréquence, si elle est différente (voir `outils/frequences`).

## Publier sur l'App Store
Dans Xcode : *Product* > *Archive*, puis *Distribute App* > *App Store Connect*. Prévoir dans App Store Connect les captures d'écran, la description, la politique de confidentialité : pas de compte, favoris et photos restent sur l'appareil ; les adresses et positions analysées sont envoyées aux services cartographiques publics (liste dans le README principal).

## Fichiers
- `installer-ios.sh` : préparation du projet (Mac).
- `natif-ios/App/CheckMapNatif.swift` : plugin MonQuartier (lien appli ↔ widget), raccourcis Siri.
- `natif-ios/MonQuartierWidget/` : widget.
- `natif-ios/configurer-xcode.rb` : ajout de la cible widget au projet Xcode.
- `copier-web.js` : copie de l'appli web dans `www/`.

## Achat unique (« CheckMap complet »)

La comparaison d'adresses, le bilan PDF et l'analyse d'annonces se débloquent par un achat unique.

1. Dans App Store Connect, signer le contrat « Apps payantes » (Accords, taxes et services bancaires).
2. Dans l'app, onglet « Achats intégrés », créer un achat **non consommable** dont l'identifiant est l'identifiant de l'app suivi de `.complet` (par exemple `com.aminerifi.checkmap.complet`), choisir le prix et ajouter une capture de l'écran d'achat.
3. Sur le Mac : `npm install` puis `npx cap sync ios` (le module de taille du texte a été ajouté), puis compiler dans Xcode.
4. Pour tester avant la publication, utiliser un compte « Sandbox » (Utilisateurs et accès > Sandbox).

Sur le site, les mêmes fonctions sont verrouillées ; un code d'essai permet de les débloquer sur un appareil.
