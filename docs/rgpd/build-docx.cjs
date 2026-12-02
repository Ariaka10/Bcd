/**
 * Version Word (modifiable) du dossier RGPD : docs/BCD-RGPD.docx.
 * Même contenu que rgpd.html ; les passages à compléter sont surlignés en jaune.
 *   NODE_PATH=$(npm root -g) node docs/rgpd/build-docx.cjs      (paquet npm « docx » nécessaire)
 * Écriture des textes : **gras**, [[à compléter]].
 */
const fs = require('node:fs');
const path = require('node:path');
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, ShadingType, BorderStyle,
  HeadingLevel, AlignmentType, LevelFormat, Footer, PageNumber, PageBreak,
} = require('docx');

const FONT = 'Arial';
const VERT = '2F6F5E';
const SABLE = 'F6F2EA';
const GRIS = '5D665F';
const PAGE_W = 11906 - 2 * 1134; // A4, marges 2 cm

/* ---------- Petites aides ---------- */

/** « Texte **gras** et [[à compléter]] » → TextRun[] */
function runs(text, base = {}) {
  const out = [];
  const re = /\*\*(.+?)\*\*|\[\[(.+?)\]\]/g;
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(new TextRun({ text: text.slice(last, m.index), ...base }));
    if (m[1]) out.push(new TextRun({ text: m[1], bold: true, ...base }));
    else out.push(new TextRun({ text: m[2], highlight: 'yellow', ...base }));
    last = re.lastIndex;
  }
  if (last < text.length) out.push(new TextRun({ text: text.slice(last), ...base }));
  return out;
}
const p = (text, opts = {}) => new Paragraph({ children: runs(text, opts.run), spacing: { after: 100 }, ...opts.para });
const lead = (text) => p(text, { run: { color: GRIS, size: 21 } });
const h1 = (text, first = false) => new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: !first, children: [new TextRun(text)] });
const h2 = (text) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(text)] });
const bullet = (text, ref = 'puces') => new Paragraph({ numbering: { reference: ref, level: 0 }, children: runs(text), spacing: { after: 60 } });
const box = (text, fill) => new Table({
  width: { size: PAGE_W, type: WidthType.DXA },
  columnWidths: [PAGE_W],
  rows: [new TableRow({ children: [new TableCell({
    width: { size: PAGE_W, type: WidthType.DXA },
    shading: { type: ShadingType.CLEAR, fill, color: 'auto' },
    margins: { top: 120, bottom: 120, left: 160, right: 160 },
    borders: noBorders(),
    children: [p(text, { para: { spacing: { after: 0 } } })],
  })] })],
});
const spacer = () => new Paragraph({ children: [], spacing: { after: 120 } });
function noBorders() {
  const n = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  return { top: n, bottom: n, left: n, right: n };
}
const border = { style: BorderStyle.SINGLE, size: 4, color: 'D6D0C2' };
const borders = { top: border, bottom: border, left: border, right: border };

/** Cellule : texte simple, ou tableau de lignes (puces si `list`). */
function cell(content, width, { head = false, shade = false, list = false } = {}) {
  const items = Array.isArray(content) ? content : [content];
  return new TableCell({
    width: { size: width, type: WidthType.DXA },
    borders,
    shading: head || shade ? { type: ShadingType.CLEAR, fill: SABLE, color: 'auto' } : undefined,
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    children: items.map((t) => (list
      ? new Paragraph({ numbering: { reference: 'puces', level: 0 }, children: runs(t, { size: 18 }), spacing: { after: 30 } })
      : new Paragraph({ children: runs(t, head ? { bold: true, size: 16, color: GRIS } : { size: 18, bold: shade || undefined }), spacing: { after: 30 } }))),
  });
}
/** Tableau à en-tête : rows = [[cellule, …], …] ; une cellule peut être { list: [...] }. */
function table(widths, header, rows) {
  const total = widths.reduce((a, b) => a + b, 0);
  return new Table({
    width: { size: total, type: WidthType.DXA },
    columnWidths: widths,
    rows: [
      ...(header ? [new TableRow({ tableHeader: true, children: header.map((h, i) => cell(h.toUpperCase(), widths[i], { head: true })) })] : []),
      ...rows.map((r) => new TableRow({ cantSplit: true, children: r.map((c, i) => (c && c.list
        ? cell(c.list, widths[i], { list: true })
        : cell(c, widths[i], { shade: !header && i === 0 }))) })),
    ],
  });
}

