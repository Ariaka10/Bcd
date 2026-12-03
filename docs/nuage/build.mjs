/**
 * Fabrique le guide du Nuage (docs/Guide-Nuage-BCD.pdf) : une petite école de démonstration, un faux Nuage
 * d'apps.education.fr (en mémoire, rien ne part sur Internet), les captures de BCD à chaque étape, puis le PDF
 * à partir de nuage.html.
 *
 *   node --disable-warning=ExperimentalWarning docs/nuage/build.mjs        (« pdf » : seulement le PDF)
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
import { memorySecrets } from '../../server/cloud-backup.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const IMG = path.join(HERE, 'img');
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'bcd-nuage-'));
const ONLY = process.argv[2];
if (ONLY !== 'pdf') fs.rmSync(IMG, { recursive: true, force: true });
fs.mkdirSync(IMG, { recursive: true });

const HOST = 'nuage03.apps.education.fr';
const USER = 'c4f2a9e1-7b3d';
const APP_PASSWORD = 'Xk7pQ-2mTzR-8vNwL-4hJcB-9sYdF';
const PASSPHRASE = 'K7MP-QR4T-W9XZ-3HJN-B6CD';

/* ---------- Faux Nuage (WebDAV en mémoire, comme Nextcloud) ---------- */
const files = new Map(); // chemin → { data, date }
const folders = new Set([`/remote.php/dav/files/${USER}/`]);
async function fakeNuage(url, opts = {}) {
  const u = new URL(url);
  if (u.hostname !== HOST) throw new TypeError('fetch failed');
  const auth = Buffer.from(String(opts.headers?.Authorization ?? '').replace(/^Basic /, ''), 'base64').toString();
  if (auth !== `${USER}:${APP_PASSWORD}`) return new Response('', { status: 401 });
  const p = decodeURIComponent(u.pathname);
  const m = opts.method ?? 'GET';
  if (m === 'MKCOL') {
    if (folders.has(p)) return new Response('', { status: 405 });
    folders.add(p);
    return new Response('', { status: 201 });
  }
  if (m === 'PROPFIND') {
    if (!folders.has(p)) return new Response('', { status: 404 });
    const items = [...files].filter(([k]) => k.startsWith(p)).map(([k, f]) => `<d:response><d:href>${encodeURI(k)}</d:href><d:propstat><d:prop>
      <d:getlastmodified>${f.date.toUTCString()}</d:getlastmodified><d:getcontentlength>${f.data.length}</d:getcontentlength></d:prop></d:propstat></d:response>`);
    return new Response(`<d:multistatus xmlns:d="DAV:"><d:response><d:href>${encodeURI(p)}</d:href></d:response>${items.join('')}</d:multistatus>`, { status: 207 });
  }
  if (m === 'PUT') {
    files.set(p, { data: Buffer.from(await new Response(opts.body).arrayBuffer()), date: new Date() });
    return new Response('', { status: 201 });
  }
  if (m === 'GET') {
    const f = files.get(p);
    return f ? new Response(f.data, { status: 200 }) : new Response('', { status: 404 });
  }
  if (m === 'DELETE') {
    files.delete(p);
    return new Response('', { status: 204 });
  }
  return new Response('', { status: 400 });
}

async function startBcd(file, withData) {
  const db = openDb(path.join(WORK, file));
  const server = http.createServer(createApp(db, {
    lookupIsbn: async () => ({ found: false, errors: [] }), secrets: memorySecrets(), cloudFetch: fakeNuage,
    backupDir: path.join(WORK, 'Sauvegardes'),
  }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  if (withData) {
    const post = (p, b) => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: withData.cookie ?? '' }, body: JSON.stringify(b) });
    const r = await post('/api/setup', { username: 'directrice', password: 'demo1234', first_name: 'Claire', last_name: 'Martin', school_name: 'École maternelle des Tilleuls' });
    withData.cookie = r.headers.get('set-cookie').split(';')[0];
    for (const title of ['Le Gruffalo', 'La moufle', 'Roule galette', 'Petit-Bleu et Petit-Jaune', 'Le hérisson']) {
      await post('/api/documents', { title, authors: 'Collectif', doc_type: 'album' });
    }
  }
  return { db, server, base };
}

