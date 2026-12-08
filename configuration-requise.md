# Configuration requise

Ce qu'il faut pour faire tourner **BCD** sur le PC de la bibliothèque.

## En bref

| | Minimum | Conseillé |
|---|---|---|
| **Système** | Windows 10, **64 bits** (secours : 32 bits) | Windows 11 |
| **Processeur** | 2 cœurs, 64 bits (x64) ; 32 bits (x86) avec la version de secours | 4 cœurs |
| **Mémoire** | 2 Go (le minimum de Windows 10 64 bits) | 4 Go |
| **Disque** | 1 Go libre | 2 Go libres, disque SSD |
| **Écran** | 1024 × 768 | 1366 × 768 ou plus |
| **Droits** | Aucun droit d'administrateur nécessaire | — |
| **Internet** | Facultatif | Pour les notices, les couvertures et les mises à jour |

## Système d'exploitation

- **Windows 10 ou Windows 11, en 64 bits.** C'est la version normale de BCD, celle qu'il faut prendre dès que possible.
- **Windows 7, 8 et 8.1 ne sont pas pris en charge.** BCD repose sur Electron, c'est-à-dire sur le moteur de Chrome, qui ne
  fonctionne plus sur ces versions depuis 2023 (Electron 23). Sur Windows 8.1, l'installation peut aller jusqu'au bout,
  mais l'application ne démarre pas.
  - **Un PC sous Windows 8.1 ?** Passez-le à **Windows 11** si le matériel le permet (processeur récent, puce TPM 2.0), sinon
    à **Windows 10 64 bits**. En pratique, une clé de Windows 8.1 active encore Windows 10 : vérifiez que l'activation
    passe bien sur ce PC.
  - **Windows 10** : BCD y fonctionne, mais Microsoft ne publie plus de mises à jour de sécurité gratuites depuis
    octobre 2025. Windows 11 reste préférable quand c'est possible.
- **Windows 10 ou 11 en 32 bits : version de secours.** Electron ne fabrique plus de version 32 bits pour Windows
  depuis Electron 44. BCD propose donc, à côté de la version normale, une **version 32 bits de secours** (depuis la 1.10.3) construite avec
  **Electron 43**, le dernier qui existe en 32 bits : `Installer-32bits-BCD-x.y.z.exe` ou
  `BCD-x.y.z-32bits-sans-installation.zip`.
  - **Le symptôme** : avec la version normale, « Cette application ne peut pas s'exécuter sur votre PC. Pour trouver une
    version pour votre PC, contactez l'éditeur du logiciel. » Depuis la 1.10.2, l'installateur normal le dit dès le
    départ ; depuis la 1.10.3, il indique aussi la version de secours.
  - **Pour vérifier** : *Paramètres → Système → Informations système → Type du système*.
    - « Système d'exploitation 64 bits, processeur x64 » : tout va bien, version normale.
    - « Système d'exploitation **32 bits**, processeur **x64** » : le cas le plus courant sur un PC un peu ancien. Le
      processeur sait faire du 64 bits : la vraie solution est de **réinstaller Windows 10 en 64 bits** (outil de
      création de support de Microsoft, sur une clé USB). La même licence fonctionne, mais la réinstallation efface le
      disque : sauvegardez d'abord ce qui doit l'être. En attendant, ou si ce n'est pas possible, la version de secours
      fonctionne.
    - « Système d'exploitation 32 bits, processeur **x86** » : le processeur ne sait pas faire de 64 bits. Seule la
      version de secours peut fonctionner.
  - **Ses limites** :
    - mêmes fonctions et mêmes données que la version normale (on peut passer de l'une à l'autre : les données restent
      dans `Documents\BCD`) ; elle se met à jour toute seule avec les fichiers 32 bits ;
    - son moteur (Electron 43, donc Chrome) ne recevra plus de correctifs de sécurité dès qu'Electron 43 ne sera plus
      suivi, dans quelques mois. **Conseil : la réserver à un PC qui reste hors ligne**, ou qui ne sert qu'à BCD ;
    - un jour, une nouvelle version de BCD pourra avoir besoin d'un moteur plus récent : la version 32 bits s'arrêtera
      alors à la dernière version compatible ;
    - Windows 32 bits n'utilise que 4 Go de mémoire au plus (environ 3,2 Go en pratique) ; c'est largement suffisant pour BCD,
      qui en occupe une centaine de Mo.
  - Sur un Windows 64 bits, l'installateur 32 bits conseille de prendre la version normale.