/* ---------- Contenu (identique à rgpd.html) ---------- */

const W2 = [Math.round(PAGE_W * 0.31), PAGE_W - Math.round(PAGE_W * 0.31)];
const W4 = [1900, 1550, 3250, PAGE_W - 6700];

const children = [
  p('Logiciel BCD (gestion de la bibliothèque de l\'école) · version 1.9 · décembre 2026', { run: { size: 17, color: GRIS } }),
  new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun('Protection des données personnelles')] }),
  lead('Documents prêts à l\'emploi pour la direction de l\'école et le délégué à la protection des données (DPD) académique.'),
  bullet('**1. Fiche de registre** : la fiche du traitement « Bibliothèque de l\'école », à joindre au registre des activités de traitement.'),
  bullet('**2. Inventaire des données** : chaque donnée enregistrée, qui elle concerne, à quoi elle sert, si elle est obligatoire.'),
  bullet('**3. Durées de conservation** : combien de temps chaque donnée est gardée, sauvegardes comprises.'),
  bullet('**4. Ce qui sort de l\'ordinateur** : les seules connexions Internet du logiciel, et ce qu\'elles transmettent.'),
  bullet('**5. Sécurité** : les protections du logiciel, et ce que l\'école doit faire de son côté.'),
  bullet('**6. Information des familles** : un modèle de mention à diffuser (cahier de liaison, site de l\'école).'),
  spacer(),
  box('**Comment s\'en servir.** Les passages [[surlignés en jaune]] sont à compléter par l\'école : il suffit de taper par-dessus. Faites valider la fiche de registre par le DPD de l\'académie, qui peut demander à l\'adapter à son propre modèle.', 'E3EFE9'),
  h2('BCD en quelques mots'),
  bullet('**Logiciel installé sur un ordinateur de l\'école** (Windows). Il ne s\'agit pas d\'un service en ligne : il n\'y a ni compte chez un éditeur, ni hébergement, ni sous-traitant.'),
  bullet('**Les données sont enregistrées sur cet ordinateur**, dans le dossier Documents\\BCD. Le logiciel n\'est pas accessible depuis le réseau : seul l\'ordinateur lui-même peut l\'ouvrir.'),
  bullet('**Logiciel libre** (licence EUPL 1.2) : son code est public et peut être vérifié (github.com/Ariaka10/Bcd).'),
  bullet('**Aucune donnée d\'élève n\'est envoyée sur Internet**, sauf si l\'école active la sauvegarde en ligne : la copie est alors chiffrée sur l\'ordinateur avant l\'envoi et illisible pour l\'hébergeur (partie 4).'),

  h1('1. Fiche de registre des activités de traitement'),
  table(W2, null, [
    ['Nom du traitement', 'Gestion de la bibliothèque centre documentaire (BCD) de l\'école, avec le logiciel BCD'],
    ['Établissement', '[[Nom et adresse de l\'école, numéro UAI]]'],
    ['Responsable de traitement', '[[Dans une école publique, en général l\'IA-DASEN du département ; dans une école privée, le chef d\'établissement ou l\'organisme de gestion]] — à confirmer avec le DPD.'],
    ['Mise en œuvre à l\'école', '[[Nom et fonction (directeur·rice d\'école, référent·e BCD)]]'],
    ['Délégué à la protection des données', '[[DPD de l\'académie de … — adresse de contact]]'],
    ['Date de création de la fiche / mise à jour', '[[…/…/…]]'],
    ['Finalités', { list: [
      'Gérer le fonds documentaire de l\'école (inventaire, rangement, étiquettes).',
      'Gérer les prêts, retours, réservations et retards de livres aux élèves, aux classes et aux adultes de l\'école.',
      'Permettre aux élèves de consulter le catalogue et de retrouver leurs livres.',
      'Activités pédagogiques autour de la lecture : avis des élèves sur les livres (frimousses), carnet de lecteur, diplôme du petit lecteur de fin d\'année.',
      'Statistiques d\'usage de la bibliothèque, sans nom d\'élève.',
    ] }],
    ['Base légale', 'Mission d\'intérêt public (article 6.1.e du RGPD) : missions éducatives de l\'école, dont l\'accès au livre et à la lecture.'],
    ['Personnes concernées', 'Élèves de l\'école ; enseignant·es ; autres adultes ayant un compte (direction, personnes aidant à cataloguer : bénévoles, services civiques, stagiaires).'],
    ['Catégories de données', { list: [
      '**Identification** : nom, prénom, classe, niveau, avatar (pictogramme animal choisi dans une liste).',
      '**Facultatives, si présentes dans le fichier ONDE importé** : date de naissance, sexe, INE (servent uniquement à reconnaître un élève d\'un import à l\'autre).',
      '**Connexion** : identifiant et mot de passe des adultes (enregistré sous forme chiffrée irréversible) ; code secret en pictogrammes de l\'élève (facultatif).',
      '**Vie de la bibliothèque** : prêts (livre, dates), réservations, avis des élèves sur les livres.',
      'Aucune donnée sensible (santé, religion, etc.), aucune photo d\'élève, aucune coordonnée des familles.',
    ] }],
    ['Source des données', 'Saisie par l\'école, ou import du fichier d\'extraction ONDE de l\'école.'],
    ['Destinataires', { list: [
      'Personnels de l\'école habilités : administrateur·rice(s) de la BCD, enseignant·es.',
      'Les comptes « Ajout de livres » (bénévoles…) n\'ont **aucun accès** aux élèves ni aux prêts.',
      'Chaque élève ne voit que ses propres livres.',
      'Aucune transmission à un tiers. Aucun sous-traitant.',
    ] }],
    ['Transferts hors de l\'Union européenne', 'Aucun. Si l\'école active la sauvegarde en ligne vers un service autre que le Nuage d\'apps.education.fr (OneDrive, Google Drive…), l\'hébergement peut être hors UE : la copie y est chiffrée et illisible sans la phrase secrète de l\'école (voir partie 4). Le Nuage d\'apps.education.fr est recommandé.'],
    ['Durées de conservation', 'Pendant la scolarité de l\'élève à l\'école. Au départ, le compte est archivé, puis supprimé avec son historique et ses avis par l\'assistant de rentrée (au plus tard à la rentrée suivante). Détail, sauvegardes comprises, en partie 3.'],
    ['Mesures de sécurité', 'Données sur l\'ordinateur de l\'école, logiciel inaccessible depuis le réseau, profils d\'accès, mots de passe chiffrés, déconnexion à la fermeture, sauvegardes en ligne chiffrées (AES-256). Détail en partie 5.'],
    ['Droits des personnes', 'Accès, rectification, effacement et limitation auprès de [[la direction de l\'école]]. Le droit d\'opposition ne s\'applique pas à une mission d\'intérêt public, sauf motif particulier. Réclamation possible auprès de la CNIL (cnil.fr).'],
    ['Information des personnes', 'Mention diffusée aux familles et aux personnels (modèle en partie 6).'],
  ]),

  h1('2. Inventaire des données'),
  lead('Toutes les données personnelles que le logiciel peut enregistrer. Rien d\'autre n\'est collecté : pas de journal de navigation, pas de mesure d\'audience, pas de publicité.'),
  box('**Minimisation conseillée.** Lors de l\'extraction ONDE, il suffit de cocher **Nom, Prénom, Niveau et Classe**. La date de naissance est utile seulement pour départager des homonymes ; l\'INE et le sexe ne sont pas nécessaires.', 'E3EFE9'),
  spacer(),
  table(W4, ['Donnée', 'Qui', 'À quoi elle sert', 'Obligatoire ?'], [
    ['Nom, prénom', 'Tous', 'Savoir qui emprunte ; cartes de connexion ; listes par classe', 'Oui'],
    ['Classe, niveau', 'Élèves', 'Connexion (classe puis avatar), listes et statistiques par classe', 'Oui'],
    ['Avatar (pictogramme animal)', 'Tous', 'Connexion sans lire ni écrire', 'Attribué au hasard, modifiable'],
    ['Date de naissance', 'Élèves', 'Distinguer deux homonymes lors d\'un nouvel import ONDE', 'Non : seulement si la colonne est dans le fichier importé'],
    ['INE', 'Élèves', 'Reconnaître un élève d\'un import ONDE à l\'autre', 'Non : seulement si la colonne est dans le fichier importé'],
    ['Sexe', 'Élèves', 'Aucun usage pour les élèves', 'Non : seulement si la colonne est dans le fichier importé'],
    ['Sexe', 'Enseignant·es', 'Écrire « la maîtresse » ou « le maître » (diplôme, messages aux élèves)', 'Non'],
    ['Code secret en pictogrammes', 'Élèves', 'Éviter qu\'un camarade utilise le compte', 'Non'],
    ['Identifiant, mot de passe', 'Adultes', 'Connexion ; le mot de passe est enregistré chiffré (scrypt), jamais en clair', 'Mot de passe obligatoire pour l\'administrateur'],
    ['Prêts : livre, date de prêt, de retour prévue et réelle, prolongations, perte', 'Élèves, adultes, classes', 'Prêts, retours, retards, mots aux familles, carnet de lecteur, diplôme', 'Oui, pour chaque prêt'],
    ['Réservations', 'Élèves, adultes', 'Mettre de côté un livre attendu', 'Non'],
    ['Avis sur un livre (😍 🙂 😐)', 'Élèves', 'Rayon « coups de cœur », diplôme du petit lecteur', 'Non'],
    ['Préférences : libre-service, « la maîtresse / le maître »', 'Enseignant·es', 'Réglages de la classe', 'Non'],
    ['Session de connexion (jeton technique)', 'Tous', 'Rester connecté pendant l\'utilisation', 'Technique'],
  ]),

  h1('3. Durées de conservation'),
  table([2600, 2400, PAGE_W - 5000], ['Données', 'Durée', 'Comment elles sont effacées'], [
    ['Compte d\'un élève, son historique de prêts, ses réservations et ses avis', 'Pendant sa scolarité à l\'école ; archivé à son départ, puis supprimé au plus tard à la rentrée suivante',
      'L\'import ONDE de la rentrée archive les élèves partis ; l\'**assistant de rentrée** les supprime définitivement, avec tout leur historique. Un élève qui a encore un livre n\'est supprimé qu\'une fois le livre rendu ou déclaré perdu.'],
    ['Compte d\'un adulte et ses prêts', 'Tant qu\'il exerce à l\'école', 'Suppression par l\'administrateur (Usagers).'],
    ['Session de connexion', '10 heures au plus', 'Effacée à chaque fermeture du logiciel.'],
    ['Statistiques', '—', 'Calculées à la demande à partir des prêts, sans nom d\'élève ; rien n\'est stocké à part.'],
  ]),
  h2('Sauvegardes'),
  p('Les sauvegardes sont des copies complètes de la base. Les données d\'un élève supprimé y restent jusqu\'à ce que ces copies soient remplacées. Elles le sont automatiquement :'),
  table([2500, 1900, 2600, PAGE_W - 7000], ['Copies', 'Où', 'Combien sont gardées', 'Délai de disparition'], [
    ['Pendant l\'utilisation (toutes les 30 min, s\'il y a des changements)', 'Ordinateur de l\'école', '12 dernières', 'Une journée d\'utilisation'],
    ['À chaque fermeture', 'Ordinateur de l\'école', '15 dernières', 'Environ 3 semaines d\'utilisation'],
    ['Manuelles (« Sauvegarder maintenant »)', 'Ordinateur de l\'école', '30 dernières', 'Selon l\'usage'],
    ['Avant une mise à jour du logiciel', 'Ordinateur de l\'école', '3 dernières', '3 mises à jour'],
    ['Avant une restauration', 'Ordinateur de l\'école', '5 dernières', 'Selon l\'usage'],
    ['Clé USB', 'Clé(s) de l\'école', '10 dernières par clé', '10 fermetures avec la clé branchée'],
    ['En ligne (si activée), chiffrées', 'Nuage apps.education.fr ou dossier synchronisé', 'Une par jour sur les 10 derniers jours d\'utilisation (réglable : 5 à 30), plus une toutes les deux semaines sur 6 mois', '6 mois au plus'],
    ['Fichiers enregistrés à la main (« Enregistrer une sauvegarde… »)', 'Là où l\'utilisateur les a mis', '—', 'À supprimer par l\'école'],
  ]),
  spacer(),
  box('**À prévoir par l\'école :** ranger les clés USB de sauvegarde en lieu sûr, ne pas garder de copies manuelles anciennes, et supprimer les sauvegardes d\'un ordinateur qui quitte l\'école (dossier Documents\\BCD).', 'F6EAD2'),

  h1('4. Ce qui sort de l\'ordinateur'),
  lead('Le logiciel fonctionne sans Internet. Quand une connexion est disponible, il ne contacte que les services ci-dessous, et **aucun ne reçoit de donnée personnelle**, sauf la sauvegarde en ligne, chiffrée.'),
  table([2700, 2600, PAGE_W - 5300], ['Service', 'Quand', 'Ce qui est transmis'], [
    ['Bibliothèque nationale de France (catalogue.bnf.fr)', 'Ajout d\'un livre, recherche d\'une couverture', 'ISBN, ou titre et auteur du livre'],
    ['Open Library (openlibrary.org)', 'Ajout d\'un livre, couverture', 'ISBN, ou titre et auteur du livre'],
    ['Google Books (googleapis.com)', 'Ajout d\'un livre, couverture', 'ISBN, ou titre et auteur du livre'],
    ['Amazon (images)', 'Seulement si l\'option est cochée (Paramètres → Catalogue)', 'ISBN du livre'],
    ['GitHub (github.com)', 'Au démarrage, puis une fois par jour', 'Demande « y a-t-il une nouvelle version ? » ; téléchargement de la mise à jour'],
    ['Nuage d\'apps.education.fr (ou autre Nextcloud)', 'Seulement si la sauvegarde en ligne est activée', 'Copie complète de la base, **chiffrée sur l\'ordinateur** (AES-256-GCM) avec la phrase secrète de l\'école'],
    ['Dossier synchronisé (OneDrive, Google Drive…)', 'Seulement si l\'école le choisit', 'Même copie chiffrée ; c\'est le logiciel de synchronisation de l\'école qui l\'envoie'],
  ]),
  spacer(),
  p('Comme pour tout site consulté, ces services voient l\'adresse IP de connexion de l\'école.'),
  box('**Sauvegarde en ligne.** La clé de chiffrement est tirée de la phrase secrète choisie par l\'école ; ni l\'hébergeur ni l\'auteur du logiciel ne la connaissent. La phrase et le mot de passe du Nuage sont gardés sur l\'ordinateur dans un coffre protégé par Windows, jamais dans la base ni dans les sauvegardes. La fonction est signalée « expérimentale » et désactivée par défaut.', 'E3EFE9'),

  h1('5. Sécurité'),
  h2('Ce que fait le logiciel'),
  bullet('**Pas d\'accès réseau** : le logiciel n\'écoute que sur l\'ordinateur lui-même (adresse 127.0.0.1) ; un autre poste ne peut pas s\'y connecter.'),
  bullet('**Profils d\'accès** : administrateur, enseignant·e, élève, « Ajout de livres » (sans accès aux élèves). Un élève ne voit que ses propres livres.'),
  bullet('**Mots de passe chiffrés** (scrypt) ; mot de passe toujours demandé pour l\'administrateur.'),
  bullet('**Déconnexion de tout le monde** à chaque fermeture ; sessions limitées à 10 heures.'),
  bullet('**Mode libre-service verrouillé** : le poste ne permet que d\'emprunter et de rendre, jusqu\'au mot de passe d\'un adulte.'),
  bullet('**Sauvegardes automatiques** et vérification de leur intégrité avant restauration.'),
  bullet('**Sauvegarde en ligne chiffrée** (AES-256-GCM, clé tirée par scrypt de la phrase secrète).'),
  bullet('**Suppression des données des élèves partis** proposée chaque année par l\'assistant de rentrée.'),
  bullet('**Code source public**, vérifiable par tous.'),
  h2('Ce que doit faire l\'école'),
  ...[
    'Ouvrir la session Windows de l\'ordinateur de la BCD avec un mot de passe, et la verrouiller quand on s\'absente.',
    'Choisir un mot de passe solide pour le compte administrateur de BCD, et ne pas le partager.',
    'Fermer BCD (ou cliquer sur « Quitter ») avant de laisser le poste aux élèves hors libre-service.',
    'Garder les clés USB de sauvegarde dans un endroit fermé.',
    'Si la sauvegarde en ligne est activée : préférer le Nuage d\'apps.education.fr, ranger la fiche de secours avec les papiers importants de l\'école.',
    'Lancer l\'assistant de rentrée chaque année et supprimer les élèves partis.',
    'Avant de donner ou jeter l\'ordinateur : supprimer le dossier Documents\\BCD.',
    'Installer les mises à jour proposées par le logiciel.',
    'Si possible, activer le chiffrement du disque de l\'ordinateur (BitLocker), en lien avec la collectivité.',
  ].map((t) => bullet(t, 'cases')),

  h1('6. Information des familles'),
  lead('Modèle de mention à diffuser aux familles (cahier de liaison, site ou ENT de l\'école). À adapter.'),
  h2('La bibliothèque de l\'école et les données de votre enfant'),
  p('Pour gérer la bibliothèque (BCD), l\'école [[nom de l\'école]] utilise le logiciel BCD, installé sur un ordinateur de l\'école.'),
  p('**Ce qui est enregistré :** le nom, le prénom et la classe de votre enfant, les livres qu\'il emprunte et rend, ses réservations et, s\'il le souhaite, son avis sur les livres lus.'),
  p('**Pourquoi :** gérer les prêts de livres, permettre à votre enfant de retrouver ses lectures, et préparer en fin d\'année son « diplôme du petit lecteur ».'),
  p('**Qui y a accès :** uniquement l\'équipe enseignante de l\'école. Votre enfant ne voit que ses propres livres. Aucune donnée n\'est transmise à une entreprise ni publiée.'),
  p('**Combien de temps :** pendant sa scolarité à l\'école. Après son départ, ses données sont supprimées au plus tard à la rentrée suivante.'),
  p('**Vos droits :** vous pouvez demander à consulter, corriger ou effacer ces informations auprès de la direction de l\'école ([[contact]]). Le délégué à la protection des données de l\'académie est joignable à [[adresse du DPD]]. Vous pouvez aussi adresser une réclamation à la CNIL (cnil.fr).'),
  p('Base légale : mission d\'intérêt public de l\'école (article 6.1.e du RGPD). Responsable de traitement : [[IA-DASEN de … / organisme de gestion]].', { run: { size: 17, color: GRIS } }),
  spacer(),
  new Paragraph({ children: [...runs('[[Lieu, date]]'), new TextRun('\t'), new TextRun('La directrice / le directeur de l\'école')], tabStops: [{ type: 'right', position: PAGE_W }] }),
  spacer(),
  p('Document établi d\'après le fonctionnement du logiciel BCD 1.9 (décembre 2026). Il décrit le logiciel ; il ne remplace pas l\'avis du DPD de l\'académie.', { run: { size: 16, color: GRIS } }),
];