async function captures(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1900 }, deviceScaleFactor: 1.25 });
  await ctx.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const st = document.createElement('style');
      st.textContent = '#contrast-toggle, .contrast-toggle { display: none !important; }';
      document.head.append(st);
      // La fiche de secours s'imprime dans un cadre caché : on garde son contenu pour la capture
      new MutationObserver((ms) => {
        for (const m of ms) for (const n of m.addedNodes) if (n.tagName === 'IFRAME' && n.srcdoc) window.__sheet = n.srcdoc;
      }).observe(document.body, { childList: true });
    });
  });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('ERREUR PAGE', e.message));
  p.on('dialog', (d) => d.accept());
  const shot = async (name, sel, opts = {}) => {
    const o = { path: path.join(IMG, name + '.jpg'), type: 'jpeg', quality: 78, ...opts };
    if (sel) await p.locator(sel).first().screenshot(o);
    else await p.screenshot(o);
    process.stdout.write(name + ' ');
  };

  const school = { cookie: '' };
  const a = await startBcd('ecole.sqlite', school);
  await p.goto(a.base + '/');
  await p.evaluate(() => fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'directrice', password: 'demo1234' }) }));
  await p.reload();
  await p.waitForTimeout(1000);
  await p.evaluate(() => { location.hash = '#/parametres?t=sauvegardes'; });
  await p.waitForTimeout(1300);
  const card = '#cloud';
  await p.locator(card).scrollIntoViewIfNeeded();
  await shot('bcd-desactivee', card);

  // 1. Interrupteur, phrase secrète
  await p.locator('#cloud-on').check({ force: true });
  await p.waitForTimeout(900);
  await p.fill('#pp input[name=p]', PASSPHRASE);
  await shot('bcd-phrase', card);
  await p.click('#pp .btn-primary');
  await p.waitForTimeout(1500);
  await p.evaluate(() => { for (const t of document.querySelectorAll('.toast')) t.remove(); });
  await p.waitForTimeout(300);
  await shot('bcd-a-connecter', card);

  // 2. Connexion du Nuage
  await p.click('#dav-edit');
  await p.fill('#dav input[name=url]', `https://${HOST}/remote.php/dav/files/${USER}/`);
  await p.fill('#dav input[name=user]', USER);
  await p.fill('#dav input[name=password]', APP_PASSWORD);
  await p.locator('#dav .cloud-help summary').click();
  await p.waitForTimeout(300);
  await shot('bcd-formulaire', card);

  // Erreur : une adresse qui n'est pas le Nuage d'apps.education.fr
  await p.fill('#dav input[name=url]', 'https://nuage.mon-fournisseur.fr/remote.php/dav/files/claire/');
  await p.click('#dav .btn-primary');
  await p.waitForTimeout(800);
  await p.evaluate(() => { for (const t of document.querySelectorAll('.toast')) t.remove(); });
  await p.fill('#dav input[name=url]', `https://${HOST}/remote.php/dav/files/${USER}/`);
  await p.click('#dav .btn-primary');
  await p.waitForTimeout(2500);
  await p.evaluate(() => { for (const t of document.querySelectorAll('.toast')) t.remove(); });
  await shot('bcd-connecte', card);

  // Fiche de secours réimprimée une fois le Nuage connecté (elle indique alors où sont les copies)
  await p.click('#reprint');
  await p.waitForTimeout(400);
  await p.fill('#rp input[name=p]', PASSPHRASE);
  await p.click('#rp .btn-primary');
  await p.waitForTimeout(1500);
  const sheet = await p.evaluate(() => window.__sheet);
  const s = await ctx.newPage();
  await s.setViewportSize({ width: 794, height: 1123 });
  await s.setContent(sheet);
  await s.waitForTimeout(400);
  await s.locator('.rescue').screenshot({ path: path.join(IMG, 'fiche-secours.jpg'), type: 'jpeg', quality: 80 });
  await s.close();
  process.stdout.write('fiche-secours ');
  await p.evaluate(() => { for (const t of document.querySelectorAll('.toast')) t.remove(); });

  // Copies en ligne
  for (let i = 1; i <= 3; i++) {
    const d = new Date(Date.now() - i * 86400000);
    d.setHours(16, 30 + i * 4, 0, 0);
    const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}_16h3000`;
    const latest = [...files.values()].at(-1);
    files.set(`/remote.php/dav/files/${USER}/BCD-sauvegardes/bcd-enligne_${stamp}.bcdx`, { data: latest.data, date: d });
  }
  await p.click('#copies');
  await p.waitForTimeout(1300);
  await shot('bcd-copies', 'dialog[open]');
  await p.keyboard.press('Escape');

  // 3. Nouvel ordinateur : écran de bienvenue → Récupérer
  const b = await startBcd('neuf.sqlite', null);
  await p.goto(b.base + '/');
  await p.waitForTimeout(1200);
  await p.click('#recover');
  await p.waitForTimeout(600);
  await p.fill('#acc input[name=url]', `https://${HOST}/remote.php/dav/files/${USER}/`);
  await p.fill('#acc input[name=user]', USER);
  await p.fill('#acc input[name=password]', APP_PASSWORD);
  await shot('recuperer-acces', 'dialog[open]');
  await p.click('#acc .btn-primary');
  await p.waitForTimeout(1500);
  await p.fill('#wz-p', PASSPHRASE);
  await shot('recuperer-liste', 'dialog[open]');

  await ctx.close();
  for (const s of [a, b]) { s.server.close(); s.db.close(); }
}

async function pdf(browser) {
  const page = await browser.newPage();
  await page.goto('file://' + path.join(HERE, 'nuage.html'));
  await page.waitForTimeout(800);
  const out = path.join(HERE, '..', 'Guide-Nuage-BCD.pdf');
  await page.pdf({
    path: out,
    format: 'A4',
    printBackground: true,
    displayHeaderFooter: true,
    headerTemplate: '<span></span>',
    footerTemplate: `<div style="width:100%;font-size:8px;color:#888;padding:0 14mm;display:flex;justify-content:space-between;font-family:Arial">
      <span>BCD · Guide du Nuage (sauvegarde en ligne)</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
    margin: { top: '14mm', bottom: '16mm', left: '0', right: '0' },
  });
  console.log('\nPDF :', out);
}

const browser = await chromium.launch();
try {
  if (ONLY !== 'pdf') await captures(browser);
  await pdf(browser);
} finally {
  await browser.close();
  fs.rmSync(WORK, { recursive: true, force: true });
}
