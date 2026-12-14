# Historique des versions

Toutes les évolutions notables de **BCD**. Les numéros suivent la forme `majeure.mineure.correctif`.

## [1.10.10] — 2026-12-14 · Chasse aux bugs

Une journée de vérification complète : chaque écran ouvert avec chaque rôle (administrateur, enseignante, compte
Ajout de livres, élève, petit écran), plus de 450 clics automatiques sur tous les boutons, et 1 658 appels au serveur
avec des données volontairement absurdes. Aucune erreur dans les écrans ; voici ce qui a été corrigé.

- **Le serveur ne répond plus jamais « Erreur interne » à des données mal formées** : une requête vide, un texte ou
  une liste à la place des informations attendues, un identifiant manquant ou de travers sont maintenant refusés
  avec un message clair. Cela ne pouvait pas arriver en utilisant BCD normalement, mais un plantage de ce genre
  aurait pu masquer un vrai problème.
- **Recherche d'un exemplaire par son code-barres** (fonction interne, pas encore utilisée par les écrans) : elle
  plantait à chaque appel. Corrigée et testée, pour le jour où elle servira.
- **Couvertures de remplacement** : un mot très long (« Anticonstitutionnellement ») est coupé avec un tiret et la
  suite passe à la ligne, au lieu d'être perdue. Quand le titre est trop long, la dernière ligne garde toujours un
  bout de mot avant « … » (elle pouvait n'afficher que « … »).

## [1.10.9] — 2026-12-14 · Mon compte, menu au choix, couvertures, retards par classe

Cette entrée regroupe les versions **1.10.6 à 1.10.9** (13 et 14 décembre 2026). Les numéros entre crochets
indiquent la version qui a apporté chaque nouveauté.

### 👤 Mon compte et personnalisation

- **« Mon compte » devient le premier onglet de ⚙️ Paramètres** [1.10.7]. Jusqu'ici, on n'y arrivait qu'en cliquant
  sur son prénom en haut à droite, et beaucoup ne le trouvaient jamais.
  - Les **enseignant·es** et le compte **Ajout de livres** ont maintenant, eux aussi, une entrée ⚙️ Paramètres, avec
    deux onglets seulement : *Mon compte* et *Aide et documents* (le guide d'utilisation). Les réglages de l'école,
    du catalogue, des sauvegardes et des mises à jour restent réservés à l'administrateur.
  - Le prénom en haut à droite et l'ancienne adresse mènent au même endroit.
- **Page réorganisée** [1.10.7] : des cartes sur deux colonnes (une seule sur écran étroit) : le profil (avatar, nom,
  identifiant) et le mot de passe, puis la personnalisation et « Pour mes élèves ». La grande grille d'avatars s'ouvre
  dans une fenêtre avec « Changer d'avatar ». Les élèves gardent leur page actuelle.
- **Menu à gauche, au choix** (Mon compte → 🎨 Personnalisation) [1.10.6] : **barre en haut** (par défaut) ou **menu à
  gauche**, sur fond vert, avec le nom de l'école en haut et le compte en bas. Le choix est propre à chaque compte,
  sur le même ordinateur.
  - Sur un écran moyen (1366 × 768, 1280 × 1024…), le menu à gauche n'affiche que les icônes ; le nom apparaît au
    survol. Dans une fenêtre étroite, la barre en haut revient.
  - L'espace des élèves et le libre-service gardent toujours la barre en haut, plus simple pour les petits.
  - Une astuce s'affiche **une seule fois** sur l'accueil, après une semaine d'utilisation. Rien n'est demandé au
    premier démarrage.

### ⏰ Retards et prêts : chacun ses classes

- **Menu des classes dans l'onglet Retards** [1.10.9] : on garde une seule classe pour le tableau, les **mots pour les
  familles** et le fichier CSV. Plus besoin d'imprimer les retards de toute l'école.
- **Chaque enseignante ne voit que ses classes** [1.10.9] (celles où elle est rattachée dans Paramètres → Classes),
  plus ses propres emprunts, dans les **Retards** et les **Prêts en cours**. Seul l'administrateur voit et choisit
  toutes les classes. Le serveur refuse la classe d'une collègue, même en tapant l'adresse à la main.
  - Une enseignante sans classe attribuée voit un message qui explique pourquoi la liste est vide.
  - Le **comptoir** reste ouvert à tous les élèves, puisque n'importe qui peut tenir la BCD. L'historique, la fin
    d'année et les élèves partis ne changent pas.
- **Accueil** [1.10.9] : pour une enseignante, les chiffres « prêts en cours » et « retards » comptent seulement ses
  classes (« vos classes »). Le chiffre des prêts en cours mène directement à l'onglet Prêts en cours.

### 📚 Couvertures de remplacement

- **Livre sans couverture** [1.10.8] : au lieu de l'icône de BCD et d'une lettre, la vignette montre le **titre en
  entier** et le **premier auteur**, sur la **couleur du thème** du livre, avec son **emoji** (🐾, 🏰, 💛…).
  - Sans thème, une couleur sobre, toujours la même pour un titre donné, et l'emoji 📖.
  - Le texte passe en foncé sur les couleurs claires (jaune…) pour rester lisible.
  - Dans les petites vignettes (listes, comptoir), seules la couleur, l'emoji et l'initiale restent.
  - Rien n'est enregistré : la vignette suit les changements de titre ou de thème.

### 🔒 Sécurité

- **Deuxième barrière (Content-Security-Policy)** [1.10.6] : les pages de BCD indiquent au navigateur de n'exécuter
  que les fichiers de programme de BCD, et de ne contacter que BCD. Un texte piégé (titre de livre importé, notice…)
  ne pourrait pas s'exécuter, même si l'échappement des textes l'avait laissé passer. Les couvertures venues
  d'Internet restent affichées.
  - Les boutons « Imprimer » et « Retour » et le retrait des couvertures introuvables ne sont plus écrits dans le
    HTML des pages : ils fonctionnent de la même façon, y compris dans l'aperçu avant impression.

## [1.10.5] — 2026-12-13 · « BCD dans le navigateur » sans VBScript

- **Version zip : le lanceur `BCD dans le navigateur.vbs` devient `BCD dans le navigateur.cmd`.** Les PC de mairie
  bloquent souvent les scripts VBScript (c'est une recommandation de sécurité courante), et Microsoft retire
  VBScript de Windows. Un fichier `.cmd` est rarement bloqué : il s'utilise de la même façon (double-clic). Une
  fenêtre noire s'affiche une fraction de seconde, le temps de lancer BCD.
- Les versions zip déjà en service reçoivent le nouveau lanceur toutes seules : au premier démarrage après la mise à
  jour, BCD pose le `.cmd` à côté de `BCD.exe` et retire l'ancien `.vbs`.
- Version installée : rien ne change, le raccourci « BCD dans le navigateur » du menu Démarrer lance directement BCD.

## [1.10.4] — 2026-12-08 · « Tous les livres » plus léger

- **« Tous les livres » par pages de 100** : avec une vraie BCD (2 200 livres), afficher tout l'inventaire d'un coup
  faisait monter BCD à environ 250 Mo de mémoire. La liste se parcourt maintenant page par page (← Précédent, numéro de
  page, Suivant →) ; le compteur en haut, la recherche, les filtres et le tri portent toujours sur tout le catalogue.
- **Imprimer** (bouton, menu ou Ctrl+P) sort toujours l'inventaire complet : tous les livres sont chargés le temps de
  l'aperçu, puis la page affichée revient.
- Le tri en cliquant sur les en-têtes est retiré de ce tableau (il ne triait que la page affichée) : le menu « Trier par »
  classe tout le catalogue.

## [1.10.3] — 2026-12-08 · Version de secours 32 bits, BCD dans le navigateur

- **Windows 32 bits : version de secours.** Electron ne fabrique plus de version 32 bits pour Windows depuis
  Electron 44 ; BCD publie donc aussi `Installer-32bits-BCD-x.y.z.exe` et `BCD-x.y.z-32bits-sans-installation.zip`,
  construits avec Electron 43, le dernier qui existe en 32 bits. Mêmes fonctions et mêmes données ; elle se met à jour
  avec ses propres fichiers (la version 64 bits ne les prend jamais). À réserver de préférence à un PC hors ligne : son
  moteur ne sera plus corrigé dans quelques mois. Fabriquée et testée sur Windows à chaque version, comme l'autre.
- **Le bon installateur au bon endroit** : l'installateur normal s'arrête tout de suite sur un Windows 32 bits, avec un
  message clair qui indique la version de secours, au lieu de laisser Windows afficher « Cette application ne peut pas
  s'exécuter sur votre PC » au premier lancement. L'installateur 32 bits, lancé sur un Windows 64 bits, conseille la
  version normale. Paramètres → Mises à jour indique « version de secours 32 bits » quand c'est le cas.
- **Copie sur la clé USB toutes les 30 minutes** : quand la clé mémorisée (ou le dossier de sauvegarde choisi) est
  branchée, la sauvegarde des 30 minutes y est aussi copiée, sans message à l'écran. Un seul fichier « (en cours) » sur
  la clé, remplacé à chaque fois puis par la copie de fermeture : la clé garde ses 10 jours d'historique. Même si le
  disque du PC lâche, on ne perd jamais plus d'une demi-heure de travail. Pratique surtout sur un PC hors ligne, où la
  clé est la seule copie hors de l'ordinateur.
- **Correctif** : la sauvegarde des 30 minutes se refaisait même sans aucun changement (elle notait sa propre date dans
  la base). Elle ne se fait plus que s'il y a eu du travail depuis la précédente.
- **Nouveau raccourci « BCD dans le navigateur »** (menu Démarrer ; fichier `BCD dans le navigateur.vbs` dans la
  version zip) : la même BCD, avec les mêmes données, mais ouverte dans Edge, Firefox… au lieu de sa propre fenêtre.
  C'est une **roue de secours** pour un PC où la fenêtre de BCD refuserait de s'afficher. La fenêtre habituelle reste
  conseillée : elle consomme moins de mémoire si le navigateur n'est pas déjà ouvert, et elle garde le verrouillage du
  libre-service.
  - Fermer l'onglet n'arrête pas BCD : le bouton **⏻ Fermer BCD** (en bas à droite de la page), ou l'icône BCD près de
    l'horloge, sauvegarde puis arrête BCD, comme la fermeture de la fenêtre (copie sur la clé USB, copie en ligne si
    elle est réglée).
  - Relancer le raccourci alors que BCD tourne déjà rouvre simplement l'onglet.
  - Fonctionne aussi avec la version de secours 32 bits. Testé sur Windows à chaque version (64 et 32 bits).

## [1.10.2] — 2026-12-07 · Premiers retours du terrain

- **Bouton « Retour » bien visible** : bordure et texte verts, flèche épaisse, sur toutes les pages (fiche d'un livre,
  d'un élève, listes, étiquettes, diplôme, connexion, libre-service). Sur la fiche d'un livre, les flèches ◀ ▶ sont plus
  grandes et indiquent « Livre 3 sur 28 ».
- **Avatars : 135 au lieu de 40**, rangés par familles : animaux (60), monstres et espace, véhicules, nature, fruits et
  gourmandises, jeux et musique. Seulement des pictogrammes que Windows 10 affiche, sans visage ni personnage, et aucun
  pictogramme du code secret.
- **Plus de doublons d'avatar dans une classe** : à la création d'un élève et à l'import ONDE, l'avatar est tiré parmi
  ceux encore libres dans sa classe (les élèves se reconnaissent à leur avatar sur l'écran de connexion et au comptoir).
  Dans la fiche d'un élève, les avatars déjà pris dans la classe sont grisés, avec le prénom au survol ; un élève qui
  change son avatar ne peut pas prendre celui d'un camarade.
- **Windows 32 bits** : l'installateur s'arrête tout de suite avec un message clair et la marche à suivre, au lieu de
  laisser Windows afficher « Cette application ne peut pas s'exécuter sur votre PC » au premier lancement. BCD n'existe
  qu'en 64 bits : Electron ne fabrique plus de version 32 bits pour Windows.
- **Configuration requise** écrite noir sur blanc : nouveau fichier `configuration-requise.md` (Windows 10 ou 11 64 bits,
  pas Windows 7, 8 ni 8.1, ni les Windows 32 bits ; matériel, écran, périphériques, droits, adresses Internet à autoriser), rappelée dans le README
  et dans le guide d'utilisation.

## [1.10.1] — 2026-12-06 · Retouches de l'interface

- **Onglet Sauvegardes repensé** : un seul gros bouton, « Sauvegarder maintenant » ; trois cases d'état (cet ordinateur,
  clé USB, Nuage), vertes quand tout va bien, orange quand il y a une chose à faire, avec le lien pour la faire ; une phrase
  qui résume (« Les données de la BCD sont à l'abri ») ; « Restaurer » devient « Revenir à cette sauvegarde » ; les actions
  rares (exporter une copie, restaurer depuis un fichier) sous le tableau ; les explications repliées dans « Comment ça
  marche ? ».
- **Taille des sauvegardes** : affichée en Ko sous 1 Mo (« 85 Ko ») ; depuis la 1.10.0, les sauvegardes légères
  s'affichaient « 0,0 Mo », comme si elles étaient vides.
- **Espace élève** : le bouton 🔊 est à côté du titre, il ne cache plus la fin du titre imprimé sur la couverture ; les
  cases de thèmes sont centrées.
- **Fiche d'un livre** : le bouton **Supprimer** n'est plus collé à **Modifier** ; il est rangé en bas de la fiche
  (« Supprimer ce livre du catalogue »), toujours avec une confirmation.
- **Accueil** : « Prêts par classe » et « Fonds par type » l'un sous l'autre (plus de grand vide) ; les dernières
  acquisitions en une rangée de couvertures au lieu d'une longue colonne.
- **Petits écrans** (1024 px de large, ou écran 1280 px zoomé à 125 %) : le menu du haut tient sur une ligne
  (pictogrammes masqués, nom d'école long abrégé avec « … ») ; « Paramètres » sortait de l'écran. Vérifié sur toutes les
  pages en 1366 et 1024 px de large : plus aucun débordement.
- **Import d'un catalogue existant** : BCDI et PMB ne sont plus cités. Aucun réglage n'est prévu pour leurs exports ;
  l'import reste fait pour Hibouthèque et pour tout tableau CSV ou XML (Excel, LibreOffice…). Textes corrigés dans
  l'application, le README et le guide d'utilisation.

## [1.10.0] — 2026-12-03 · Couvertures rangées à part, sauvegardes 100 fois plus légères

Les images des couvertures faisaient l'essentiel de chaque sauvegarde (environ 60 Mo pour 2 000 livres), recopiées à
chaque fois alors qu'elles ne changent presque jamais.

- **Réserve de couvertures** : les images sont rangées **une seule fois** dans le dossier `Couvertures`, à côté des
  sauvegardes. Chaque sauvegarde n'ajoute que les nouvelles images. Mesuré pour 2 000 livres : une sauvegarde passe de
  **59 Mo à 0,2 Mo** (plus les données : élèves, prêts…), et elle se fait trois fois plus vite.
- **Chiffrée, lisible seulement par BCD** : AES-256-GCM, avec une clé tirée au hasard et gardée dans la base (donc dans
  chaque sauvegarde). Sans une sauvegarde de cette BCD, les fichiers de la réserve sont illisibles ; une image modifiée ou
  abîmée est repérée et ignorée.
- **Clé USB** : la réserve y est recopiée (seulement les nouveaux fichiers). **Nuage** : envoyée dans
  `BCD-sauvegardes/Couvertures`, seulement les nouveaux fichiers ; la copie chiffrée quotidienne ne pèse plus que
  quelques centaines de Ko.
- **Restauration** : les images sont reprises dans la réserve de l'ordinateur, puis de la clé USB, puis du Nuage. Si
  aucune ne les a, tout le reste est restauré ; les couvertures venues d'Internet sont retéléchargées, seules les photos
  faites à la main seraient perdues. « 🔍 Vérifier » indique avant si des images manquent.
- **Ménage** : une image plus utilisée (livre supprimé, couverture changée) reste 6 mois dans la réserve, pour les
  anciennes sauvegardes, puis disparaît ; les petits fichiers sont regroupés.
- Les sauvegardes d'avant la 1.10, la sauvegarde avant une mise à jour et « Enregistrer une sauvegarde » (fichier à
  télécharger) restent **complètes**, images comprises.

## [1.9.6] — 2026-12-03 · Moins de mémoire

Mesuré avec une BCD de 2 000 livres et leurs couvertures.

- **Sauvegardes** (fermeture, toutes les 30 minutes, manuelles, avant une mise à jour) : la base est compressée par
  morceaux de 4 Mo au lieu d'être chargée en entier. Pour une base de 150 Mo, une sauvegarde demandait **462 Mo** de
  mémoire en plus ; elle en demande maintenant **34 Mo**, quelle que soit la taille de la base. Le format `.bcdl` reste du
  gzip standard (voir `format.md`) : les anciennes sauvegardes se relisent comme avant.
- **Accélération graphique désactivée** : 60 à 80 Mo de moins, et plus de risque de fenêtre noire avec les pilotes
  graphiques anciens des PC d'école. `BCD_GPU=1` la réactive si besoin.
- **Sauvegarde en ligne** : la copie chiffrée est envoyée au Nuage directement depuis le fichier, sans être chargée en mémoire.
- **Mises à jour** : l'installateur (près de 100 Mo) est écrit sur le disque au fil du téléchargement, au lieu d'être gardé
  deux fois en mémoire.
- Au total, au repos : environ 440 Mo au lieu de 530 Mo pour l'ensemble des processus de BCD (mesure sous Linux ;
  Windows compte un peu différemment, mais le gain est du même ordre).

## [1.9.5] — 2026-12-03 · Sauvegarde en ligne : le Nuage d'apps.education.fr uniquement

### Sauvegarde en ligne
- **Par sécurité, seul le Nuage d'apps.education.fr est accepté** (service de l'Éducation nationale, hébergé en France) :
  BCD refuse toute autre adresse (autre Nextcloud, `http://`, autre port…) **avant** d'envoyer quoi que ce soit, mot de passe
  compris. Même chose pour la récupération sur un nouvel ordinateur.
- Le Nuage ne peut plus rediriger BCD vers un autre serveur : une redirection est refusée.
- **La destination « dossier synchronisé » (OneDrive, Google Drive…) est retirée.** Une adresse enregistrée avant cette version
  qui n'est pas celle du Nuage est signalée dans Paramètres et n'est plus utilisée.
- Restauration : onglets « Nuage » et « Fichier » (un `.bcdx` téléchargé depuis le Nuage se restaure toujours).

### Documentation
- **Nouveau : Guide du Nuage** (PDF, 10 pages), pas à pas et illustré : trouver l'adresse WebDAV, créer un mot de passe
  d'application, la phrase secrète et la fiche de secours, connecter BCD, récupérer la BCD sur un nouvel ordinateur, et que
  faire pour chaque message d'erreur. Dans Paramètres → Aide et documents et dans `Documents\BCD\Documentation`.
- Guide d'utilisation, dossier RGPD (PDF et Word), README et `format.md` mis à jour. Le Word déjà complété par l'école
  n'est pas remplacé : « Obtenir un modèle vierge » donne la nouvelle version.

## [1.9.4] — 2026-12-02 · Libre-service verrouillé, sécurité renforcée

Suite à une relecture externe du code.

### Libre-service
- **La fenêtre est vraiment verrouillée** pendant le libre-service : plein écran, toujours au premier plan, **sans menu**
  (la touche Alt n'ouvre plus « Fichier → Ouvrir le dossier des données »), raccourcis coupés (F12, Ctrl+Maj+I, Ctrl+R…).
- **Touche Windows, Alt+Tab** : BCD revient aussitôt devant et demande le prénom d'un adulte.
- **Fermer la fenêtre** (croix, Alt+F4) demande aussi le prénom d'un adulte, puis BCD se ferme.
- **Pour sortir : le prénom** d'un·e enseignant·e ou de l'administrateur, sans tenir compte des majuscules ni des accents
  (« elodie » pour Élodie). Le mot de passe marche toujours.
- Un prénom erroné ne renvoyait plus à l'écran de connexion (la fenêtre de saisie disparaissait).

### Sécurité
- **Outils de développement désactivés** dans l'application installée et dans la version zip (F12 ne fait plus rien).
  En cas de dépannage : lancer BCD avec la variable `BCD_DEVTOOLS=1`.
- **Une autre page web ouverte sur l'ordinateur ne peut plus agir sur BCD** : toute modification doit venir de BCD
  elle-même (en-tête `Origin`) et être envoyée en JSON ; les formulaires « texte » d'un autre site sont refusés.
- **Coffre des secrets** (clé et mot de passe de la sauvegarde en ligne) : si le chiffrement de Windows est indisponible,
  BCD refuse de les enregistrer au lieu de les écrire en clair.
- Version serveur (`npm start`) : accessible depuis cet ordinateur seulement par défaut (`HOST=0.0.0.0` pour l'ouvrir au réseau).

### Sauvegardes
- Chaque sauvegarde est **forcée sur le disque** avant d'être renommée : une coupure de courant à ce moment-là ne laisse plus
  de fichier vide.
- Les restes d'une sauvegarde interrompue (fichiers `.part`) sont supprimés.

## [1.9.3] — 2026-12-02 · Sauvegardes rangées, aide et documents dans BCD

### Sauvegardes
- **Le dossier des sauvegardes est rangé** : un sous-dossier par type dans `Documents\BCD\Sauvegardes`
  (*1 - À la fermeture*, *2 - Pendant l'utilisation*, *3 - Manuelles*, *4 - Avant une mise à jour*, *5 - Avant une restauration*),
  des fichiers au nom de leur date (« 2026-12-02 16h30.bcdl ») et un **LISEZ-MOI** qui explique lequel choisir.
  Les sauvegardes déjà présentes y sont rangées au premier démarrage.
- **Les sauvegardes deviennent des fichiers `.bcdl`** (l pour local) : un seul fichier par sauvegarde, **compressé**
  (environ trois fois plus petit hors couvertures). Sur l'ordinateur, sur les clés USB et pour « Enregistrer une sauvegarde… ».
- Les **anciennes sauvegardes `.sqlite`** sont toujours listées, vérifiées et restaurées ; elles disparaissent peu à peu
  avec le renouvellement habituel.
- Sur une clé USB, pas de sous-dossier (un seul type de sauvegarde), mais les mêmes noms datés. Les autres fichiers de la
  clé ne sont jamais touchés.

### Aide et documents
- **Nouvel onglet Paramètres → 📖 Aide et documents** : le guide d'utilisation, le dossier RGPD (PDF à lire, Word à
  compléter), la licence et les crédits, chacun expliqué en quelques phrases, avec un bouton pour l'ouvrir dans le lecteur
  PDF ou le traitement de texte de l'ordinateur.
- Ces documents sont livrés avec BCD et copiés dans **`Documents\BCD\Documentation`**. Les PDF sont mis à jour avec BCD ;
  le **Word complété par l'école n'est jamais remplacé**. « Obtenir un modèle vierge » en crée une copie neuve à côté.
- Le guide s'ouvre aussi avec la touche **F1** (menu Aide), et depuis **Mon compte** pour les enseignant·es.
- Guide allégé (5,6 Mo au lieu de 7,7) et mis à jour.

### Documentation
- **`format.md`** (à la racine du dépôt) décrit les deux formats de sauvegarde : `.bcdl` (locale) et `.bcdx` (en ligne,
  chiffrée), et comment les relire sans BCD.

## [1.9.2] — 2026-12-02 · Magazines à la douchette

### Magazines
- **Le code-barres d'un magazine est reconnu** (code de presse commençant par 977, avec ou sans le petit code à droite) :
  - **Ajouter** : la fiche du magazine est préparée (type Périodique, notice de la BnF trouvée par son ISSN) ;
    s'il est déjà au catalogue, BCD le dit et propose **« Ajouter un numéro »**, avec le numéro deviné d'après le petit code
    à droite du code-barres quand il existe.
  - **Comptoir** : le code-barres désigne le titre ; s'il ne reste qu'un numéro disponible, il est prêté directement, sinon BCD
    demande le numéro BCD du magazine (étiquette) et liste les numéros possibles. Au retour, le code-barres rend le numéro
    emprunté par l'enfant.
  - Un magazine enregistré avec son ISSN tapé (« 1234-5678 ») est retrouvé par son code-barres, et inversement.

## [1.9.1] — 2026-12-02 · Guide d'utilisation, dossier RGPD, Paramètres en onglets

### Sauvegarde en ligne (expérimental)
- **Anciennes copies : BCD demande avant de supprimer.** Une fenêtre sur l'accueil propose de supprimer les anciennes
  copies (« Plus tard » : BCD redemande une semaine après). Case « Ne plus me demander » pour que le ménage se fasse
  tout seul à chaque envoi ; le choix se change dans Paramètres → Sauvegarde en ligne.
- **Ce qui est toujours gardé** :
  - une copie par jour (la dernière de la journée) pour les **10 derniers jours d'utilisation**, réglable (5, 10, 20 ou 30) :
    fermer BCD plusieurs fois dans la même journée ne fait plus disparaître les jours précédents ;
  - **une copie toutes les deux semaines sur les 6 derniers mois**, au cas où une erreur serait remarquée tard.
- Avant, BCD gardait les 30 dernières copies et supprimait les autres sans demander.

### Documentation
- **Guide d'utilisation** illustré (PDF, 28 pages) : présentation, installation, connexion, catalogue, prêts, libre-service,
  élèves et classes, espace élève, chaque profil, paramètres, sauvegardes, rentrée, questions fréquentes.
- **Dossier RGPD** (PDF) pour la direction et le DPD académique : fiche de registre, inventaire des données, durées de
  conservation (sauvegardes comprises), ce qui sort de l'ordinateur, sécurité, modèle d'information des familles.
  Aussi en **version Word** (champs à compléter surlignés en jaune).

### Données personnelles
- Les copies faites **avant une mise à jour** ne sont plus gardées indéfiniment : seules les 3 dernières restent
  (elles conservaient sinon les données des élèves partis).

### Interface
- **Paramètres en onglets** : 🏫 École et prêts, 📚 Catalogue (couvertures, entretien), 💾 Sauvegardes (sur l'ordinateur,
  clé USB, en ligne) et 🔄 Version. BCD rouvre le dernier onglet utilisé ; les rappels de l'accueil mènent directement
  au bon onglet.
- **Usagers en grille** : « 2 livres à récupérer » passe à la ligne au lieu de dépasser de la carte de l'élève.

## [1.9.0] — 2026-12-01 · Sauvegarde en ligne chiffrée

### Sauvegarde en ligne
- Fonction **expérimentale** (signalée comme telle dans les Paramètres).
- **Option à activer avec un interrupteur** (Paramètres → Sauvegarde en ligne), désactivée par défaut. Désactivée, rien
  ne quitte l'ordinateur ; les réglages (phrase, Nuage, dossier) sont gardés pour la réactiver plus tard.
- **Une copie de la BCD part en ligne** chaque jour d'utilisation : à la fermeture de l'application s'il y a eu des
  changements, et une fois par jour si elle reste ouverte. Les 30 dernières copies sont gardées.
- **Deux destinations, au choix ou ensemble** :
  - le **Nuage d'apps.education.fr** (ou tout autre Nextcloud) : BCD envoie la copie lui-même, rien à installer.
    Il suffit de l'adresse WebDAV, de l'identifiant et d'un **mot de passe d'application** (aide pas à pas dans BCD) ;
  - un **dossier synchronisé** (OneDrive, Google Drive, Nextcloud…) déjà installé sur l'ordinateur.
- **Toujours chiffrée** (AES-256) avant de quitter l'ordinateur, avec la **phrase secrète de l'école** : sans elle,
  la copie est illisible, pour l'hébergeur comme pour tout le monde. BCD propose une phrase solide et imprime une
  **fiche de secours** à ranger avec les papiers de l'école. Majuscules, espaces et tirets sont sans importance quand on la retape.
- La phrase et le mot de passe du Nuage sont gardés dans un **coffre protégé par Windows**, jamais dans la base :
  ils ne se retrouvent donc dans aucune sauvegarde ni sur aucune clé USB.
- **Rappel sur l'accueil** si aucune copie n'a réussi depuis 7 jours, ou si la phrase doit être retapée sur cet ordinateur.

### Sauvegardes sur l'ordinateur
- Le tableau des sauvegardes n'affiche plus que **la plus récente** : « Voir plus » montre toutes les autres, « Voir moins » les replie.

### Récupérer la BCD
- **Ordinateur neuf** : bouton « ♻️ Récupérer une BCD sauvegardée » dès l'écran de bienvenue. Nuage, dossier ou fichier,
  la copie la plus récente, la phrase secrète : la BCD revient telle qu'elle était, et les envois reprennent sur le nouveau PC.
- **Paramètres → Sauvegarde en ligne → Copies en ligne** : chaque copie peut être **vérifiée** (lisible, intacte, ce qu'elle
  contient) ou **restaurée**. « Restaurer depuis un fichier » accepte aussi les copies chiffrées (`.bcdx`).

## [1.8.0] — 2026-12-01 · Douchette, libre-service, diplôme du petit lecteur

### Douchette USB
- **Le comptoir de prêt reconnaît la douchette** : la carte de lecteur de l'élève le choisit comme emprunteur, puis
  le livre est prêté (code-barres de l'ISBN au dos du livre, ou étiquette du numéro d'exemplaire). Un livre que
  l'enfant a déjà est **rendu** : un seul geste pour rendre et emprunter. Sans emprunteur choisi, un livre lu est rendu.
- **Cartes de lecteur** : case « Avec code-barres » sur les cartes de connexion (Usagers → Cartes de connexion).
- **Ajout d'un livre** : le code-barres lu n'importe où sur la page lance la recherche de la notice.
- **Partout ailleurs** : un livre lu à la douchette ouvre sa fiche, ou son ajout s'il n'est pas encore au catalogue ;
  une carte ouvre la fiche de l'élève.
- Douchette réglée en clavier américain sur un PC français : « &é" » est bien lu « 123 ».

### Libre-service
- **Activé par chaque enseignant·e pour ses classes**, dans Mon compte (« 🙋 Libre-service : mes élèves empruntent
  et rendent seuls »). Le poste s'ouvre depuis Prêts → « 🙋 Libre-service ».
- **Emprunter** : l'élève passe sa carte (ou touche sa classe puis son avatar), montre son livre à la douchette :
  « ✅ C'est noté ! Tu le rapportes mardi 15 décembre », lu à voix haute.
- **Rendre** : le livre seul suffit. « Merci Léa ! Tu as aimé ? » 😍 🙂 😐, l'avis est enregistré d'un toucher.
- **Règles de prêt respectées** (nombre de livres, retard, livre réservé) avec des messages pour les enfants :
  « Tu as déjà tous tes livres. Rapporte d'abord un livre. », « Montre-le à la maîtresse. »
- **Écran verrouillé** sur ce mode, même après F5 ; il se ferme (🔒 en haut à droite) avec le mot de passe d'un
  adulte. Pas de question de sauvegarde sur clé USB pendant ce temps.

### Étiquettes des livres
- **Nouvelle page « 🏷️ Étiquettes des livres »** (bouton dans Catalogue et dans Ajouter) : les numéros d'exemplaire
  à coller sur les livres, sur planche d'étiquettes A4.
- **Quels livres** : ajoutés aujourd'hui (par défaut), depuis une date, du n° … au n° …, ou sélection du catalogue ;
  option « seulement ceux dont l'étiquette n'a jamais été imprimée ».
- **Format de la planche** : 3 × 8 = 24, 3 × 7 = 21, 2 × 7 = 14, 4 × 10 = 40, 5 × 13 = 65, ou **autre format**
  (colonnes, lignes, taille, marges, espaces en mm) ; option **« Sans marge »** (étiquettes jusqu'au bord de la feuille,
  70 × 37,1 mm en 3 × 8) ; **commencer à l'étiquette n° …** pour finir une planche entamée. Format retenu sur cet ordinateur.
- **Sur l'étiquette** (au choix) : numéro en grand, cote, code-barres pour la douchette, titre, nom de l'école.
- Aperçu de la planche en direct, et **impression au millimètre** (sans marge ajoutée par l'aperçu habituel).

### Diplôme du petit lecteur
- Diplôme de fin d'année à imprimer en **A4 paysage**, en couleur : avatar, prénom et nom, classe et enseignant·e,
  couvertures des livres empruntés dans l'année (les préférés d'abord, avec leur frimousse), nombre de livres lus,
  livre préféré, signature et date.
- **« La maîtresse » ou « Le maître »** selon l'enseignant·e (« Les maîtresses », « La maîtresse et le maître »…) :
  chaque adulte l'indique dans Mon compte (« Les élèves m'appellent : la maîtresse / le maître ») ; l'administrateur
  peut aussi le renseigner dans la fiche (champ « Sexe »). Les messages du libre-service s'adaptent de même.
- Depuis la fiche de l'élève (« 🏅 Diplôme du petit lecteur ») ou la fiche de la classe (« 🏅 Diplômes de fin d'année »,
  un diplôme par élève). Impression au millimètre, une feuille par diplôme.

### Ajout des livres
- **Liste intégrée d'auteurs, d'illustrateurs et d'éditeurs jeunesse** (maternelle et élémentaire) : environ 2 500 noms
  et 70 éditeurs, tirés de 90 000 notices de livres pour la jeunesse de la BnF (68 Ko) : proposée pendant la frappe sous les noms déjà saisis dans la BCD (« Dans ta BCD » puis « Liste
  intégrée »), sans Internet. Orthographe de la BnF (« Ponti, Claude », « Ramos, Mario »).
- **Éditeur deviné d'après le début de l'ISBN** (978-2-211 → L'École des loisirs ; 978-2-278 → Didier Jeunesse) quand
  la notice n'en donne pas : d'abord d'après les livres déjà dans la BCD, sinon d'après la liste intégrée. Mention
  « ✨ d'après l'ISBN », modifiable.

## [1.7.11] — 2026-11-30 · Rodage sur le PC de l'école (versions 1.7.6 à 1.7.11)

Corrections et petites améliorations, au fil de l'enregistrement des premiers vrais livres et élèves.

### Ajout des livres
- **Chercher un livre par son titre** : lien « 📖 Pas d'ISBN, ou livre introuvable ? Chercher par le titre » sous la
  case ISBN, et bouton direct quand un ISBN ne donne rien. La BnF (complétée par Open Library) propose les éditions
  correspondantes avec éditeur, année, pages, ISBN et couverture ; on choisit la bonne et le formulaire se remplit.
  Un livre déjà au catalogue est signalé ; un ISBN tapé ou scanné juste avant est gardé (celui du livre en main).
- **Livres anciens (ISBN à 10 chiffres)** : la notice est cherchée sous les deux formes, 10 et 13 chiffres. Avant,
  « Aucune notice trouvée » pour de nombreux livres d'avant 2007 (ex. 2211040713 → « Une étoile pour toi »).
- **Auteurs, éditeurs et collections déjà saisis proposés pendant la frappe**, les plus utilisés d'abord ; pour
  plusieurs auteurs, seul celui en cours est complété. Même orthographe d'un livre à l'autre.
- **« ; » espacé automatiquement** dans Auteur(s), Mots-clés et Sujets (« Dahl, Roald ; Blake, Quentin »).
- **Champs numériques** : lettres refusées (frappe et collage), et **chiffres sans verrouillage des majuscules** sur
  un clavier français (« é » → 2, « ç » → 9…) ; les douchettes réglées en QWERTY en profitent aussi.
- **Erreur 429 de Google Books** : après un refus, Google est laissé de côté 15 minutes, sans message d'erreur ;
  la BnF et Open Library prennent le relais.

### Catalogue
- **Vue en grille** (« ☰ Liste » / « ▦ Grille ») : couverture, titre, auteur, cote et disponibilité ; sélection
  conservée pour les actions groupées. Choix gardé sur cet ordinateur.

### Élèves et classes
- **Plusieurs enseignants par classe** (cases à cocher) ; l'enseignant déjà choisi est repris, y compris depuis une
  ancienne sauvegarde.
- **Usagers en grille** : avatar, prénom, nom, classe, livres empruntés ; sélection conservée.
- **Import ONDE** : classe reconnue dans une colonne « Libellé » ; et, sans colonne de classe, case
  **« Une classe par niveau »** (« MOYENNE SECTION » → MS…).

### Corrigé
- Icône « Cartes de connexion » affichée comme un petit rectangle sous Windows 10 (🪪 remplacé par 📇).
- Liste « Changer de classe… » illisible (blanc sur blanc) dans la barre de sélection des usagers.

## [1.7.5] — 2026-11-17

### Modifié — fiche d'un livre
- **Couverture plus grande** (260 px de large au lieu de 160).
- **Auteurs en « Prénom Nom »** (« Christine Beigel » plutôt que « Beigel, Christine »), **cliquables** : un clic montre
  les autres livres de l'auteur.
- **Mots-clés et sujets cliquables** (pastilles) : un clic montre les autres livres sur le même sujet.
- **ISBN avec tirets**, comme imprimé dans le livre (978-2-278-09154-6), suivi du code-barres EAN. Livres français
  (978-2 et 979-10), d'après les tranches officielles de l'agence internationale de l'ISBN ; les autres restent sans tirets.

### Ajouté
- **Navigation « ◀ 2/616 ▶ »** sur la fiche d'un livre, dans les résultats de la dernière recherche (Catalogue ou
  Tous les livres), aussi avec les flèches ← → du clavier. « ← Retour » ramène toujours à la liste.

## [1.7.4] — 2026-11-17

### Corrigé
- **Liste des sauvegardes** : boutons « 🔍 Vérifier » et « ↩️ Restaurer » côte à côte et alignés (ils se décalaient
  l'un au-dessus de l'autre), de même pour les clés mémorisées. Taille affichée à la française (« 2,0 Mo »).

### Modifié
- **Fiche d'un livre** : l'ISBN est toujours affiché, juste après le type ; s'il manque : « ISBN : Non renseigné »,
  avec un lien « + Ajouter » vers la modification de la fiche.

## [1.7.3] — 2026-11-17

### Ajouté
- **Clé USB repérée dès qu'elle est branchée** (application Windows) : l'administrateur se voit proposer d'y faire une
  sauvegarde — « Toujours sur cette clé », « Une seule fois », « Pas maintenant » ou « Ne jamais demander pour cette clé ».
- **Clés mémorisées** : la sauvegarde y est copiée automatiquement dès qu'on les branche et à chaque fermeture de BCD,
  dans le dossier `BCD-sauvegardes` de la clé (10 gardées). Une clé est reconnue par son numéro de série, quelle que soit
  sa lettre (E:, F:…). Liste des clés dans Paramètres (« Oublier », « Proposer à nouveau »). L'ancien réglage
  « dossier de sauvegarde » reste disponible (disque externe, dossier réseau…).
- **Vérifier une sauvegarde** (bouton « 🔍 Vérifier » sur les sauvegardes de l'ordinateur et sur les clés mémorisées
  branchées) : contrôle complet du fichier, sans rien restaurer, et ce qu'il contient (livres, exemplaires, élèves,
  classes, prêts, couvertures) comparé à aujourd'hui. Une clé défectueuse se repère avant d'en avoir besoin.
- **Lecture à voix haute dans l'espace élève** : bouton 🔊 sur chaque livre, chaque thème et chaque catégorie,
  gros bouton « 🔊 Écouter » sur la fiche d'un livre (titre, auteurs, disponibilité), et dans « Mes livres »
  (date de retour dite en toutes lettres). Les messages (« C'est noté ! », « Merci ! ») sont lus automatiquement.
  Voix française de Windows, sans Internet.

### Corrigé
- Mise à jour de la version zip : le script de remplacement se termine sans code d'erreur, pour que le Terminal Windows
  ferme sa fenêtre même dans le cas de secours.

## [1.7.2] — 2026-11-15

### Corrigé
- **Mise à jour de la version zip** : plus de fenêtre d'invite de commande qui reste ouverte. Le remplacement se fait
  désormais sans aucune fenêtre (avec un lancement classique en secours si Windows Script Host est désactivé).
  Le CI teste maintenant le vrai script de remplacement, de bout en bout.
- **Retour après modification d'une fiche** : « ← Retour » ramène à la liste des livres, et non plus au formulaire
  de modification. Même chose après l'ajout d'un livre et avec le bouton « Annuler ».

### Modifié
- **Fiche d'un livre** : la colonne de la couverture a son propre fond, distinct du reste de la fiche, et ses trois
  boutons sont réunis dans un seul bouton « 🖼️ Couverture ▾ » (menu : photo ou image du PC, recherche par titre
  et auteur, retrait de l'image). La fiche reste compacte même quand la notice est courte.

## [1.7.1] — 2026-11-15

### Ajouté
- **Recherche de la couverture par titre et auteur**, depuis la fiche du livre (bouton « 🔎 Chercher par titre et auteur ») :
  jusqu'à 12 couvertures proposées (BnF, Open Library, Google Books) avec titre, auteur, éditeur et année ;
  on clique sur celle qui correspond à l'édition du livre puis on valide. Rien n'est enregistré sans validation.
  Utile pour les livres sans ISBN, ou quand la recherche par ISBN n'a rien donné.

## [1.7.0] — 2026-11-12

### Ajouté
- **Bouton « 🌓 Contraste »** en bas à gauche de l'écran (connexion comprise) : couleurs nettement plus marquées et
  bordures épaisses, pour les écrans pâles ou vieillissants. Réglage gardé sur cet ordinateur.
- **Mise à jour avec barre de progression** : pourcentage et Mo téléchargés, puis annonce claire
  « l'application va se fermer puis se rouvrir toute seule ». Taille du téléchargement indiquée sur le bouton.
- **Mise à jour légère de la version zip** : seule la partie « application » est téléchargée (quelques Mo au lieu du zip
  complet), vérifiée, puis mise en place à la fermeture ; BCD se rouvre tout seul. L'ancienne version est gardée en secours.
  Si le moteur de l'application change, le lien vers le zip complet est proposé comme avant.
  *Disponible à partir de la mise à jour suivante (la 1.7.0 elle-même s'installe encore avec le zip complet).*

### Modifié
- **Espacement** entre les blocs qui se suivent (statistiques détaillées, grilles, cartes).

## [1.6.1] — 2026-11-12

### Corrigé
- **Couleurs plus contrastées** : fond, cartes, bordures et texte secondaire se distinguent mieux sur tous les écrans
  (certains écrans d'ordinateur effaçaient les teintes trop claires). Lignes des tableaux alternées.
- **Mode « contraste élevé » de Windows** : les cartes, boutons et tableaux gardent des bordures visibles.

## [1.6.0] — 2026-11-12

### Ajouté
- **Statistiques détaillées** sur l'accueil (menu « 📊 Statistiques détaillées », qui reste ouvert si on le souhaite) :
  prêts par mois (graphique et tableau), élèves lecteurs, prêts par élève, part du fonds empruntée, livres jamais empruntés,
  livres ajoutés, retours en retard et pertes, tableau par classe, 10 livres les plus empruntés, thèmes préférés,
  prêts par type ; choix de l'année scolaire et **bilan imprimable** (pour le conseil d'école). Aucun nom d'élève.
- **Compte « Ajout de livres »** pour un bénévole, un service civique ou un stagiaire : ajouter et modifier des livres,
  couvertures, thèmes, étiquettes, tous les livres. **Aucun accès aux élèves, aux prêts, aux listes ni aux réglages** ;
  la fiche d'un livre ne montre pas qui l'a emprunté. Ne peut pas emprunter ni supprimer. Créé par l'administrateur
  (*Usagers → Nouveau*, profil « Ajout de livres »), carte de connexion d'un clic, mot de passe facultatif.

### Modifié
- **Retour sur le modèle du prêt** : « 1. Qui rend ? » (nom, ou classe puis avatar ; les enfants sans livre sont grisés),
  puis « 2. Quel livre ? » avec les livres de l'enfant en grands boutons, « Tout rendre », et une fenêtre de confirmation
  (« Un autre livre de… » / « Élève suivant », fermeture toute seule après 5 secondes). Un livre réservé par quelqu'un
  d'autre garde la fenêtre ouverte pour penser à le mettre de côté. La saisie directe par numéro ou titre reste possible.
- **Licence** : BCD est désormais distribué sous la **Licence publique de l'Union européenne (EUPL) v1.2**
  (fichier `LICENSE`, version officielle française disponible sur EUR-Lex).

## [1.5.3] — 2026-11-11

### Corrigé
- **Déconnexion à la fermeture** : fermer l'application déconnecte tous les profils. À la prochaine ouverture,
  on repart de l'écran des cartes (y compris après une coupure de courant ou un arrêt brutal du PC).
- **Écran de connexion** : les cartes (classes, élèves, adultes) sont centrées.
- En haut de l'application, l'école 🏫 à côté de son nom (au lieu des livres 📚, déjà utilisés pour « Prêts »).

### Ajouté
- **« Tous les livres »** : champ de recherche (titre, auteur, numéro, mot-clé…), résultats au fil de la frappe,
  combinable avec les filtres et l'export.

## [1.5.2] — 2026-11-11

### Ajouté
- **Couvertures de la BnF par son service officiel** (gratuit, Licence ouverte), recherché par ISBN/EAN en premier :
  bien meilleur pour les livres français. La source et la date sont indiquées sous la couverture, comme le demande la licence.
- **Option Amazon** (*Paramètres → Couvertures des livres*, décochée par défaut) : en dernier recours, quand aucune autre
  source n'a l'image. Très complet pour les albums, mais ce n'est pas un service prévu pour les logiciels : la recherche
  ralentit pour éviter d'être bloquée. Les images vides d'Amazon sont écartées.
- Sous chaque couverture trouvée sur Internet : sa source (BnF, Open Library, Google Books, Amazon).

### Modifié
- À la mise à jour, les livres marqués « introuvables » sont remis à chercher, pour profiter des nouvelles sources.

## [1.5.1] — 2026-11-11

### Ajouté
- **Confirmation du prêt** : une fenêtre affiche la couverture, le titre, l'enfant et la date de retour.
  « 👍 Élève suivant » (bouton par défaut, ou fermeture toute seule après 5 secondes) remet le comptoir à zéro
  et réaffiche les avatars de la classe, avec les compteurs à jour ; « 📖 Un autre livre pour… » garde le même enfant.
- **Tri des tableaux** : un clic sur le titre d'une colonne trie (▲ croissant, ▼ décroissant, un nouveau clic inverse).
  Dates, numéros et noms sont triés correctement (sans tenir compte de l'avatar). Les élèves partis avec un livre restent en tête.
- **« Chercher dans ce tableau »** au-dessus des tableaux de plus de 5 lignes : ne garde que les lignes qui contiennent
  les mots tapés (sans se soucier des accents), avec le nombre de résultats. **Ctrl+F** place le curseur dans ce champ.

## [1.5.0] — 2026-11-11

### Ajouté
- **Couvertures récupérées automatiquement** : à l'enregistrement d'un livre, l'application cherche sa couverture
  (catalogue de la **BnF**, puis Open Library et Google Books) et **la garde sur l'ordinateur**.
  Elle s'affiche ensuite même sans Internet et part avec les sauvegardes. Seul l'ISBN est envoyé.
- **« Chercher les couvertures manquantes »** (*Paramètres → Couvertures des livres*) : pour les livres déjà
  enregistrés ou importés d'Hibouthèque. Un livre à la fois avec une pause, barre d'avancement, arrêt et reprise,
  bilan (« 412 trouvées, 88 introuvables »), option pour réessayer les introuvables. Aussi proposé à la fin d'un import.

### Modifié
- Les images « pas de couverture » de certains sites et les images vides sont reconnues et écartées
  (l'icône avec la première lettre reste affichée).
- Une couverture retirée à la main n'est pas remise automatiquement ; une photo ajoutée à la main n'est jamais remplacée.
- Sans Internet, rien n'est marqué « introuvable » : la recherche reprendra plus tard.

## [1.4.0] — 2026-11-11

### Ajouté
- **Connexion des adultes par cartes**, comme pour les élèves : une carte par enseignant·e (avatar, prénom),
  connexion d'un clic. La carte **Administrateur** demande toujours le mot de passe.
- **Mot de passe facultatif pour les enseignant·es** : à la première connexion, une fenêtre propose d'en définir un
  (« Non merci » possible). Réglable ensuite dans *Mon compte* (définir, changer, retirer) ou par l'administrateur.
  L'identifiant devient facultatif (créé automatiquement).
- **Périodiques** : une fiche par magazine (périodicité, fin d'abonnement) et ses **numéros** en dessous
  (« n° 412 — mars 2026 »), chacun prêtable avec son numéro BCD ; le numéro et le mois suivants sont proposés ;
  retrait des anciens numéros en une fois ; rappel sur l'accueil quand un abonnement se termine.
- **« Ma classe »** : alerte quand des élèves partis ont encore un livre, et ces élèves toujours **en tête du tableau**
  (⚠️, ligne rouge pâle, titre du livre), quel que soit le filtre.

### Modifié
- **Mots aux familles** : prénom de l'enfant seulement, **signés par la personne connectée**, présentés en bandes
  séparées par une **ligne de découpe** ✂.
- **Type « Multimédia »** (cote `MM`) qui regroupe CD et DVD ; les documents existants sont convertis automatiquement.

## [1.3.2] — 2026-11-11

### Ajouté
- **Vignette des livres sans image** : l'icône de l'application (livre ouvert) avec la première lettre du titre
  sur la page de gauche (« Le loup… » → « L » de loup).
- Cote des documentaires : les saisons et la nature sont reconnues (indice Dewey 508).
- **Aperçu avant impression** : chaque bouton « Imprimer » (et Ctrl+P) ouvre d'abord une fenêtre montrant la feuille
  telle qu'elle sortira (A4, portrait ou paysage), avec le bouton « Imprimer » en bas.
- **Import ONDE : élèves qui partent avec un livre** signalés dans l'aperçu, avec des boutons « Rendu » / « Perdu »
  pour régler le prêt tout de suite (sinon le prêt est conservé).
- Onglet **Prêts → Élèves partis** : les livres encore chez des élèves archivés, avec les mots pour les familles
  à imprimer. Rappel sur l'accueil et dans l'assistant de rentrée.

### Corrigé
- **Réservations d'un élève parti** : quand un élève est archivé ou supprimé, ses réservations sont annulées
  et un livre qui lui était mis de côté passe à l'enfant suivant (avant, le livre restait bloqué).
- **Assistant de rentrée** : une classe n'est plus proposée à la suppression tant que des élèves partis
  de cette classe ont encore un livre.
- **Fiche classe** : un élève parti (archivé, par exemple après l'import ONDE de la rentrée) qui a encore
  un livre n'était pas affiché, alors que son livre était compté dans le total. Il apparaît maintenant
  avec la mention « parti — livre à récupérer ». Même mention dans les listes de prêts, retards et fin d'année.

## [1.3.1] — 2026-11-11

### Ajouté
- **Sauvegardes pendant l'utilisation** : toutes les 30 minutes, s'il y a eu des changements (les 12 dernières
  sont gardées, soit une journée de travail), en plus de celles faites à la fermeture.
- **Page Releases** sur GitHub : chaque version publiée y apparaît avec l'installateur, le zip et ses notes.

### Modifié
- Chaque modification est écrite sur le disque dès qu'elle est validée : une coupure de courant
  ne fait perdre, au plus, que l'opération en cours.

## [1.3.0] — 2026-11-10

### Ajouté
- **Copie sur clé USB** : dans *Paramètres*, choix d'un dossier de sauvegarde supplémentaire (clé USB…).
  À chaque fermeture, si la clé est branchée, une sauvegarde y est copiée (10 gardées).
  La clé est retrouvée même si Windows lui donne une autre lettre (E:, F:…).
  Rappel sur l'accueil si aucune copie n'a été faite depuis 7 jours.
- **Assistant « Nouvelle année scolaire »** : proposé à la première ouverture après le 1er septembre.
  Sauvegarde, livres pas rendus, import ONDE de la nouvelle année, suppression des élèves partis (RGPD),
  suppression des classes vides.
- **Fiche classe** imprimable : chaque élève avec ses livres en cours, dates de retour, retards,
  livres prêtés à toute la classe, colonne « Rendu ✓ » à cocher sur papier.
- **Fiche élève** imprimable avec le **carnet de lecteur** de l'année scolaire.
- Après l'enregistrement d'un livre, le **numéro à écrire sur le livre** s'affiche en grand.

### Corrigé
- Changer de page pendant un chargement ne peut plus afficher l'ancienne page par-dessus la nouvelle.
- L'application de bureau réessaie le chargement de sa page si l'ordinateur est encore occupé au démarrage.

## [1.2.0] — 2026-11-10

### Ajouté
- **Ajouter une couverture** sur la fiche ou dans le formulaire : photo, image du PC ou image collée (Ctrl+V).
  L'image est réduite et rangée dans la base (fonctionne sans Internet, incluse dans les sauvegardes).
- **Import d'un catalogue existant** (Hibouthèque, BCDI, PMB, tableur ; CSV ou XML) : colonnes reconnues
  automatiquement et modifiables, aperçu, exemplaires regroupés par livre, numéros d'origine conservés,
  livres déjà présents ignorés.

### Modifié
- Au comptoir, « 0012 » et « 12 » désignent le même livre.

## [1.1.0] — 2026-11-10

### Ajouté
- **Thèmes** créés par l'administrateur (image, couleur, visibles ou non par les élèves) et **mots-clés**.
- Onglet **Tous les livres** : inventaire complet, filtrable, imprimable, exportable.
- **Comptoir sans douchette** : recherche du livre par numéro ou par titre.
- **Prêt à une classe entière**, **réservations**, onglet **Fin d'année**.
- **Avis des élèves** en frimousses et rayon « Coups de cœur ». Espace élève adapté à la maternelle.
- Application Windows : **version zip sans installation**, vérification des **mises à jour**.

### Modifié
- **Numéros d'exemplaire simples** (1, 2, 3…) ; les anciens « BCD000001 » sont convertis automatiquement.
- Copie de sécurité de la base avant le premier lancement d'une nouvelle version.

### Corrigé
- **Accents abîmés** dans certaines notices (« kilomÃ¨tre » → « kilomètre »), avec un outil de réparation.

## [1.0.0] — 2026-11-09

### Ajouté
- **Application Windows** autonome (installateur sans droits administrateur), données dans `Documents\BCD`.
- **Sauvegardes** automatiques à chaque fermeture, sauvegarde et restauration depuis les paramètres.
- Catalogue : recherche simple et avancée, **notices BnF par ISBN** (complétées par Open Library et Google Books),
  ajout, modification, suppression, **désherbage** par lots, **listes thématiques**, **calcul automatique des cotes**.
- Prêts : prêts, retours, prolongations, **retards** et mots aux familles.
- Usagers : **import des élèves depuis ONDE** ou CSV, profils administrateur / enseignant / élève,
  connexion des élèves par **avatar** et code en pictogrammes, cartes de connexion imprimables.