- **Windows 10 en mode S, Windows sur processeur ARM** : non testés.
- **macOS, Linux** : pas d'application prête à installer. Un développeur peut lancer BCD depuis les sources (voir la partie
  « Pour les développeurs » du [README](README.md)).

> PC géré par la mairie ou l'intercommunalité : prévenez le service informatique avant de changer de version de Windows ;
> il a souvent son propre système d'installation et ses propres règles.

## Ce que BCD consomme vraiment

Mesuré dans le Gestionnaire des tâches de Windows (colonne *Mémoire*), avec la version 1.10.4 :

| | Version normale (64 bits) | Version de secours (32 bits) |
|---|---|---|
| Au repos, sur l'accueil | **104 Mo** | **96 Mo** |
| Avec 2 195 livres, en parcourant « Tous les livres » | **environ 125 Mo** | **environ 110 Mo** |
| Processeur au repos | 0 % | 0 % |

- La deuxième ligne a été mesurée avec une BCD d'essai réaliste : 2 195 titres, 3 071 exemplaires, 253 élèves
  et 2 339 prêts, en naviguant intensément. La taille du catalogue ne pèse presque plus depuis que « Tous les livres »
  s'affiche par pages de 100 (avant la 1.10.4 : environ 280 Mo au plus fort).
- Le Gestionnaire des tâches montre quatre lignes « BCD » : la fenêtre, le processus principal (avec la base de données)
  et deux petits services d'Electron. Le chiffre total compte les quatre.
- La recherche de couvertures ne fait pas grossir BCD, même longue. Essai avec 2 951 livres à chercher d'un coup
  (BCD de test d'environ 5 000 livres, dont 3 000 albums de maternelle tirés des notices jeunesse de la BnF) :
  environ 120 Mo pendant toute la recherche, 170 Mo au plus fort, et 2 608 couvertures trouvées (88 %).
- Un import de catalogue (3 000 lignes) monte vers 170 à 190 Mo le temps de l'import, puis la mémoire redescend.
- Windows 10 occupe à lui seul 1,2 à 1,5 Go : avec 2 Go de mémoire, BCD tient, à condition de ne pas ouvrir en même temps
  un navigateur ou d'autres gros programmes. Avec 4 Go, BCD tient sans difficulté :
  si le PC rame, c'est le reste (navigateur, antivirus, autres logiciels) qui sature la mémoire.
- **Exemple réel sur un PC « pas top »** : PC de direction d'école de 2013 (Pentium G2020 à 2 cœurs, 4 Go de DDR3, petit
  SSD, Windows 10), déjà lent au quotidien. BCD y occupe **environ 120 Mo**, comme sur un PC récent, soit 3 % de la
  mémoire. Le reste (environ 3,4 Go) est pris par Windows, l'antivirus, le navigateur et les autres logiciels : la mémoire
  est saturée, Windows se sert du disque comme mémoire de secours (disque actif à 100 %), et tout le PC rame. BCD n'en est
  pas la cause. Le remède est d'ajouter de la mémoire : une barrette de 4 Go pour passer à 8 Go coûte 10 à 20 €.

## Matériel

- **Processeur et mémoire** : BCD est léger (voir ci-dessus). Un PC de bureau ou un portable d'une dizaine d'années suffit,
  même avec 2 Go de mémoire s'il ne sert qu'à BCD, pour une école de quelques centaines d'élèves et quelques milliers de livres.
