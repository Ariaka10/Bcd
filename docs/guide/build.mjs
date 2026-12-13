/**
 * Fabrique le guide d'utilisation (docs/Guide-BCD.pdf) : une école de démonstration (données fictives),
 * les captures d'écran de chaque fonction, puis le PDF à partir de guide.html.
 *
 *   node --disable-warning=ExperimentalWarning docs/guide/build.mjs
 *
 * Nécessite Playwright et Chromium (déjà présents sur le poste de développement) ; rien n'est ajouté au projet.
 */
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { openDb } from '../../server/db.js';
import { createApp } from '../../server/app.js';
import { autoBackup } from '../../server/backup.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const IMG = path.join(HERE, 'img');
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'bcd-guide-'));
const ONLY = process.argv[2]; // « pdf » : refaire seulement le PDF avec les captures existantes ; « captures » : sans le PDF
if (ONLY !== 'pdf') fs.rmSync(IMG, { recursive: true, force: true });
fs.mkdirSync(IMG, { recursive: true });

/* ---------- École de démonstration ---------- */

const BOOKS = [
  // titre, auteurs, éditeur, type, thèmes, couleur de couverture, résumé
  ['Le Gruffalo', 'Donaldson, Julia ; Scheffler, Axel', 'Gallimard jeunesse', 'album', ['Animaux', 'Contes'], '#5b7f3a', 'Une petite souris se promène dans les bois et invente un monstre pour éloigner ceux qui veulent la manger.'],
  ['Va-t\'en, Grand Monstre Vert !', 'Emberley, Ed', 'Kaléidoscope', 'album', ['Émotions'], '#2f8f4e', 'Page après page, un monstre apparaît… puis disparaît, morceau par morceau. Pour apprivoiser ses peurs.'],
  ['Petit Ours Brun va à l\'école', 'Aubinais, Marie ; Bour, Danièle', 'Bayard jeunesse', 'album', ['Émotions'], '#a0682c', 'Petit Ours Brun découvre l\'école, la maîtresse et les copains.'],
  ['La chenille qui fait des trous', 'Carle, Eric', 'Mijade', 'album', ['Animaux', 'Les saisons'], '#3f9b4a', 'Une petite chenille affamée mange tout ce qu\'elle trouve avant de devenir un magnifique papillon.'],
  ['Bon appétit ! Monsieur Lapin', 'Boujon, Claude', 'L\'École des loisirs', 'album', ['Animaux'], '#d18b2c', 'Monsieur Lapin n\'aime plus les carottes et part voir ce que mangent ses voisins.'],
  ['Une étoile pour toi', 'Lenain, Thierry ; Barcilon, Delphine', 'Nathan', 'album', ['Émotions'], '#2c4f8f', 'Une histoire douce pour les petits qui ont peur du noir.'],
  ['Le loup qui voulait changer de couleur', 'Lallemand, Orianne ; Thuillier, Éléonore', 'Auzou', 'album', ['Animaux', 'Émotions'], '#6a3f8f', 'Chaque jour de la semaine, le loup essaie une nouvelle couleur.'],
  ['Toutes les couleurs', 'Le Saux, Alain ; Solotareff, Grégoire', 'L\'École des loisirs', 'album', [], '#c43b3b', 'Un imagier pour reconnaître et nommer les couleurs.'],
  ['Cocotte tricote', 'Bernard, Frédéric', 'Didier jeunesse', 'album', ['Animaux'], '#d9a400', 'Cocotte tricote une écharpe pour tous ses amis de la ferme.'],
  ['Mais où est donc Ornicar ?', 'Stehr, Gérald ; Glasauer, Willi', 'L\'École des loisirs', 'album', ['Animaux'], '#2e7d7b', 'Les animaux de la classe se demandent qui est Ornicar.'],
  ['Les trois petits cochons', 'Gay-Para, Praline ; Novi, Nathalie', 'Didier jeunesse', 'conte', ['Contes'], '#b7483a', 'Le conte traditionnel des trois frères cochons et du grand méchant loup.'],
  ['Boucle d\'or et les trois ours', 'Gay-Para, Praline ; Mehee, Loïc', 'Didier jeunesse', 'conte', ['Contes'], '#c8862a', 'Une petite fille entre dans la maison des trois ours.'],
  ['Le petit chaperon rouge', 'Perrault, Charles ; Ferri, Giuliano', 'Gallimard jeunesse', 'conte', ['Contes'], '#a52a2a', 'Le conte de Perrault, illustré pour les plus jeunes.'],
  ['La moufle', 'Desnouveaux, Florence ; Hudrisier, Cécile', 'Didier jeunesse', 'conte', ['Contes', 'Les saisons'], '#4b78a8', 'Par grand froid, une moufle perdue dans la neige accueille de plus en plus d\'animaux.'],
  ['Roule galette', 'Caputo, Natha ; Belves, Pierre', 'Père Castor-Flammarion', 'conte', ['Contes'], '#d1a04a', 'Une galette s\'échappe de la maison et roule à travers la forêt.'],
  ['C\'est moi le plus fort', 'Ramos, Mario', 'L\'École des loisirs', 'album', ['Animaux', 'Contes'], '#4a6a2f', 'Le loup se promène et demande à chacun qui est le plus fort.'],
  ['Pop mange de toutes les couleurs', 'Oud, Pierrick ; Bisinski, Pierrick ; Sanders, Alex', 'L\'École des loisirs', 'album', [], '#e0559b', 'Le petit dinosaure Pop mange des aliments de toutes les couleurs.'],
  ['Les couleurs de l\'automne', 'Collectif', 'Milan', 'documentaire', ['Les saisons', 'Documentaires'], '#c56a1d', 'Feuilles, fruits et animaux : un premier documentaire sur l\'automne.'],
  ['Le hérisson', 'Lévêque, Anne-Claire', 'Milan', 'documentaire', ['Animaux', 'Documentaires'], '#7a5c3e', 'Où vit le hérisson ? Que mange-t-il ? Un documentaire photo pour les petits.'],
  ['Les dinosaures', 'Collectif', 'Gallimard jeunesse', 'documentaire', ['Documentaires'], '#596e2b', 'Une première découverte des dinosaures, avec des volets à soulever.'],
  ['Le corps humain', 'Collectif', 'Nathan', 'documentaire', ['Documentaires'], '#b0485b', 'Pour comprendre comment fonctionne notre corps.'],
  ['La grenouille à grande bouche', 'Vandewiele, Agnès ; Faller, Francine', 'Mango jeunesse', 'album', ['Animaux'], '#3c9a6e', 'Une grenouille curieuse demande à chaque animal ce qu\'il mange.'],
  ['Petit-Bleu et Petit-Jaune', 'Lionni, Leo', 'L\'École des loisirs', 'album', ['Émotions'], '#2a6fb0', 'Deux taches de couleur amies se serrent si fort qu\'elles deviennent vertes.'],
  ['Le monstre des couleurs', 'Llenas, Anna', 'Quatre fleuves', 'album', ['Émotions'], '#7c4aa8', 'Un petit monstre apprend à ranger ses émotions par couleur.'],
  ['Une soupe au caillou', 'Vaugelade, Anaïs', 'L\'École des loisirs', 'album', ['Contes', 'Les saisons'], '#6b6f73', 'Un vieux loup prépare une soupe avec un simple caillou… et l\'aide des voisins.'],
  ['Calinours va faire les courses', 'Broutin, Alain ; Bour-Chollet, Frédéric', 'L\'École des loisirs', 'album', [], '#bf7f3a', 'Calinours part faire les courses et rencontre ses amis.'],
  ['Pomelo est amoureux', 'Badescu, Ramona ; Chaud, Benjamin', 'Albin Michel jeunesse', 'album', ['Émotions'], '#d96aa1', 'Le petit éléphant rose Pomelo découvre ce que c\'est d\'être amoureux.'],
  ['Les saisons de la petite taupe', 'Collectif', 'Gründ', 'documentaire', ['Les saisons', 'Documentaires'], '#4f9a3b', 'Printemps, été, automne, hiver : la petite taupe observe la nature.'],
];

