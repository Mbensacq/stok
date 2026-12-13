# Caisse et stock de stand

Petite application web pour les stands de convention : catalogue (catégories, produits, lots), caisse qui calcule le total à saisir sur le terminal de paiement, suivi du stock et préparation des quantités à refaire avant chaque convention.

Aucun serveur ni compte : les données restent dans le navigateur de l'appareil. L'appli fonctionne hors ligne après une première visite, et peut s'installer sur l'écran d'accueil d'un téléphone.

## Fonctions

| Onglet | Rôle |
| --- | --- |
| Caisse | Toucher les produits et les lots pour composer le ticket, choisir le moyen de paiement, calculer la monnaie à rendre, valider : le stock est déduit. |
| Stock | Stock actuel, objectif pour la prochaine convention, quantité à refaire, ventes de référence, liste imprimable. |
| Catalogue | Catégories (avec couleur), produits (prix, stock, objectif), lots à contenu fixe ou « N au choix dans une catégorie ». |
| Carte | Carte des prix à afficher sur le stand (plein écran ou impression). |
| Bilan | Chiffre d'affaires par convention, répartition par moyen de paiement, produits et lots vendus, liste des ventes (suppression = remise en stock), export CSV. |
| Réglages | Nom du stand, export et import des données (sauvegarde, changement d'appareil, partage du catalogue seul). |

Toute modification importante peut être annulée depuis la notification qui s'affiche juste après.

## Mise en ligne sur GitHub Pages

1. Mettre ces fichiers à la racine d'un dépôt GitHub.
2. Dans le dépôt : Settings > Pages > Source « Deploy from a branch », branche `main`, dossier `/ (root)`.
3. L'appli est disponible à l'adresse `https://<utilisateur>.github.io/<dépôt>/`.

À chaque nouvelle version, changer la constante `VERSION` dans `sw.js` pour que les appareils récupèrent la mise à jour (elle s'applique au chargement suivant).

## Application Android (APK)

L'appli existe aussi en APK (dossier `android/`, projet Capacitor). Les données restent sur le téléphone ; « Exporter » ouvre le partage Android pour enregistrer le fichier (Drive, Fichiers) ou l'envoyer. Le même fichier s'importe dans l'APK ou dans la version web.

Dernière version : <https://github.com/Mbensacq/stok/releases/latest/download/stok.apk>
(sur le téléphone : autoriser l'installation d'applis inconnues pour le navigateur ou l'appli Fichiers).

L'appli vérifie au lancement s'il existe une version plus récente dans Releases. Si oui, un bandeau « Mettre à jour » télécharge l'APK et ouvre l'installateur Android. La première fois, Android demande d'autoriser Stok à installer des applis. Chaque installation reste confirmée par l'utilisateur, et seul un APK signé avec la même clé est accepté.

### Construction automatique

À chaque push sur `main`, GitHub Actions construit un APK signé et le publie dans Releases. Il faut une seule fois ajouter deux secrets (Settings > Secrets and variables > Actions) :

| Secret | Valeur |
| --- | --- |
| `STOK_KEYSTORE_BASE64` | le fichier `stok-release.jks` encodé en base64 (`base64 -w0 stok-release.jks`) |
| `STOK_KEYSTORE_PASSWORD` | le mot de passe de la clé |

Toujours signer avec la même clé : sinon Android refuse la mise à jour et il faut désinstaller (ce qui efface les données).

### Construction locale

Node 24, JDK 21 et le SDK Android sont nécessaires.

```bash
npm ci
cp android/keystore.properties.example android/keystore.properties   # puis renseigner le chemin et le mot de passe
npm run apk:release   # APK dans android/app/build/outputs/apk/release/
```

Après une modification de `index.html`, `style.css` ou `app.js`, `npm run sync` recopie l'appli web dans le projet Android.

## Limites

- Les données sont propres à un appareil (navigateur ou appli) : deux téléphones sur le même stand ne se synchronisent pas. Exporter régulièrement depuis Réglages.
- Désinstaller l'APK efface ses données : exporter avant.
- Le paiement par carte reste fait sur le terminal : l'appli donne le total, à saisir à la main.

## Fichiers

| Fichier | Contenu |
| --- | --- |
| `index.html` | Structure de la page |
| `style.css` | Mise en forme (clair et sombre, mobile, impression) |
| `app.js` | Logique de l'application |
| `sw.js` | Cache hors ligne |
| `manifest.webmanifest`, `icon.svg` | Installation sur l'écran d'accueil |
| `android/`, `capacitor.config.json`, `scripts/build-web.mjs` | Projet Android |
| `.github/workflows/android.yml` | Construction et publication de l'APK |
