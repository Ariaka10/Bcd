<p align="center"><img src="build/icon.png" width="96" alt=""></p>

<h1 align="center">BCD</h1>

<p align="center"><b>La bibliothèque de l'école, simplement.</b><br>
Gérez les livres, les prêts et les élèves de votre BCD — pensée pour la maternelle et l'élémentaire.<br>
Gratuite, en français, sans abonnement, et les données restent sur l'ordinateur de l'école.</p>

<p align="center"><img src="docs/captures/espace-eleve.png" width="820" alt="Espace élève : thèmes en gros boutons et livres avec leur disponibilité"></p>

---

## ✨ En bref

| | |
|---|---|
| 📚 **Catalogue** | Ajout d'un livre en tapant son ISBN : la fiche arrive de la **BnF**. Cote calculée automatiquement, numéro d'exemplaire simple (1, 2, 3…), couverture, thèmes, mots-clés. |
| 🛎️ **Prêts** | Comptoir **avec ou sans douchette** : on touche l'avatar de l'enfant (ou on passe sa carte), puis le livre. **Libre-service** activé par l'enseignant·e. Retards, réservations, prêt à toute une classe, fin d'année. |
| 🧒 **Élèves** | Import depuis **ONDE**, connexion par **avatar** (sans mot de passe), thèmes en gros boutons, avis en frimousses 😍🙂😐. |
| 💾 **Sécurité** | Sauvegarde toutes les 30 minutes et à chaque fermeture, copie sur **clé USB** (elle aussi toutes les 30 minutes), **sauvegarde en ligne chiffrée** (Nuage d'apps.education.fr), assistant de rentrée. **Aucune donnée d'élève ne quitte l'ordinateur en clair.** |
| 🪟 **Windows** | Un installateur, ou un **zip sans installation** pour les PC qui bloquent les installations. Rien d'autre à installer. |

## 📖 Documentation

- **[Guide d'utilisation (PDF)](docs/Guide-BCD.pdf)** : présentation, installation, chaque fonction et chaque profil, avec captures d'écran.
- **[Guide du Nuage (PDF)](docs/Guide-Nuage-BCD.pdf)** : brancher la sauvegarde en ligne chiffrée sur le Nuage d'apps.education.fr,
  pas à pas (adresse WebDAV, mot de passe d'application, phrase secrète, restauration, messages d'erreur).
- **Protection des données : [PDF](docs/BCD-RGPD.pdf) ou [Word à compléter](docs/BCD-RGPD.docx)** : fiche de registre des activités de traitement, inventaire des données,
  durées de conservation, flux réseau, sécurité et modèle d'information des familles, à compléter par l'école.
- **[Configuration requise](configuration-requise.md)** : Windows 10 ou 11 64 bits (secours 32 bits), matériel, écran, périphériques,
  droits et adresses Internet à autoriser.
- **[Formats des sauvegardes (`.bcdl`, `.bcdx`, `.bcdc`)](format.md)** : structure des fichiers, chiffrement des copies en ligne et de la
  réserve de couvertures, et comment les relire sans BCD.

Pour les refaire après une évolution : `node --disable-warning=ExperimentalWarning docs/guide/build.mjs`, `node docs/nuage/build.mjs`, `node docs/rgpd/build.mjs`
et `NODE_PATH=$(npm root -g) node docs/rgpd/build-docx.cjs` (paquet npm `docx`)
(Playwright et Chromium nécessaires).

## 📥 Télécharger et installer

**Configuration requise : Windows 10 ou 11, 64 bits** (version de secours pour les Windows 32 bits : voir plus bas).
Windows 7, 8 et 8.1 ne sont pas pris en charge. Détails (matériel,
écran, droits, adresses Internet utilisées) : **[configuration-requise.md](configuration-requise.md)**.

Les fichiers sont fabriqués **et testés sur Windows** automatiquement à chaque nouvelle version :
onglet **[Releases](../../releases)** (versions publiées) ou **Actions** → dernière exécution « Application Windows » → **Artifacts**.

| Fichier | Pour qui ? |
|---|---|
| `Installer-BCD-x.y.z.exe` | Cas général : double-clic, **sans droits administrateur**. Une icône BCD apparaît sur le bureau. |
| `BCD-x.y.z-sans-installation.zip` | PC qui refuse les installations (PC de mairie…) : dézipper n'importe où puis lancer `BCD.exe`. |
| Raccourci « BCD dans le navigateur » | Installé avec BCD (menu Démarrer ; `BCD dans le navigateur.cmd` dans la version zip). Roue de secours si la fenêtre de BCD ne s'affiche pas : même BCD, ouverte dans Edge ou Firefox. On l'arrête avec le bouton **⏻ Fermer BCD**. |
| `Installer-32bits-BCD-x.y.z.exe`<br>`BCD-x.y.z-32bits-sans-installation.zip` | **Secours** : uniquement pour un Windows 10 ou 11 en **32 bits**. Voir l'avertissement ci-dessous. |

> [!CAUTION]
> **Version 32 bits : un dépannage, pas une solution durable.** Un PC 64 bits est aujourd'hui la norme, et c'est
> lui qu'il faut privilégier : si « Type du système » indique un processeur **x64**, réinstaller Windows 10 ou 11 en
> **64 bits** est la vraie solution ([comment vérifier](configuration-requise.md#système-dexploitation)).
>
> La version 32 bits repose sur **Electron 43**, le dernier qui existe en 32 bits pour Windows. Elle reçoit les mêmes
> fonctions que la version 64 bits, mais son moteur ne sera plus corrigé dès qu'Electron 43 ne sera plus suivi
> (dans quelques mois). **Conseil : la réserver à un PC qui reste hors ligne**, ou qui ne sert qu'à BCD.

> Windows peut afficher « Windows a protégé votre ordinateur » (application non signée) :
> cliquer sur *Informations complémentaires* puis *Exécuter quand même*.

Au premier lancement, l'application demande le nom de l'école et crée le compte administrateur.

## 🖼️ Aperçu

<table>
<tr>
<td width="50%"><img src="docs/captures/accueil.png" alt="Tableau de bord"><br><sub><b>Tableau de bord</b> — prêts en cours, retards, statistiques</sub></td>
<td width="50%"><img src="docs/captures/comptoir.png" alt="Comptoir de prêt"><br><sub><b>Comptoir</b> — l'enfant par son avatar, le livre par son titre ou son numéro</sub></td>
</tr>
<tr>
<td><img src="docs/captures/connexion-eleve.png" alt="Connexion élève"><br><sub><b>Connexion des élèves</b> — sa classe, puis son avatar</sub></td>
<td><img src="docs/captures/fiche-classe.png" alt="Fiche classe"><br><sub><b>Fiche classe</b> imprimable — qui a quel livre</sub></td>
</tr>
<tr>
<td><img src="docs/captures/inventaire.png" alt="Tous les livres"><br><sub><b>Tous les livres</b> — l'inventaire complet, à imprimer ou exporter</sub></td>
<td><img src="docs/captures/rentree.png" alt="Assistant de rentrée"><br><sub><b>Assistant de rentrée</b> — import ONDE, élèves partis, classes vides</sub></td>
</tr>
</table>

## 🧰 Toutes les fonctionnalités

### Catalogue
- **Notices prêtes à l'emploi par ISBN** : catalogue de la **BnF**, complété par Open Library et Google Books
  (couverture, résumé). Doublons détectés, accents abîmés corrigés automatiquement.
- **Couvertures automatiques** : récupérées à l'enregistrement (service officiel de la BnF, Open Library, Google Books,
  Amazon en option) et gardées sur l'ordinateur,
  donc visibles même sans Internet ; bouton pour chercher en une fois celles des livres déjà enregistrés ou importés.
  Sur la fiche d'un livre, bouton **« 🔎 Chercher par titre et auteur »** : plusieurs couvertures sont proposées
  (utile sans ISBN ou pour une autre édition), vous validez celle qui correspond.
  Sinon, photo ou image du PC (ou collée avec Ctrl+V).
- **Cotes calculées automatiquement** : genre + 3 lettres de l'auteur (`A RAM`, `R DAH`, `BD AST`…),
  indice Dewey pour les documentaires (`590 LED`).
- **Numéros d'exemplaire simples** (1, 2, 3…), affichés en grand à l'enregistrement pour les écrire sur le livre.
- **Thèmes** (image, couleur, visibles ou non par les élèves) et **mots-clés**.
- **Périodiques** : chaque magazine avec ses numéros (prêtables un par un), suivi de l'abonnement ;
  type **Multimédia** pour les CD et DVD.
- **Recherche** simple (sans se soucier des accents) et avancée ; **Tous les livres** : inventaire complet.
- **Menu à gauche ou barre en haut**, au choix de chaque adulte (*Paramètres → Mon compte*) ; réduit aux icônes sur un écran moyen.
- **Tous les tableaux** se trient d'un clic sur une colonne (▲▼) et ont un champ « Chercher dans ce tableau » (Ctrl+F).
- **Import d'un catalogue existant** : Hibouthèque (*Administration → Document → Export des documents en CSV*),
  ou tableur (CSV ou XML). Colonnes reconnues automatiquement, aperçu avant import, numéros d'origine conservés.
- **Étiquettes des livres** sur planche A4 : livres ajoutés aujourd'hui, depuis une date, plage de numéros ou sélection ;
  formats 3 × 8, 3 × 7, 2 × 7, 4 × 10, 5 × 13 ou sur mesure, avec ou sans marge, en commençant sur une planche entamée ;
  numéro en grand, cote, code-barres (douchette), titre, nom de l'école.
- **Désherbage** par lots, **listes thématiques** à imprimer, export Excel (CSV).
- **Auteurs et éditeurs proposés pendant la saisie** : ceux déjà saisis dans la BCD, puis une **liste intégrée**
  d'environ 2 500 auteurs et illustrateurs jeunesse courants en maternelle et élémentaire et des principaux éditeurs
  jeunesse (données de la BnF), sans Internet. L'**éditeur se remplit tout seul d'après le début de l'ISBN**
  (978-2-211 → L'École des loisirs).

### Prêts
- Comptoir **avec ou sans douchette** : l'enfant (classe puis avatar), puis le livre (numéro, titre ou ISBN) ;
  le **retour fonctionne de la même façon** (l'enfant, puis ses livres en grands boutons). Chaque opération est confirmée
  dans une fenêtre, puis le comptoir est prêt pour l'élève suivant.
- **Douchette USB** (lecteur de codes-barres) : carte de lecteur de l'élève, puis livre (code-barres de l'ISBN au dos,
  ou étiquette du numéro d'exemplaire) ; un livre que l'enfant a déjà est rendu. Ailleurs, un livre lu à la douchette
  ouvre sa fiche (ou son ajout s'il n'est pas au catalogue). Fonctionne aussi avec une douchette réglée en clavier américain.
- **Libre-service** : chaque enseignant·e l'active pour ses classes (Paramètres → Mon compte). Sur un poste de la BCD, l'élève
  passe sa carte (ou touche sa classe puis son avatar), montre son livre à la douchette : « C'est noté ! Tu le
  rapportes mardi 15 décembre », lu à voix haute. Retour : le livre seul suffit, puis « Tu as aimé ? » 😍🙂😐.
  Règles de prêt respectées, messages simples (« Montre-le à la maîtresse »), écran verrouillé jusqu'au mot de passe d'un adulte.
- **Prêt à toute une classe** (lot de livres), **réservations** (par un adulte ou « Je le veux ! » de l'élève),
  livre mis de côté au retour.
- **Retards** par classe et **mots aux familles** imprimables (prénom de l'enfant, signés par l'enseignant·e, à découper) ; **fin d'année** : listes par classe et date de retour commune.
- **Élèves partis avec un livre** : signalés à l'import ONDE (« Rendu » / « Perdu »), rubrique dédiée avec mots pour les familles,
  et toujours en tête de « Ma classe » avec une alerte.
- Durées et limites par profil, prolongations, déclaration de perte.

### Élèves et classes
- **Import ONDE** (ou CSV) avec aperçu : nouvelles classes, changements de classe, élèves partis archivés.
- **Fiche classe** et **fiche élève** imprimables, avec le **carnet de lecteur** de l'année.
- **Aperçu avant impression** (A4, portrait ou paysage) pour toutes les impressions.
- Connexion des élèves **sans mot de passe** : classe → avatar → code secret en pictogrammes (facultatif) ;
  **cartes de connexion** imprimables, avec code-barres en option (carte de lecteur pour la douchette).
- **Diplôme du petit lecteur** (fin d'année, A4 paysage en couleur) : les livres empruntés dans l'année, les préférés
  d'abord, le nombre de livres lus, le livre préféré ; signé « La maîtresse » ou « Le maître ». Par élève ou pour
  toute la classe.
- Espace élève pensé pour la maternelle : thèmes en gros boutons, couvertures, **lecture à voix haute** (🔊), « Mes livres »,
  **avis en frimousses** et rayon « Coups de cœur ».
- **Statistiques détaillées** sur l'accueil : prêts par mois, lecteurs, rotation du fonds, classes, livres et thèmes
  préférés ; bilan annuel imprimable, sans nom d'élève.
- Profils **administrateur**, **enseignant**, **élève**, et **« Ajout de livres »** pour un bénévole, un service civique
  ou un stagiaire (catalogue seulement, aucun accès aux élèves ni aux prêts). Les adultes aussi se connectent par **cartes** :
  un clic pour les enseignant·es (mot de passe facultatif, proposé à la première connexion), mot de passe pour l'administrateur.

### Sécurité des données
- Les données restent **sur l'ordinateur** (`Documents\BCD`), rien n'est ouvert sur le réseau.
  Internet ne sert qu'à chercher les notices et les couvertures par ISBN, titre ou auteur (BnF, Open Library, Google Books),
  à vérifier les mises à jour et, si l'école l'active, à envoyer la sauvegarde en ligne chiffrée : aucune donnée d'élève n'est envoyée en clair.
- **Sauvegarde automatique** toutes les 30 minutes pendant l'utilisation et à chaque fermeture, restauration en un clic.
  Chaque modification est enregistrée immédiatement : une coupure de courant ne fait pas perdre la journée.
- **Clé USB repérée dès qu'elle est branchée** : BCD propose d'y faire une sauvegarde ; une clé mémorisée la reçoit
  automatiquement (au branchement et à chaque fermeture), même si Windows lui donne une autre lettre.
- **Sauvegarde en ligne chiffrée** (facultative) : une copie par jour d'utilisation vers le **Nuage d'apps.education.fr**
  (WebDAV ; par sécurité, aucune autre adresse n'est acceptée) ; une copie par jour gardée
  pour les 10 derniers jours d'utilisation (réglable) et une toutes les deux semaines sur 6 mois ; BCD demande avant
  de supprimer les plus anciennes (ou le fait seul, au choix).
  Chiffrée en AES-256 sur l'ordinateur avec la **phrase secrète de l'école** (fiche de secours imprimée) : l'hébergeur ne
  peut pas la lire. La phrase et le mot de passe du Nuage restent dans un coffre protégé par Windows, hors de la base.
  Sur un **ordinateur neuf**, « Récupérer une BCD sauvegardée » dès l'écran de bienvenue.
- **Assistant de rentrée** : suppression des données des élèves partis (RGPD).
- Copie de sécurité avant chaque mise à jour de l'application.

Le détail des nouveautés de chaque version est dans le **[CHANGELOG](CHANGELOG.md)**.

## 🔄 Mises à jour

L'application vérifie au démarrage si une nouvelle version est publiée (*Paramètres → Version et mises à jour*).
Un clic sur « Installer et redémarrer » : barre de progression, puis l'application se ferme et se rouvre toute seule.
- **Version installée** : le nouvel installateur est téléchargé et lancé sans droits administrateur.
- **Version zip** : seule la partie modifiée est téléchargée (quelques Mo) quand le moteur de l'application n'a pas changé ;
  sinon, lien vers le nouveau zip.

Les données sont toujours conservées.

## 🛠️ Pour les développeurs

Il suffit de **Node.js 22.13 ou plus récent** (base SQLite intégrée, aucune dépendance côté serveur).

```bash
npm start          # version web : http://localhost:3000 (données dans data/bcd.sqlite)
npm test           # tests automatiques
npm install        # puis…
npm run app        # application de bureau (Electron)
npm run dist:win   # fabriquer l'installateur et le zip Windows (sous Windows)
```

Variables : `PORT`, `BCD_DB` (chemin de la base). Derrière un proxy : `NODE_USE_ENV_PROXY=1 HTTPS_PROXY=… npm start`.

Publier une version : changer `version` dans `package.json`, ajouter sa rubrique dans le `CHANGELOG.md`,
puis fusionner dans `main`. GitHub fabrique et teste l'application sur Windows, puis crée la **Release** `vX.Y.Z`
avec l'installateur, le zip et les notes du CHANGELOG (une seule fois par version).

```
electron/            application de bureau (fenêtre, menu, sauvegardes, mises à jour)
server/              API HTTP (Node.js)
  routes/            catalogue, prêts, usagers, thèmes, listes, administration
  notice.js          notices BnF / Open Library / Google Books
  covers.js          couvertures récupérées et gardées dans la base
  catalog-import.js  import Hibouthèque / CSV / XML
  cote.js            calcul des cotes
  backup.js          sauvegardes, clé USB, restauration
  cover-store.js     réserve chiffrée des couvertures (rangées une fois, hors des sauvegardes)
  restore.js         fin des restaurations : images reprises dans les réserves (PC, clé USB, Nuage)
  cloud-backup.js    sauvegarde en ligne chiffrée (Nuage d'apps.education.fr, WebDAV)
  usb.js             clés USB repérées au branchement
public/              interface (HTML, CSS, JavaScript)
test/                tests automatiques (node:test)
docs/captures/       captures d'écran (données fictives)
```

## ⚖️ Licence

BCD est un logiciel libre, distribué sous la **[Licence publique de l'Union européenne (EUPL) v1.2](LICENSE)**.
Chacun peut l'utiliser, l'étudier, le modifier et le redistribuer gratuitement ; une version modifiée et
diffusée doit rester sous la même licence (ou une licence compatible), avec son code source.

La licence existe en version officielle française, de même valeur juridique :
[texte de l'EUPL 1.2 en français](https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32017D0863).

Les couvertures récupérées sur Internet ne sont pas couvertes par cette licence ; celles de la BnF sont
réutilisables sous Licence ouverte (source citée sous chaque couverture).

La liste intégrée d'auteurs et d'éditeurs jeunesse (`server/data/jeunesse.json`) est tirée des notices de la
**Bibliothèque nationale de France**, réutilisées sous [Licence Ouverte / Open Licence](https://www.etalab.gouv.fr/licence-ouverte-open-licence).