const THEMES = [['Animaux', '🐾', '#4f9a3b'], ['Contes', '🏰', '#b04a6a'], ['Les saisons', '🍂', '#c46a2a'], ['Émotions', '💛', '#d9a400'], ['Documentaires', '🔎', '#3c5a99']];

const CLASSES = {
  PS: { teacher: ['Sophie', 'Dubois', 'F'], kids: [['Léo', 'Garcia', '🐶'], ['Mila', 'Roux', '🐱'], ['Nino', 'Faure', '🐸'], ['Lina', 'Blanc', '🐰'], ['Sacha', 'Henry', '🐼'], ['Zoé', 'Perrin', '🦄']] },
  MS: { teacher: ['Paul', 'Lemaire', 'M'], kids: [['Hugo', 'Fournier', '🦁'], ['Chloé', 'Girard', '🦊'], ['Nathan', 'Bonnet', '🐻'], ['Manon', 'Dupuis', '🐨'], ['Ethan', 'Lambert', '🐯'], ['Jade', 'Fontaine', '🐝']] },
  GS: { teacher: ['Anne', 'Bernard', 'F'], kids: [['Léa', 'Martin', '🦁'], ['Tom', 'Roux', '🐻'], ['Inès', 'Lopez', '🦊'], ['Noah', 'Petit', '🐸'], ['Louise', 'Moreau', '🐼'], ['Adam', 'Girard', '🐯'], ['Rose', 'Mercier', '🦋']] },
};

