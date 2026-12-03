# Formats des fichiers de sauvegarde BCD

BCD enregistre ses sauvegardes dans deux formats, plus une réserve pour les images des couvertures :

| Extension | Quoi | Où | Chiffré |
|---|---|---|---|
| `.bcdl` | Sauvegarde **locale** (l pour local) | `Documents\BCD\Sauvegardes`, clés USB, fichier enregistré à la main | Non |
| `.bcdx` | Copie **en ligne** (x pour chiffrée) | Nuage d'apps.education.fr | Oui, AES-256-GCM |
| `.bcdc` | **Lot de couvertures** de la réserve (depuis 1.10) | dossier `Couvertures` à côté des sauvegardes, sur la clé USB et dans le Nuage | Oui, AES-256-GCM |

Les deux premiers contiennent la base SQLite complète de BCD, compressée en gzip. Depuis la version 1.10, les images des
couvertures n'y sont plus (sauf exceptions, voir [Réserve de couvertures](#réserve-de-couvertures-bcdc)) : elles sont
rangées une seule fois dans la réserve. Ce document permet de vérifier comment les données
sont protégées et de relire une sauvegarde **sans BCD**, par exemple dans vingt ans, avec n'importe quel langage disposant de
gzip (et, pour `.bcdx`, de scrypt et d'AES-GCM).

Implémentations de référence : [`server/backup.js`](server/backup.js) pour `.bcdl` (fonctions `packFile`, `withSqlite`) et
[`server/cloud-backup.js`](server/cloud-backup.js) pour `.bcdx` (fonctions `encryptFile`, `decryptFile`, `deriveKey`,
`normalizePassphrase`).

## Sauvegardes locales (`.bcdl`)

Depuis BCD 1.9.3. Les sauvegardes plus anciennes sont des fichiers `.sqlite` (la base telle quelle) : BCD les liste, les
vérifie et les restaure toujours.

| Position | Taille | Contenu |
|---|---|---|
| 0 | 4 | Signature ASCII `BCDL` (`42 43 44 4C`) |
| 4 | 1 | Version du format : `0x01` |
| 5 | reste | Base SQLite 3 compressée en **gzip** (RFC 1952, niveau 4), voir ci-dessous |

Depuis la version 1.9.6, la base est compressée **par morceaux de 4 Mo** : la partie gzip est une suite de « membres » gzip
mis bout à bout, ce que prévoit la norme (RFC 1952, § 2.2). Tous les décompresseurs gzip standard (`gunzip`, le module
`gzip` de Python, `zlib.gunzipSync` de Node.js…) les relisent d'un seul coup, comme un gzip ordinaire : rien ne change pour
relire une sauvegarde. Les fichiers des versions précédentes (un seul membre) restent valides. L'intérêt : une sauvegarde
utilise quelques dizaines de Mo de mémoire au plus, quelle que soit la taille de la base.

- Pas de chiffrement : une sauvegarde locale doit rester lisible même si la phrase secrète de la sauvegarde en ligne est
  perdue. Protégez les clés USB comme les dossiers papier des élèves.
- La compression divise la taille par trois environ hors couvertures. Les couvertures, déjà compressées (JPEG, PNG), gagnent peu.
- Le fichier est écrit sous un nom temporaire (`.part`) puis renommé : une coupure de courant ne laisse pas de sauvegarde à
  moitié écrite sous le vrai nom.
- Nom : `<type>_AAAA-MM-JJ_HHhMM.bcdl`, où le type est `bcd-periodique` (toutes les 30 minutes), `bcd-auto` (à la fermeture et
  sur clé USB), `bcd-manuelle`, `bcd-avant-restauration`, `bcd-avant-version-x.y.z`, ou `bcd-sauvegarde` (enregistrée à la main).

Relire une sauvegarde sans BCD :

```python
import gzip
donnees = open('bcd-auto_2026-12-02_16h30.bcdl', 'rb').read()
assert donnees[:4] == b'BCDL' and donnees[4] == 1
open('bcd.sqlite', 'wb').write(gzip.decompress(donnees[5:]))
```

En ligne de commande : `tail -c +6 sauvegarde.bcdl | gunzip > bcd.sqlite`.

## Copies en ligne chiffrées (`.bcdx`)

### En bref

Un fichier `.bcdx` est la base SQLite complète de BCD, **compressée en gzip puis chiffrée en AES-256-GCM**. La clé est tirée
par **scrypt** de la phrase secrète choisie par l'école. Ni l'hébergeur ni l'auteur du logiciel ne connaissent cette phrase.

```
┌───────────────────────── en-tête : 33 octets (authentifié) ─────────────────────────┐
│ « BCDX » (4) │ version = 0x01 (1) │ sel scrypt (16) │ nonce AES-GCM (12)             │
├──────────────────────────────────────────────────────────────────────────────────────┤
│ données chiffrées : AES-256-GCM( gzip( base SQLite ) )            (longueur variable) │
├──────────────────────────────────────────────────────────────────────────────────────┤
│ étiquette d'authentification GCM (16)                                                │
└──────────────────────────────────────────────────────────────────────────────────────┘
```

### Structure octet par octet

| Position | Taille | Contenu |
|---|---|---|
| 0 | 4 | Signature ASCII `BCDX` (`42 43 44 58`) |
| 4 | 1 | Version du format : `0x01` |
| 5 | 16 | Sel de scrypt |
| 21 | 12 | Nonce (vecteur d'initialisation) AES-GCM, tiré au hasard pour chaque fichier |
| 33 | *n* | Données chiffrées |
| 33 + *n* | 16 | Étiquette d'authentification GCM |

La taille *n* des données chiffrées vaut la taille du fichier moins 49 octets. Elle est égale à celle des données gzip,
puisque GCM est un mode de chiffrement par flot.

### Dérivation de la clé

1. **Normalisation de la phrase secrète.** La phrase est recopiée à la main depuis la fiche de secours : les différences sans
   importance sont effacées avant tout calcul.
   - normalisation Unicode **NFC** ;
   - passage en **minuscules** ;
   - suppression de tous les **espaces** (`\s`) et **tirets** : U+002D et U+2010 à U+2015.

   Exemple : `ABCD-EFGH-JKMN-PQRS-TUVW` et `abcd efgh jkmn pqrs tuvw` deviennent tous deux `abcdefghjkmnpqrstuvw`.
2. **scrypt** sur la phrase normalisée, encodée en UTF-8 :

   | Paramètre | Valeur |
   |---|---|
   | N | 32 768 (2¹⁵) |
   | r | 8 |
   | p | 1 |
   | longueur de la clé | 32 octets (AES-256) |
   | sel | les 16 octets de l'en-tête |

   scrypt demande environ 32 Mo de mémoire avec ces paramètres. Certaines bibliothèques exigent de relever leur limite
   (par exemple `maxmem = 64 Mio`).

Le sel est tiré au hasard quand l'école choisit sa phrase. Il est ensuite le même pour toutes les copies faites avec cette
phrase, alors que le nonce change à chaque fichier. Changer de phrase change aussi le sel. Chaque copie porte donc dans son
en-tête le sel dont elle a besoin.

#### Vecteur de test

| | |
|---|---|
| Phrase | `ABCD-EFGH-JKMN-PQRS-TUVW` |
| Phrase normalisée | `abcdefghjkmnpqrstuvw` |
| Sel (hex) | `000102030405060708090a0b0c0d0e0f` |
| Clé obtenue (hex) | `06796ace23173039157a473d40ebd4af08ca4ff7a71b36256f60f07257d09384` |

Ce vecteur est vérifié par les tests automatiques (`test/v191.test.js`).

### Chiffrement

- Algorithme : **AES-256-GCM**, nonce de 12 octets, étiquette de 16 octets.
- **Données authentifiées associées (AAD)** : les 33 octets de l'en-tête. Modifier la signature, la version, le sel ou le nonce
  fait échouer le déchiffrement, au même titre qu'une modification des données.
- Texte clair : la base SQLite compressée en **gzip** (RFC 1952, niveau 6).

Une mauvaise phrase et un fichier modifié produisent la même erreur : l'étiquette GCM ne correspond pas. BCD affiche alors
« Phrase secrète incorrecte (ou fichier abîmé) » et n'écrit rien.

### Contenu déchiffré

Une base **SQLite 3** complète : son en-tête commence par `SQLite format 3\0`. C'est la même base que dans une sauvegarde
locale `.bcdl`, obtenue par `VACUUM INTO` : catalogue, exemplaires, usagers, prêts, listes, thèmes, avis,
réservations, couvertures et réglages. Le schéma est décrit dans [`server/db.js`](server/db.js).

On peut l'ouvrir avec n'importe quel outil SQLite (DB Browser for SQLite, `sqlite3`…), ou la restaurer dans BCD (Paramètres →
Sauvegardes → Restaurer depuis un fichier, qui accepte directement les `.bcdx`).

Ce qui n'est **jamais** dans le fichier :
- la phrase secrète, la clé, ou le mot de passe du Nuage. Ils sont gardés sur l'ordinateur, dans un coffre protégé par Windows
  (`Documents\BCD\coffre.bin`, chiffré par DPAPI via `safeStorage` d'Electron) ;
- les sessions de connexion, qui sont vidées à la restauration.

La base contient seulement, dans la table `settings`, le sel (`cloud_salt`) et une **empreinte de la clé** (`cloud_key_check`,
HMAC-SHA256 de la clé sur le texte `bcd-cle-de-sauvegarde`). Cette empreinte permet de reconnaître la bonne phrase sur un
nouvel ordinateur, mais pas de retrouver la phrase ni la clé.

### Nom et emplacement des fichiers

- Nom : `bcd-enligne_AAAA-MM-JJ_HHhMMSS.bcdx`, en heure locale de l'ordinateur, par exemple
  `bcd-enligne_2026-12-02_11h4045.bcdx`. L'ordre alphabétique est donc l'ordre chronologique.
- Nuage d'apps.education.fr (WebDAV) : dossier `BCD-sauvegardes/` à la racine des fichiers de l'utilisateur.
  Avant la version 1.9.5, BCD pouvait aussi copier ces fichiers dans un dossier synchronisé ; le format est le même.
- BCD garde une copie par jour pour les 10 derniers jours d'utilisation (réglable de 5 à 30), plus une copie toutes les deux
  semaines sur 6 mois. Il demande avant de supprimer les plus anciennes, sauf si l'école a choisi la suppression automatique.

### Déchiffrer sans BCD

#### Python

Avec la bibliothèque [`cryptography`](https://pypi.org/project/cryptography/) (`pip install cryptography`) :

```python
import gzip, hashlib, re, unicodedata
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

def dechiffrer(donnees: bytes, phrase: str) -> bytes:
    entete, corps = donnees[:33], donnees[33:]
    assert entete[:4] == b'BCDX' and entete[4] == 1
    sel, nonce = entete[5:21], entete[21:33]
    p = re.sub(r'[\s\-‐-―]+', '', unicodedata.normalize('NFC', phrase).lower()).encode('utf-8')
    cle = hashlib.scrypt(p, salt=sel, n=2**15, r=8, p=1, maxmem=64 * 1024 * 1024, dklen=32)
    return gzip.decompress(AESGCM(cle).decrypt(nonce, corps, entete))  # corps = chiffré + étiquette
```

#### Node.js

```js
const crypto = require('node:crypto');
const zlib = require('node:zlib');

function dechiffrer(donnees, phrase) {
  const entete = donnees.subarray(0, 33);
  if (entete.subarray(0, 4).toString() !== 'BCDX' || entete[4] !== 1) throw new Error('pas un .bcdx v1');
  const p = phrase.normalize('NFC').toLowerCase().replace(/[\s\-‐-―]+/g, '');
  const cle = crypto.scryptSync(p, entete.subarray(5, 21), 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  const d = crypto.createDecipheriv('aes-256-gcm', cle, entete.subarray(21, 33));
  d.setAAD(entete);
  d.setAuthTag(donnees.subarray(donnees.length - 16));
  return zlib.gunzipSync(Buffer.concat([d.update(donnees.subarray(33, donnees.length - 16)), d.final()]));
}
```

### Versions du format

| Version | Depuis | Changements |
|---|---|---|
| 1 | BCD 1.9.0 | Format décrit ici |

Une version future changera l'octet de version. BCD refuse un fichier d'une version qu'il ne connaît pas, avec le message
« Sauvegarde faite par une version plus récente de BCD : mettez BCD à jour », plutôt que de mal le lire.

### Choix et limites

- **scrypt** ralentit les essais de phrases au hasard. Les phrases proposées par BCD font 20 caractères tirés parmi 31
  (environ 99 bits), ce qui les met hors de portée d'une recherche exhaustive. Une phrase choisie par l'école doit faire au moins
  12 caractères après normalisation ; sa solidité dépend alors d'elle.
- **Nonce aléatoire de 96 bits** à chaque fichier. Pour une même clé, le risque de répétition est négligeable au rythme d'une
  copie par jour.
- Le fichier est chiffré **en continu** (flux), sans tout charger en mémoire, mais la vérification de l'étiquette GCM n'a lieu
  qu'à la fin. BCD écrit donc dans un fichier temporaire, qu'il ne garde que si l'étiquette est valide.
- **Si la phrase est perdue, la copie est perdue.** Il n'existe ni porte dérobée ni clé de secours : c'est ce qui garantit que
  l'hébergeur ne peut pas lire les données des élèves.

## Réserve de couvertures (`.bcdc`)

Depuis BCD 1.10. Implémentation de référence : [`server/cover-store.js`](server/cover-store.js).

### Principe

Les images des couvertures faisaient l'essentiel du poids de chaque sauvegarde alors qu'elles ne changent presque jamais.
Elles sont maintenant rangées **une seule fois** dans un dossier `Couvertures`, à côté des sauvegardes :

- `Documents\BCD\Sauvegardes\Couvertures` sur l'ordinateur ;
- `BCD-sauvegardes\Couvertures` sur une clé USB (copie de celle de l'ordinateur) ;
- `BCD-sauvegardes/Couvertures/` dans le Nuage (copie aussi).

Dans les sauvegardes `.bcdl` et `.bcdx`, la table `covers` garde chaque ligne (livre, type d'image, source, empreinte
`hash` = SHA-1 de l'image en hexadécimal), mais la colonne `data` est vide (`X''`). À la restauration, BCD reprend chaque
image dans la réserve d'après son empreinte.

Restent **complètes** (images comprises) : les sauvegardes faites avant la 1.10, la sauvegarde faite avant une mise à jour,
le fichier « Enregistrer une sauvegarde » et la version sans dossier de sauvegardes (navigateur).

### Clé

La clé de la réserve (32 octets, AES-256) est tirée au hasard par BCD et gardée dans la base, table
`cover_key (id = 1, key BLOB)`. Elle part donc avec chaque sauvegarde : pour relire la réserve, il faut une sauvegarde de
cette BCD (et, pour une copie `.bcdx`, sa phrase secrète). Les fichiers de la réserve seuls ne révèlent rien : ni les
images, ni leurs empreintes, ni quels livres ont une couverture.

L'**identifiant de clé** (8 octets) sert à reconnaître les lots d'une même BCD sans révéler la clé :
`HMAC-SHA256(clé, "bcd-reserve-couvertures")`, 8 premiers octets.

Une restauration reprend la clé de la sauvegarde : un ordinateur neuf continue donc à utiliser la même réserve.

### Lot (`lot-<identifiant de clé en hexadécimal>-<date>-<aléa>.bcdc`)

Un lot n'est jamais modifié après son écriture (nom temporaire `.part`, puis renommé). Chaque sauvegarde ajoute au besoin
un lot avec les seules images nouvelles ; un lot fait au plus 16 Mo environ.

| Position | Taille | Contenu |
|---|---|---|
| 0 | 4 | Signature ASCII `BCDC` |
| 4 | 1 | Version du format : `0x01` |
| 5 | 8 | Identifiant de la clé |
| 13 | 16 | Identifiant du lot, tiré au hasard |
| 29 | … | Images : pour chacune, longueur *L* (4 octets, gros-boutiste) puis *L* octets chiffrés |
| *x* | … | Index chiffré |
| fin − 8 | 4 | Position *x* de l'index (gros-boutiste) |
| fin − 4 | 4 | ASCII `FIN!` |

Chaque partie chiffrée (image ou index) est : nonce (12 octets, aléatoire) + données chiffrées en AES-256-GCM + étiquette (16).
Les **données authentifiées associées** sont l'identifiant du lot suivi du numéro de l'image (4 octets, gros-boutiste,
à partir de 0), ou de `FF FF FF FF` pour l'index : une image ne peut être ni modifiée, ni déplacée, ni recopiée dans un autre lot
sans que BCD s'en aperçoive.

- **Image déchiffrée** : empreinte SHA-1 (20 octets) + longueur du type (1 octet) + type MIME en ASCII (`image/jpeg`…) +
  l'image. BCD vérifie en plus que le SHA-1 de l'image est bien l'empreinte annoncée.
- **Index déchiffré** : nombre d'images (4 octets), puis pour chacune : empreinte (20), position de l'image dans le lot (4),
  taille de l'image (4).

### Ménage

- Une image qui n'est plus utilisée (livre supprimé, couverture changée) est notée dans la table
  `cover_history (hash, gone_at)` et reste dans la réserve **6 mois**, pour les anciennes sauvegardes.
- Un lot dont plus de 30 % du contenu ne sert plus, ou de petits lots trop nombreux (plus de 12), sont réécrits en un lot
  neuf avec les seules images utiles, puis supprimés. Le Nuage et la clé USB suivent : le nouveau lot y est envoyé, l'ancien
  supprimé.
- Les lots d'une autre clé (BCD remplacée par une restauration) sont supprimés après 6 mois.

### Image introuvable

Si une sauvegarde est restaurée sans sa réserve (dossier supprimé, clé USB absente), tout le reste est restauré. Les
couvertures venues d'Internet sont retirées puis cherchées à nouveau ; les photos prises à la main sont perdues. BCD
cherche dans l'ordre : la réserve de l'ordinateur, celle du dossier supplémentaire ou des clés USB mémorisées branchées,
puis celle du Nuage. Le bouton « 🔍 Vérifier » indique avant la restauration combien d'images manquent.

### Relire la réserve sans BCD (Python)

```python
import hashlib, hmac, sqlite3, struct
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

cle = sqlite3.connect('bcd.sqlite').execute('SELECT key FROM cover_key').fetchone()[0]  # base restaurée ou décompressée
def images(chemin):
    d = open(chemin, 'rb').read()
    assert d[:4] == b'BCDC' and d[4] == 1 and d[-4:] == b'FIN!'
    lot, aes = d[13:29], AESGCM(cle)
    ouvrir = lambda boite, n: aes.decrypt(boite[:12], boite[12:], lot + struct.pack('>I', n))
    index = ouvrir(d[struct.unpack('>I', d[-8:-4])[0]:-8], 0xFFFFFFFF)
    for i in range(struct.unpack('>I', index[:4])[0]):
        pos = struct.unpack('>I', index[24 + i * 28:28 + i * 28])[0]
        n = struct.unpack('>I', d[pos:pos + 4])[0]
        clair = ouvrir(d[pos + 4:pos + 4 + n], i)
        empreinte, t = clair[:20].hex(), clair[20]
        yield empreinte, clair[21:21 + t].decode(), clair[21 + t:]
```
