# CheckMap

Carte interactive qui note un quartier sur 100 : commerces, santé, écoles, parcs, transports, avec le temps de marche jusqu'au lieu le plus proche.

En ligne : https://donposei81-coder.github.io/checkmap/

## Fichiers
- `index.html` : toute l'application (HTML, CSS, JavaScript).
- `manifest.webmanifest`, `sw.js`, `icon.svg`, `icon-192.png`, `icon-512.png` : installation en PWA et mode hors ligne (seulement quand le site est servi en http/https).
- `outils/lieux/` : lieux du quotidien de toute la France, extraits d'OpenStreetMap chaque semaine en tuiles statiques.
- `outils/frequences/` : calcul de la fréquence des lignes de transport (horaires GTFS).
- `.github/workflows/publier.yml` : publication sur GitHub Pages à chaque modification de l'appli, et nouveau calcul des lieux et des fréquences chaque lundi.
- `app-mobile/` : appli iPhone (Capacitor), widget « Mon quartier » et raccourcis Siri.

## Tester
- Le plus simple : double-cliquer sur `index.html` (Chrome, Edge, Firefox, Safari). Une connexion internet est nécessaire.
- Pour avoir aussi le plan OpenStreetMap et le mode hors ligne, servir le dossier en local : `py -m http.server 8000` (Python) ou `npx serve .` (Node.js), puis ouvrir http://localhost:8000 (ou 3000 avec serve).
- Sur téléphone : héberger le dossier (GitHub Pages, Netlify, etc.), ouvrir l'adresse, puis « Ajouter à l'écran d'accueil ».