let base;
let db;
let server;

function client() {
  let cookie = '';
  const call = async (method, p, body, raw) => {
    const res = await fetch(base + p, {
      method,
      headers: { cookie, 'Content-Type': raw ? 'application/octet-stream' : 'application/json' },
      body: raw ?? (body ? JSON.stringify(body) : undefined),
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${method} ${p} : ${data.error}`);
    return data;
  };
  return { get: (p) => call('GET', p), post: (p, b) => call('POST', p, b), put: (p, b) => call('PUT', p, b), raw: (p, buf) => call('PUT', p, null, buf) };
}

async function seed(browser) {
  db = openDb(path.join(WORK, 'bcd.sqlite'));
  server = http.createServer(createApp(db, {
    lookupIsbn: async () => ({ found: false, errors: [] }),
    backupDir: path.join(WORK, 'Sauvegardes'),
  }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const api = client();
  await api.post('/api/setup', { username: 'directrice', password: 'demo1234', first_name: 'Claire', last_name: 'Martin', school_name: 'École maternelle des Tilleuls' });
  db.prepare(`UPDATE users SET sex = 'F' WHERE username = 'directrice'`).run();
  await api.put('/api/settings', { loan_days_eleve: '14', max_loans_eleve: '1' });

  const themeIds = {};
  for (const [name, emoji, color] of THEMES) themeIds[name] = (await api.post('/api/themes', { name, emoji, color, for_students: true })).id;

  const classIds = {};
  const kids = {};
  for (const [name, c] of Object.entries(CLASSES)) {
    const [first, last, sex] = c.teacher;
    const t = await api.post('/api/users', { role: 'enseignant', first_name: first, last_name: last, sex, avatar: name === 'GS' ? '🦉' : name === 'MS' ? '🐢' : '🐞' });
    classIds[name] = (await api.post('/api/classes', { name, level: name, teacher_ids: [t.id] })).id;
    db.prepare('UPDATE users SET self_service = 1 WHERE id = ?').run(t.id);
    kids[name] = [];
    for (const [f, l, a] of c.kids) kids[name].push((await api.post('/api/users', { role: 'eleve', first_name: f, last_name: l, avatar: a, class_id: classIds[name], sex: 'F' })).id);
  }
  await api.post('/api/users', { role: 'catalogueur', first_name: 'Julie', last_name: 'Service civique', avatar: '🐧' });

  // Couvertures dessinées (fictives) : un aplat de couleur avec le titre
  const page = await browser.newPage({ viewport: { width: 300, height: 400 } });
  const docs = [];
  for (const [title, authors, publisher, type, themes, color, summary] of BOOKS) {
    const d = await api.post('/api/documents', {
      title, authors, publisher, doc_type: type, summary, pub_year: 2005 + (docs.length * 7) % 19,
      audience: 'Dès 3 ans', copies: docs.length % 6 === 0 ? 2 : 1, theme_ids: themes.map((t) => themeIds[t]),
    });
    await page.setContent(`<body style="margin:0;width:300px;height:400px;background:${color};font-family:'Segoe UI',Inter,Arial,sans-serif;
      display:flex;flex-direction:column;justify-content:space-between;color:#fff;box-sizing:border-box;padding:26px">
      <div style="font-size:30px;font-weight:800;line-height:1.1;text-shadow:0 2px 4px rgba(0,0,0,.25)">${title.replace(/'/g, '&#39;')}</div>
      <div style="font-size:90px;text-align:center">${['🦊', '🐻', '🌙', '🐛', '🥕', '⭐', '🐺', '🎨', '🧶', '🐢', '🐷', '🐻', '🧺', '🧤', '🥞', '🐺', '🦖', '🍂', '🦔', '🦕', '🫀', '🐸', '💙', '👾', '🍲', '🧸', '🐘', '🌱'][docs.length]}</div>
      <div style="font-size:17px;opacity:.9">${authors.split(';')[0].split(',').reverse().join(' ').trim()}</div></body>`);
    await api.raw(`/api/documents/${d.id}/cover`, await page.screenshot({ type: 'png' }));
    docs.push(d);
  }
  await page.close();

  // Historique : prêts rendus depuis la rentrée, répartis sur les mois
  const all = Object.values(kids).flat();
  const months = ['2026-09', '2026-10', '2026-11'];
  let k = 0;
  for (const m of months) {
    for (let i = 0; i < 26; i++) {
      const kid = all[(k * 7) % all.length];
      const d = docs[(k * 5) % docs.length];
      k++;
      try {
        const l = await api.post('/api/loans', { user_id: kid, barcode: d.barcodes[0] });
        await api.post('/api/loans/return', { loan_id: l.id });
        const day = String(2 + (i % 26)).padStart(2, '0');
        db.prepare('UPDATE loans SET loaned_at = ?, due_at = ?, returned_at = ? WHERE id = ?').run(`${m}-${day} 09:30:00`, `${m}-${day}`, `${m}-${day} 16:00:00`, l.id);
      } catch { /* exemplaire déjà prêté : on passe */ }
    }
  }
  // Avis des élèves (frimousses)
  for (let i = 0; i < 40; i++) {
    db.prepare('INSERT OR IGNORE INTO reviews (user_id, document_id, rating) VALUES (?, ?, ?)').run(all[(i * 3) % all.length], docs[(i * 7) % docs.length].id, [3, 3, 2, 3, 1][i % 5]);
  }
  // Prêts en cours, dont quelques retards
  const current = [];
  for (let i = 0; i < 9; i++) {
    const l = await api.post('/api/loans', { user_id: kids.GS[i % kids.GS.length] === undefined ? all[i] : (i < 5 ? kids.GS[i] : kids.MS[i - 5]), barcode: docs[i + 2].barcodes[0] });
    current.push(l.id);
  }
  for (const id of current.slice(0, 3)) db.prepare(`UPDATE loans SET loaned_at = '2026-11-02 09:30:00', due_at = '2026-11-16' WHERE id = ?`).run(id);
  // Prêt à une classe (lot de documentaires)
  for (const i of [17, 18, 19]) await api.post('/api/loans', { class_id: classIds.MS, barcode: docs[i].barcodes[0] });
  // Une réservation
  await api.post('/api/reservations', { document_id: docs[2].id, user_id: kids.PS[0] });
  // Liste thématique
  await api.post('/api/lists', { name: 'Sélection « L\'hiver »', description: 'Pour la période de décembre-janvier', document_ids: [docs[13].id, docs[24].id, docs[27].id, docs[5].id] });
  // Une élève partie avec un livre
  const gone = (await api.post('/api/users', { role: 'eleve', first_name: 'Anna', last_name: 'André', avatar: '🦄', class_id: classIds.GS })).id;
  await api.post('/api/loans', { user_id: gone, barcode: docs[20].barcodes[0] });
  db.prepare(`UPDATE users SET active = 0, archived_at = '2026-11-20 10:00:00' WHERE id = ?`).run(gone);
  // Diplôme : historique riche pour Léa
  for (const i of [0, 1, 3, 5, 6, 9, 15, 23]) {
    try {
      const l = await api.post('/api/loans', { user_id: kids.GS[0], barcode: docs[i].barcodes.at(-1) });
      await api.post('/api/loans/return', { loan_id: l.id });
    } catch { /* déjà prêté */ }
  }
  for (const [i, r] of [[1, 3], [0, 3], [3, 2], [5, 3], [23, 3]]) {
    db.prepare('INSERT OR REPLACE INTO reviews (user_id, document_id, rating) VALUES (?, ?, ?)').run(kids.GS[0], docs[i].id, r);
  }
  // Sauvegardes locales
  for (const p of ['bcd-periodique', 'bcd-auto', 'bcd-manuelle']) autoBackup(db, path.join(WORK, 'Sauvegardes'), { prefix: p });
  db.prepare(`UPDATE settings SET value = '2026-2027' WHERE key = 'school_year_done'`).run();
  return { kids, classIds, docs, themeIds };
}

/* ---------- Captures ---------- */

async function captures(browser, { kids, classIds, docs }) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.25 });
  // Pas de bouton « Contraste » sur les captures ; chemins de dossiers comme sous Windows
  await ctx.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const st = document.createElement('style');
      st.textContent = '#contrast-toggle, .contrast-toggle { display: none !important; }';
      document.head.append(st);
    });
  });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('ERREUR PAGE', e.message));
  p.on('dialog', (d) => d.dismiss());
  const go = async (hash, wait = 1100) => { await p.evaluate((h) => { location.hash = h; }, hash); await p.waitForTimeout(wait); };
  const shot = async (name, sel, { full = false } = {}) => {
    await p.evaluate(() => {
      for (const c of document.querySelectorAll('code')) {
        if (/^\/tmp\//.test(c.textContent)) c.textContent = 'C:\\Users\\Directrice\\Documents\\BCD\\Sauvegardes';
      }
    });
    const opts = { path: path.join(IMG, name + '.jpg'), type: 'jpeg', quality: 72, fullPage: full };
    if (sel) await p.locator(sel).first().screenshot(opts);
    else await p.screenshot(opts);
    process.stdout.write(name + ' ');
  };
  const login = async (username, password) => {
    await p.evaluate(() => fetch('/api/logout', { method: 'POST' }));
    await p.evaluate(([u, pw]) => fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: pw }) }), [username, password]);
    await p.reload();
    await p.waitForTimeout(900);
  };
  const scan = async (code) => {
    await p.evaluate(() => document.activeElement?.blur());
    await p.keyboard.type(code, { delay: 8 });
    await p.keyboard.press('Enter');
    await p.waitForTimeout(900);
  };

  // Écran de bienvenue d'une installation neuve
  {
    const db0 = openDb(path.join(WORK, 'vide.sqlite'));
    const s0 = http.createServer(createApp(db0, { lookupIsbn: async () => ({ found: false, errors: [] }) }));
    await new Promise((r) => s0.listen(0, '127.0.0.1', r));
    await p.goto(`http://127.0.0.1:${s0.address().port}/`);
    await p.waitForTimeout(900);
    await shot('bienvenue');
    s0.close();
    db0.close();
  }

  // Connexion
  await p.goto(base + '/#/connexion');
  await p.waitForTimeout(900);
  await shot('connexion');
  await p.click('#go-adult');
  await p.waitForTimeout(700);
  await shot('connexion-adulte');
  await p.goto(base + '/#/connexion');
  await p.reload();
  await p.waitForTimeout(800);
  await p.click('#go-kid');
  await p.waitForTimeout(700);
  await shot('connexion-eleve-classe');
  await p.locator('button, a').filter({ hasText: 'GS' }).first().click();
  await p.waitForTimeout(700);
  await shot('connexion-eleve-avatar');

  // Administratrice
  await login('directrice', 'demo1234');
  await go('#/', 1500);
  await shot('accueil', null, { full: true });
  await go('#/catalogue');
  await shot('catalogue');
  await go(`#/document/${docs[0].id}`);
  await shot('fiche-livre');
  await go('#/document/nouveau');
  await shot('ajout-isbn');
  await p.fill('input[name=title]', 'La couleur des émotions');
  await p.fill('input[name=authors]', 'Llen');
  await p.waitForTimeout(900);
  await shot('ajout-auteurs');
  await go('#/inventaire');
  await shot('inventaire');
  await go('#/themes');
  await shot('themes');
  await go('#/import-livres');
  await shot('import-livres');
  await go('#/desherbage');
  await p.locator('input').first().fill('2010');
  await p.locator('button', { hasText: 'Chercher les candidats' }).click();
  await p.waitForTimeout(1000);
  await shot('desherbage');
  await go('#/etiquettes');
  await p.locator('input[type=radio]').nth(2).check().catch(() => {});
  await p.waitForTimeout(300);
  const from = p.locator('input[type=number]').first();
  if (await from.count()) { await from.fill('1'); await p.locator('input[type=number]').nth(1).fill('12'); }
  await p.waitForTimeout(900);
  await shot('etiquettes');
  await go('#/listes');
  await shot('listes');

  // Prêts
  await go('#/prets');
  await shot('comptoir');
  await scan('E' + String(kids.GS[5]).padStart(5, '0'));
  await shot('comptoir-eleve');
  await p.keyboard.type(String(docs[25].barcodes[0]), { delay: 8 });
  await p.keyboard.press('Enter');
  await p.waitForTimeout(1000);
  await shot('comptoir-prete');
  await p.keyboard.press('Escape');
  await go('#/prets?vue=current');
  await shot('prets-en-cours');
  await go('#/retards');
  await shot('retards');
  await go('#/prets?vue=reservations');
  await shot('reservations');
  await go('#/prets?vue=fin');
  await shot('fin-annee');
  await go('#/prets?vue=partis');
  await shot('eleves-partis');
  await go('#/prets?vue=history');
  await shot('historique');

  // Usagers
  await go('#/usagers');
  await shot('usagers');
  await go(`#/usager/${kids.GS[0]}`);
  await shot('fiche-eleve');
  await go(`#/classe/${classIds.GS}`);
  await shot('fiche-classe');
  await go(`#/cartes?class_id=${classIds.GS}`);
  await shot('cartes');
  await go('#/import');
  await shot('import-eleves');
  await go(`#/diplome?user_id=${kids.GS[0]}`, 1500);
  await shot('diplome', '.dip-page');
  await go('#/rentree');
  await shot('rentree');

  // Paramètres
  for (const t of ['ecole', 'catalogue', 'sauvegardes']) {
    await go(`#/parametres?t=${t}`, 1400);
    await shot('parametres-' + t);
  }
  await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await p.waitForTimeout(400);
  await shot('parametres-sauvegardes-bas');
  await go('#/parametres?t=aide', 1400);
  await shot('parametres-aide');

  // Enseignante
  await login('directrice', 'demo1234');
  const anne = db.prepare(`SELECT id FROM users WHERE first_name = 'Anne'`).get().id;
  await p.evaluate((id) => fetch('/api/logout', { method: 'POST' }).then(() => fetch('/api/login/carte', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: id }) })), anne);
  await p.reload();
  await p.waitForTimeout(1000);
  await p.keyboard.press('Escape');
  await go('#/', 1300);
  await shot('accueil-enseignante');
  await go('#/usagers');
  await shot('ma-classe');
  await go('#/parametres?t=compte', 1200);
  await shot('mon-compte', null, { full: true });

  // Libre-service (ouvert par l'enseignante)
  await go('#/libre-service');
  await shot('libre-service-intro');
  await p.click('#start');
  await p.waitForTimeout(900);
  await shot('libre-service-accueil');
  await scan('E' + String(kids.GS[6]).padStart(5, '0'));
  await shot('libre-service-eleve');
  await scan(String(docs[26].barcodes[0]));
  await shot('libre-service-pret');
  await p.waitForTimeout(6500);
  await scan(String(docs[26].barcodes[0]));
  await shot('libre-service-retour');
  await p.waitForTimeout(8500);
  await p.click('#lock').catch(() => {});
  await p.waitForTimeout(500);
  await p.keyboard.press('Escape');
  await p.evaluate(() => sessionStorage.clear());

  // Élève
  await p.evaluate(() => fetch('/api/logout', { method: 'POST' }));
  await p.evaluate((id) => fetch('/api/login/eleve', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: id }) }), kids.GS[1]);
  await p.goto(base + '/#/');
  await p.reload();
  await p.waitForTimeout(1300);
  await shot('eleve-accueil');
  const theme = p.locator('.theme-btn, .theme-tile, [data-theme-id]').first();
  if (await theme.count()) { await theme.click(); await p.waitForTimeout(1000); await shot('eleve-theme'); }
  await go(`#/document/${docs[3].id}`);
  await shot('eleve-livre');
  await go('#/mes-prets');
  await shot('eleve-mes-livres');

  // Ajout de livres (bénévole)
  const julie = db.prepare(`SELECT id FROM users WHERE role = 'catalogueur'`).get().id;
  await p.evaluate(() => fetch('/api/logout', { method: 'POST' }));
  await p.evaluate((id) => fetch('/api/login/carte', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: id }) }), julie);
  await p.goto(base + '/#/');
  await p.reload();
  await p.waitForTimeout(1200);
  await p.keyboard.press('Escape');
  await shot('catalogueur-accueil');
  await ctx.close();
}

/* ---------- PDF ---------- */

async function pdf(browser) {
  const page = await browser.newPage();
  await page.goto('file://' + path.join(HERE, 'guide.html'));
  await page.waitForTimeout(800);
  await page.pdf({
    path: path.join(HERE, '..', 'Guide-BCD.pdf'),
    format: 'A4',
    printBackground: true,
    displayHeaderFooter: true,
    headerTemplate: '<span></span>',
    footerTemplate: `<div style="width:100%;font-size:8px;color:#888;padding:0 14mm;display:flex;justify-content:space-between;font-family:Arial">
      <span>Guide d'utilisation de BCD</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
    margin: { top: '14mm', bottom: '16mm', left: '0', right: '0' },
  });
  console.log('\nPDF :', path.join(HERE, '..', 'Guide-BCD.pdf'));
}

const browser = await chromium.launch();
try {
  if (ONLY !== 'pdf') {
    const data = await seed(browser);
    await captures(browser, data);
  }
  if (ONLY !== 'captures') await pdf(browser);
} finally {
  await browser.close();
  server?.close();
  db?.close();
  fs.rmSync(WORK, { recursive: true, force: true });
}