- **Disque dur ou SSD** : c'est ce qui compte le plus pour la vitesse. Sur un vieux disque dur, l'ouverture de BCD peut
  prendre 15 à 30 secondes le matin ; ensuite, tout est fluide. Remplacer le disque par un SSD (environ 25 €) est le
  meilleur moyen de rajeunir un vieux PC.
- **Carte graphique** : aucune exigence. Depuis la 1.9.6, BCD démarre même quand le pilote graphique est absent ou défaillant.
- **Disque** :
  - l'application occupe environ 400 Mo ;
  - les données sont légères. Pour 2 000 livres, une sauvegarde pèse moins d'un Mo et les couvertures environ 60 Mo, rangées
    une seule fois dans le dossier `Couvertures` ;
  - prévoyez 1 Go libre au minimum, 2 Go pour être tranquille (sauvegardes automatiques, copie de sécurité avant chaque mise à jour).
- **Écran** : 1024 pixels de large au minimum. L'interface est vérifiée à 1024 et 1366 pixels de large ; c'est le cas, par
  exemple, d'un écran 1280 × 720 avec un zoom Windows à 125 %.

## Périphériques (facultatifs)

- **Douchette (lecteur de codes-barres) USB** : n'importe quel modèle qui « tape » le code comme un clavier, ce qui est le
  réglage habituel. Sans douchette, on tape le numéro du livre ou on touche l'avatar de l'enfant.
- **Clé USB** : fortement conseillée pour avoir une copie des sauvegardes hors de l'ordinateur. Une petite clé suffit.
- **Imprimante** : pour les étiquettes (planches A4), les cartes de lecteur, les diplômes et la fiche de secours du Nuage.
- **Écran tactile** : utilisable, notamment pour le libre-service des élèves.

## Droits et installation

- **Aucun droit d'administrateur** n'est demandé : l'installateur `Installer-BCD-x.y.z.exe` installe BCD pour l'utilisateur
  Windows courant.
- **PC qui refuse les installations** : la version `BCD-x.y.z-sans-installation.zip` se dézippe n'importe où, puis on lance `BCD.exe`.
- **Message « Windows a protégé votre ordinateur »** : BCD n'a pas de certificat payant. Cliquez sur *Informations
  complémentaires*, puis *Exécuter quand même*.
- **Raccourci « BCD dans le navigateur »** (menu Démarrer, ou `BCD dans le navigateur.vbs` dans la version zip) : si la
  fenêtre de BCD ne s'affiche pas sur un PC, la même BCD s'ouvre dans Edge ou Firefox. Le navigateur consomme davantage de
  mémoire que la fenêtre de BCD (environ 300 à 450 Mo, contre une centaine de Mo pour la fenêtre de BCD), sauf s'il est déjà ouvert. On arrête BCD
  avec le bouton **⏻ Fermer BCD** : fermer l'onglet ne suffit pas.
- **Données** : elles sont rangées dans `Documents\BCD` de l'utilisateur Windows (base, sauvegardes, couvertures, documentation).
  Le compte Windows doit pouvoir écrire dans ce dossier.

## Accès à Internet

BCD **fonctionne sans Internet** : le catalogue, les prêts, les élèves et les sauvegardes sont sur l'ordinateur. Internet sert
seulement à :

| Pour | Adresses |
|---|---|
| Remplir une notice à partir de l'ISBN | `catalogue.bnf.fr`, `openapi.bnf.fr`, `openlibrary.org`, `www.googleapis.com` |
| Récupérer les couvertures | `catalogue.bnf.fr`, `covers.openlibrary.org` ; `images-na.ssl-images-amazon.com` seulement si la source Amazon est cochée dans Paramètres → Catalogue (décochée par défaut) |
| Chercher et installer les mises à jour | `github.com`, `api.github.com` |
| Sauvegarde en ligne (facultative) | le Nuage d'apps.education.fr (`nuageXX.apps.education.fr`) |

Si le réseau de l'école filtre les sites, demandez l'ouverture de ces adresses. Aucun autre envoi n'est fait : pas de
statistiques, pas de publicité, aucun compte à créer.