const doc = new Document({
  creator: 'BCD',
  title: 'BCD — protection des données personnelles',
  styles: {
    default: { document: { run: { font: FONT, size: 20 } } },
    paragraphStyles: [
      { id: 'Title', name: 'Title', basedOn: 'Normal', next: 'Normal', run: { font: FONT, size: 44, bold: true, color: VERT }, paragraph: { spacing: { before: 120, after: 160 } } },
      { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FONT, size: 32, bold: true, color: VERT }, paragraph: { spacing: { before: 0, after: 160 }, keepNext: true, outlineLevel: 0 } },
      { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FONT, size: 24, bold: true }, paragraph: { spacing: { before: 240, after: 100 }, keepNext: true, outlineLevel: 1 } },
    ],
  },
  numbering: {
    config: [
      { reference: 'puces', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360, hanging: 240 } } } }] },
      { reference: 'cases', levels: [{ level: 0, format: LevelFormat.BULLET, text: '☐', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 400, hanging: 300 } } } }] },
    ],
  },
  sections: [{
    properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } },
    footers: {
      default: new Footer({ children: [new Paragraph({
        tabStops: [{ type: 'right', position: PAGE_W }],
        children: [new TextRun({ text: 'BCD · protection des données personnelles', size: 15, color: '888888' }), new TextRun({ text: '\t', size: 15 }),
          new TextRun({ children: [PageNumber.CURRENT, ' / ', PageNumber.TOTAL_PAGES], size: 15, color: '888888' })],
      })] }),
    },
    children,
  }],
});

const out = path.join(__dirname, '..', 'BCD-RGPD.docx');
Packer.toBuffer(doc).then((buf) => { fs.writeFileSync(out, buf); console.log('Word :', out); });
void PageBreak;