## Fonctionnalités
- Recherche d'adresse avec autocomplétion, clic sur la carte, repère déplaçable, géolocalisation.
- Rayon 500 m à 1,5 km, score sur 100 et détail par catégorie : 47 catégories en 7 univers (alimentation et commerces, santé, enfance et éducation, sport-nature-culture, services, mobilité, accessibilité). Dans chaque univers, seules les catégories cochées sont affichées ; « + N autres » montre le reste.
- Sur la carte, chaque lieu est une épingle à la couleur de son univers avec le pictogramme de sa catégorie (le même que dans la liste). Les repères proches sont regroupés : un groupe d'une seule catégorie montre son pictogramme, un groupe mélangé une couronne aux couleurs des univers.
- Toucher le nom d'une catégorie n'affiche plus qu'elle sur la carte, avec un bandeau (« Pharmacies : 4 dans le rayon… ») et les 3 lieux les plus proches dans la liste ; « Tout afficher » revient à l'ensemble.
- Toucher un lieu ouvre sa fiche ; « Itinéraire à pied » trace le chemin depuis l'adresse directement sur le plan (réseau piéton de la Géoplateforme), avec la distance et le temps de marche.
- Temps de marche réels : zones à 5, 10 et 15 min sur le réseau piéton et « Score 15 minutes ».
- Mes trajets (travail, école, famille…) : temps de trajet à pied, à vélo et en voiture depuis chaque adresse testée.
- Résumé sous le score (transports, prix, risques), détaillé après les catégories : risques naturels et technologiques (Géorisques), prix médian au m² des ventes récentes (DVF), transports en commun avec la fréquence de chaque ligne (attente aux heures de pointe, premier et dernier passage) quand les fichiers de fréquence sont publiés, sinon les lignes OpenStreetMap à moins de 400 m. Les lignes et fréquences sont dans l'univers Mobilité.
- Accessibilité : arrêts accessibles en fauteuil, places PMR, toilettes accessibles, ascenseurs publics, feux sonores et passages à bandes podotactiles (OpenStreetMap), avec un score d'accessibilité sur 100 et la part des lieux du quotidien accessibles en fauteuil ; la fiche de chaque lieu indique son accès en fauteuil quand il est renseigné. Packs « Mobilité réduite » et « Malvoyants ».
- Le soir : ambiance (bars, restaurants, cinémas et théâtres, discothèques), part des rues éclairées (étiquette lit d'OpenStreetMap), lieux ouverts après 21 h d'après leurs horaires, police ou gendarmerie la plus proche. Pack « Sortir le soir ».
- Seniors et animaux : bancs publics, maisons et centres de santé, parcs à chiens, animaleries ; packs « Senior » et « Animaux ».
- Appli utilisable avec VoiceOver et TalkBack : libellés des boutons et des repères (nom, catégorie, temps de marche, accès en fauteuil), contrastes vérifiés, taille du texte du téléphone suivie dans l'appli iOS (module Capacitor text-zoom).
- Bruit et qualité de l'air : bruit estimé d'après la distance aux grands axes routiers, aux voies ferrées (BD TOPO de l'IGN) et les plans d'exposition au bruit des aéroports (DGAC) ; concentrations moyennes annuelles de NO₂, PM2,5 et PM10 de la commune (Ineris), comparées aux repères de l'OMS.
- Favoris et historique consultables hors ligne, notes de visite et photos (stockées sur l'appareil).
- En bas du panneau :
  - comparer 2 ou 3 adresses côte à côte (score, transports, prix, risques, bruit, air et chaque catégorie, meilleure valeur en couleur) ;
  - annonce immobilière : coller le lien ou le texte de l'annonce ; l'appli y cherche l'adresse, le quartier ou la ville et lance le bilan. Les sites d'annonces ne laissent pas une appli lire leurs pages : seul le texte collé est analysé, sur l'appareil ;
  - partager le bilan par WhatsApp, SMS ou lien, ou en image PNG ou PDF.
- Assistant qui comprend des phrases en français.
- CheckMap complet, achat unique à 4,99 € dans l'appli iPhone (StoreKit, produit non consommable `<identifiant de l'appli>.complet`), présenté en trois vitrines :
  - choisir où vivre : écoles, collèges et lycées du secteur (voir plus bas), comparaison de 2 ou 3 adresses, analyse d'annonces ;
  - acheter ou louer : historique des prix année par année sur 10 ans (DVF), rentabilité locative (voir plus bas) ;
  - garder une trace : bilan PDF et bilan à sa marque (nom, coordonnées et logo, pour les agences), favoris illimités (3 sans achat).

  Le score, la carte et le reste sont gratuits. Sur le site, les mêmes fonctions sont verrouillées ; un code d'essai les débloque sur un appareil. Le prix affiché sur le site est la constante `PRIX_COMPLET` d'`index.html` ; dans l'appli, c'est le prix de l'App Store.
- Écoles, collèges et lycées (CheckMap complet) : établissements ouverts à moins de 1 km (écoles) et 2 km (collèges, lycées), public ou privé, temps de marche ; indice de position sociale (IPS) comparé à la moyenne du département ; taux de réussite et valeur ajoutée au brevet (collèges) et au bac (lycées généraux et technologiques), comparés à la moyenne des établissements du département. Aucun classement. Rappel de la carte scolaire. Sans achat : le nombre d'établissements et les trois plus proches. Données lues en direct sur data.education.gouv.fr (API Opendatasoft, sans clé).
- Rentabilité locative (CheckMap complet) : surface, prix (prix médian DVF du secteur × surface, modifiable), loyer au m² (Carte des loyers du ministère chargé du Logement, par commune, modifiable) ; rendement brut et net avec hypothèses modifiables (frais d'achat, charges, taxe foncière, mois sans locataire), fourchette tirée de l'intervalle publié avec chaque loyer, fiabilité selon le nombre d'annonces et de ventes. Avant impôts, sans crédit. Loyers lus en direct sur l'API tabulaire de data.gouv.fr.

## Plan
- Un seul plan, dessiné par l'appli (style « Brume ») sur les tuiles vectorielles OpenFreeMap avec MapLibre GL : sol bleu-gris, rues claires et larges, voies rapides couleur sable, eau turquoise, parcs vert sauge, bâtiments bleus en relief (le toit est décalé selon la hauteur du bâtiment et les façades sont dessinées dessous, à partir du zoom 15).
- Secours automatique : si WebGL ou les tuiles OpenFreeMap ne répondent pas, l'appli affiche le Plan IGN (Géoplateforme, France et outre-mer).

## Services utilisés (sans clé, utilisables dans une appli commerciale)
- Bibliothèques (Leaflet, Leaflet.markercluster, MapLibre GL, jsPDF) et police Overpass : copiées dans `lib/` avec leurs licences, servies avec l'appli et embarquées dans l'appli iOS. Aucun CDN.
- Lieux : tuiles pré-calculées chaque semaine depuis les extraits OpenStreetMap de Geofabrik (`outils/lieux`), publiées avec l'appli : réponse en une ou deux secondes, sans dépendre d'un serveur public. En secours seulement (tuiles absentes ou zone vide, par exemple hors de France) : API Overpass, 5 serveurs. Une seule requête par zone, au format CSV, puis filtrage dans l'appli ; si un serveur tarde plus de 6 s, le suivant est interrogé en parallèle, et au bout de 50 s l'appli affiche un message avec un bouton « Réessayer ». Résultats gardés 24 h.
- Adresses (recherche, suggestions, adresse d'un point) : Géoplateforme de l'IGN (`data.geopf.fr/geocodage`, adresses BAN et points d'intérêt), Licence Ouverte. Les résultats proches du point en cours passent devant. Photon n'est appelé qu'en secours, quand la Géoplateforme ne répond pas ou ne trouve rien (adresse hors de France).
- Temps de trajet : itinéraires de la Géoplateforme (`bdtopo-osrm`, réseau BD TOPO). Marche à 5 km/h et vélo à 15 km/h sur l'itinéraire piéton, voiture hors trafic. Zones de marche 5, 10 et 15 min : isochrones de la Géoplateforme (`bdtopo-valhalla`, distance parcourue à 5 km/h).
- Fréquence des transports : horaires GTFS de transport.data.gouv.fr, pré-calculés en fichiers statiques (`outils/frequences`). Sans fichier de fréquence pour la zone, les lignes viennent d'Overpass.
- Risques : API Géorisques. Prix : DVF via l'API du Cerema (URL de préproduction `apidf-preprod.cerema.fr`, à surveiller ; DVF ne couvre pas l'Alsace, la Moselle et Mayotte).
- Bruit : services WFS de la Géoplateforme (`BDTOPO_V3:troncon_de_route`, `BDTOPO_V3:troncon_de_voie_ferree`) et plans d'exposition au bruit de la DGAC (`dgac_peb_plan_wmsv`). Qualité de l'air : fichier de l'Ineris sur data.gouv.fr (Licence Ouverte), pré-calculé en `air/` par `outils/air/air_ineris.py` à chaque calcul des lieux.
- Écoles (CheckMap complet) : API Opendatasoft de data.education.gouv.fr, Licence Ouverte v2.0, jeux `fr-en-annuaire-education`, `fr-en-ips-ecoles-ap2022`, `fr-en-ips-colleges-ap2023`, `fr-en-ips-lycees-ap2023`, `fr-en-indicateurs-valeur-ajoutee-colleges`, `fr-en-indicateurs-de-resultat-des-lycees-gt_v2`. Limites : pas de résultats publiés pour les écoles ; les privés hors contrat ne publient ni IPS ni résultats ; les lycées professionnels n'ont pas leurs résultats affichés ; distances à vol d'oiseau ; la carte scolaire n'est pas publiée de façon nationale.
- Loyers (CheckMap complet) : « Carte des loyers - Indicateurs de loyers d'annonce par commune en 2025 » (ministère chargé du Logement, data.gouv.fr, Licence Ouverte), lue par l'API tabulaire `tabular-api.data.gouv.fr` avec le code de la commune (arrondissement à Paris, Lyon et Marseille). Loyers d'annonce charges comprises, pas des loyers signés ; une valeur par commune, pas par rue. Nouvelle édition chaque année : identifiants des fichiers dans `LOYERS` (index.html).
- Fond de carte : OpenFreeMap (usage commercial autorisé, sans clé), plan IGN en secours (Licence Ouverte). En bas de la carte, en petit : « © OpenMapTiles · © OpenStreetMap », mentions exigées par leurs licences ; OpenFreeMap est cité dans les crédits du panneau.
- La Géoplateforme et OpenFreeMap n'ont pas de quota par appli ; la Géoplateforme limite le débit par adresse IP, donc par téléphone.

## Score sur 100
Chaque catégorie cochée a un poids (ex. transports 3, supermarchés 3, pharmacies 2,5, toilettes 0,5), une distance idéale et un nombre de lieux visé.
Note d'une catégorie = 55 % proximité du lieu le plus proche (pleine note sous la distance idéale, puis divisée par deux à chaque distance idéale en plus) + 45 % choix (nombre de lieux, échelle logarithmique).
Score = moyenne pondérée des catégories cochées. Temps de marche estimé = distance × 1,3 (détours) à 5 km/h.

## Assistant
Analyse les phrases en français directement sur l'appareil : besoins (famille, sans voiture, senior, étudiant, voiture électrique, sport), catégories citées, ajout ou retrait (« ajoute », « retire »), adresse (« près de… », « à Lyon », « 12 rue… »), temps ou distance (« 10 min à pied », « 1 km »), comparaison (« compare avec… »).

## Appli iPhone
Voir `app-mobile/README.md` : un script prépare le projet Xcode (Capacitor, widget « Mon quartier », raccourcis Siri, partage et position natifs). Il faut un Mac avec Xcode pour compiler et un compte Apple Developer pour publier.
Android : même principe avec `npx cap add android` (widget et raccourcis à faire en Kotlin).

## Réglages en haut du script (index.html)
- `FREQ_URL` : adresse des fichiers de fréquence. Vide : l'appli cherche un dossier `freq/` à côté d'elle.
- `SITE_URL` : adresse publique de la version web, pour les liens partagés depuis l'appli iPhone ou un fichier ouvert en local, et pour y trouver les fréquences.
