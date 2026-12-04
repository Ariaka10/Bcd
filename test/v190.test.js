import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../server/db.js';
import { createApp } from '../server/app.js';
import { snapshot } from '../server/backup.js';
import {
  encryptFile, decryptFile, deriveKey, davBase, parsePropfind, suggestPassphrase, isEncrypted, memorySecrets, KEEP_DEFAULT, toPrune, isNuageUrl,
} from '../server/cloud-backup.js';

/* ---------- Faux Nuage (WebDAV minimal, comme Nextcloud) ---------- */
const files = new Map(); // chemin → { data, date }
const folders = new Set(['/remote.php/dav/files/prof42/']);
const USER = 'prof42';
const PASSWORD = 'AbCdE-FgHiJ-KlMnO-PqRsT';
let davCalls = [];
const dav = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    davCalls.push(req.method);
    const auth = Buffer.from(String(req.headers.authorization ?? '').replace(/^Basic /, ''), 'base64').toString();
    if (auth !== `${USER}:${PASSWORD}`) { res.writeHead(401); res.end(); return; }
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (req.method === 'MKCOL') {
      if (folders.has(p)) { res.writeHead(405); res.end(); return; }
      folders.add(p); res.writeHead(201); res.end(); return;
    }
    if (req.method === 'PROPFIND') {
      if (!folders.has(p)) { res.writeHead(404); res.end(); return; }
      const inside = [...files.entries()].filter(([f]) => f.startsWith(p) && !f.slice(p.length).includes('/'));
      const resp = (href, size, date) => `<d:response><d:href>${href}</d:href><d:propstat><d:prop>
        ${date ? `<d:getlastmodified>${date.toUTCString()}</d:getlastmodified>` : ''}${size != null ? `<d:getcontentlength>${size}</d:getcontentlength>` : ''}
        </d:prop></d:propstat></d:response>`;
      const body = `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">${resp(encodeURI(p))}${
        req.headers.depth === '1' ? inside.map(([f, v]) => resp(encodeURI(f), v.data.length, v.date)).join('') : ''}</d:multistatus>`;
      res.writeHead(207, { 'Content-Type': 'application/xml' }); res.end(body); return;
    }
    if (req.method === 'PUT') { files.set(p, { data: Buffer.concat(chunks), date: new Date() }); res.writeHead(201); res.end(); return; }
    if (req.method === 'GET') {
      const f = files.get(p);
      if (!f) { res.writeHead(404); res.end(); return; }
      res.writeHead(200); res.end(f.data); return;
    }
    if (req.method === 'DELETE') { files.delete(p); res.writeHead(204); res.end(); return; }
    res.writeHead(400); res.end();
  });
});

let server;
let base;
let db;
let davUrl;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bcd-v190-'));

function client() {
  let cookie = '';
  const call = async (method, p, body, headers = {}) => {
    const raw = Buffer.isBuffer(body);
    const res = await fetch(base + p, {
      method,
      headers: { cookie, 'Content-Type': raw ? 'application/octet-stream' : 'application/json', ...headers },
      body: body ? (raw ? body : JSON.stringify(body)) : undefined,
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, data: await res.json() };
  };
  return { get: (p) => call('GET', p), post: (p, b, h) => call('POST', p, b, h), put: (p, b) => call('PUT', p, b) };
}
const adm = client();

before(async () => {
  await new Promise((r) => dav.listen(0, '127.0.0.1', r));
  davUrl = `http://127.0.0.1:${dav.address().port}/remote.php/dav/files/${USER}/`;
  db = openDb(':memory:');
  server = http.createServer(createApp(db, { lookupIsbn: async () => ({ found: false, errors: [] }), backupDir: path.join(tmp, 'local'), cloudAllowLocal: true }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  await adm.post('/api/setup', { username: 'admin', password: 'secret123', first_name: 'Claire', last_name: 'Martin' });
  await adm.post('/api/documents', { title: 'Le Gruffalo', isbn: '9782070548545', doc_type: 'album', copies: 2 });
});
after(() => { server.close(); dav.close(); db.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('Chiffrement : aller-retour, mauvaise phrase, fichier modifié', async () => {
  const src = snapshot(db, path.join(tmp, 'a.sqlite'));
  const salt = Buffer.alloc(16, 7);
  const enc = await encryptFile(src, path.join(tmp, 'a.bcdx'), deriveKey('ma phrase très secrète', salt), salt);
  assert.ok(isEncrypted(enc));
  const raw = fs.readFileSync(enc);
  assert.equal(raw.includes(Buffer.from('Gruffalo')), false, 'aucun texte lisible dans le fichier chiffré');
  // Espaces en trop : même clé
  const out = await decryptFile(enc, path.join(tmp, 'b.sqlite'), deriveKey('  ma phrase   très secrète ', salt));
  assert.deepEqual(fs.readFileSync(out).subarray(0, 15).toString(), 'SQLite format 3');
  await assert.rejects(decryptFile(enc, path.join(tmp, 'c.sqlite'), deriveKey('autre phrase secrète', salt)), /Phrase secrète incorrecte/);
  assert.equal(fs.existsSync(path.join(tmp, 'c.sqlite')), false);
  raw[raw.length - 40] ^= 1;
  fs.writeFileSync(path.join(tmp, 'd.bcdx'), raw);
  await assert.rejects(decryptFile(path.join(tmp, 'd.bcdx'), path.join(tmp, 'd.sqlite'), deriveKey('ma phrase très secrète', salt)), /incorrecte|abîmé/);
});

test('Adresse du Nuage et réponse WebDAV', () => {
  assert.equal(davBase('nuage03.apps.education.fr', 'jdupont'), 'https://nuage03.apps.education.fr/remote.php/dav/files/jdupont/');
  assert.equal(davBase('https://nuage03.apps.education.fr/remote.php/dav/files/abc-12', 'x'), 'https://nuage03.apps.education.fr/remote.php/dav/files/abc-12/');
  assert.throws(() => davBase('http://nuage.example.fr', 'x'), /https/);
  const items = parsePropfind(`<d:multistatus xmlns:d="DAV:"><d:response><d:href>/remote.php/dav/files/u/BCD-sauvegardes/</d:href></d:response>
    <d:response><d:href>/remote.php/dav/files/u/BCD-sauvegardes/bcd-enligne_2026-12-01_10h00.bcdx</d:href><d:propstat><d:prop>
    <d:getlastmodified>Tue, 01 Dec 2026 09:00:00 GMT</d:getlastmodified><d:getcontentlength>1234</d:getcontentlength></d:prop></d:propstat></d:response>
    <d:response><d:href>/remote.php/dav/files/u/BCD-sauvegardes/autre.txt</d:href></d:response></d:multistatus>`);
  assert.deepEqual(items, [{ name: 'bcd-enligne_2026-12-01_10h00.bcdx', size: 1234, date: '2026-12-01T09:00:00.000Z' }]);
  assert.match(suggestPassphrase(), /^[A-Z2-9]{4}(-[A-Z2-9]{4}){4}$/);
});

test('Sauvegarde en ligne : phrase, Nuage, envoi et rotation', async () => {
  let r = await adm.get('/api/admin/cloud');
  assert.equal(r.data.enabled, false);
  assert.equal(r.data.active, false, 'désactivée par défaut');
  r = await adm.put('/api/admin/cloud/active', { active: true });
  assert.equal(r.data.active, true);
  // Phrase trop courte
  r = await adm.put('/api/admin/cloud/passphrase', { passphrase: 'court' });
  assert.equal(r.status, 400);
  r = await adm.put('/api/admin/cloud/passphrase', { passphrase: 'ABCD-EFGH-JKMN-PQRS-TUVW' });
  assert.equal(r.data.key_ok, true);
  // Mauvais mot de passe d'application : refusé, rien d'enregistré
  r = await adm.put('/api/admin/cloud/webdav', { url: davUrl, user: USER, password: 'faux' });
  assert.equal(r.status, 400);
  assert.match(r.data.error, /refuse/);
  r = await adm.put('/api/admin/cloud/webdav', { url: davUrl, user: USER, password: PASSWORD });
  assert.equal(r.status, 200, r.data.error);
  assert.ok(folders.has(`/remote.php/dav/files/${USER}/BCD-sauvegardes/`), 'dossier créé dans le Nuage');
  assert.equal(r.data.webdav.allowed, true);
  // Plus de « dossier synchronisé » (1.9.5) : seul le Nuage
  assert.equal((await adm.put('/api/admin/cloud/folder', { dir: tmp })).status, 404);
  // Le mot de passe et la clé ne sont jamais dans la base (donc jamais dans les sauvegardes)
  const settings = JSON.stringify(db.prepare('SELECT * FROM settings').all());
  assert.equal(settings.includes(PASSWORD), false);

  r = await adm.post('/api/admin/cloud/run');
  assert.equal(r.status, 200, r.data.error);
  assert.ok(r.data.webdav.last_ok);
  assert.equal(r.data.folder, undefined);
  assert.equal(r.data.days_since, 0);
  const sent = [...files.keys()].filter((f) => f.endsWith('.bcdx'));
  assert.equal(sent.length, 1);
  assert.equal(files.get(sent[0]).data.includes(Buffer.from('Gruffalo')), false, 'envoyé chiffré');
  // Retirée : le nom d'une copie est à la seconde près, le compte qui suit ne doit pas dépendre de la durée de l'envoi
  files.delete(sent[0]);

  // Anciennes copies : une copie par jour pour les 10 derniers jours d'utilisation ; par défaut BCD DEMANDE avant de supprimer
  assert.equal(r.data.keep_days, KEEP_DEFAULT);
  assert.equal(r.data.auto_prune, false);
  for (let i = 0; i < KEEP_DEFAULT + 2; i++) {
    files.set(`/remote.php/dav/files/${USER}/BCD-sauvegardes/bcd-enligne_2020-01-${String(i + 1).padStart(2, '0')}_10h0000.bcdx`, { data: Buffer.from('x'), date: new Date(2020, 0, i + 1) });
  }
  const count = () => [...files.keys()].filter((f) => f.endsWith('.bcdx')).length;
  r = await adm.post('/api/admin/cloud/run');
  assert.equal(count(), KEEP_DEFAULT + 3, 'rien supprimé sans accord');
  assert.equal(r.data.prune_pending, 3);
  let rem = await adm.get('/api/admin/reminders');
  assert.deepEqual(rem.data.cloud_prune, { count: 3, keep_days: KEEP_DEFAULT });
  // « Plus tard » : plus de question pendant 7 jours
  await adm.post('/api/admin/cloud/prune/later');
  rem = await adm.get('/api/admin/reminders');
  assert.equal(rem.data.cloud_prune, null);
  // Liste puis suppression acceptée
  r = await adm.get('/api/admin/cloud/prune');
  assert.equal(r.data.items.length, 3);
  assert.ok(r.data.items.every((f) => f.source === 'webdav' && f.name.includes('2020-01-0')));
  r = await adm.post('/api/admin/cloud/prune');
  assert.equal(r.data.deleted, 3);
  assert.equal(count(), KEEP_DEFAULT);
  assert.ok(![...files.keys()].some((f) => f.includes('2020-01-01_')), 'les plus anciennes sont supprimées');
  // Réglable : 5 jours, et « toujours supprimer sans demander »
  r = await adm.put('/api/admin/cloud/keep', { days: 5 });
  assert.equal(r.data.keep_days, 5);
  assert.equal((await adm.put('/api/admin/cloud/keep', { days: 7 })).status, 400);
  r = await adm.post('/api/admin/cloud/prune', { auto: true });
  assert.equal(r.data.auto_prune, true);
  assert.equal(count(), 5);
  await adm.post('/api/admin/cloud/run');
  assert.equal(count(), 5, 'mode automatique : le ménage se fait à chaque envoi');
  await adm.put('/api/admin/cloud/keep', { days: 10 });
  await adm.put('/api/admin/cloud/prune-mode', { mode: 'ask' });

  // Plusieurs fermetures le même jour : seule la dernière de la journée est gardée, les jours précédents restent
  const n = (d, h) => ({ name: `bcd-enligne_2026-12-0${d}_${String(h).padStart(2, '0')}h000000.bcdx` });
  const now = new Date('2026-12-03T18:00:00');
  const del = toPrune([n(1, 10), n(1, 16), n(2, 9), n(2, 12), n(2, 17), n(3, 8)], 2, new Date('2027-12-01')).map((f) => f.name).sort();
  assert.deepEqual(del, ['bcd-enligne_2026-12-01_10h000000.bcdx', 'bcd-enligne_2026-12-01_16h000000.bcdx',
    'bcd-enligne_2026-12-02_09h000000.bcdx', 'bcd-enligne_2026-12-02_12h000000.bcdx']);
  // Filet de sécurité : au-delà des jours gardés, une copie toutes les deux semaines sur 6 mois
  const daily = [];
  for (let i = 0; i < 300; i++) {
    const d = new Date(now.getTime() - i * 86400000);
    daily.push({ name: `bcd-enligne_${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}_16h000000.bcdx` });
  }
  const gone = new Set(toPrune(daily, 10, now).map((f) => f.name));
  const kept = daily.filter((f) => !gone.has(f.name)).map((f) => f.name.slice(12, 22));
  assert.deepEqual(kept.slice(0, 10), daily.slice(0, 10).map((f) => f.name.slice(12, 22)), 'les 10 derniers jours');
  const older = kept.slice(10);
  assert.ok(older.length >= 11 && older.length <= 14, `une toutes les deux semaines sur 6 mois (${older.length})`);
  // La première période peut chevaucher les jours gardés ; ensuite, exactement deux semaines d'écart
  for (let i = 1; i < older.length; i++) {
    const gap = (Date.parse(older[i - 1]) - Date.parse(older[i])) / 86400000;
    if (i === 1) assert.ok(gap >= 1 && gap <= 14, `premier écart ${gap}`);
    else assert.equal(gap, 14, 'écart de deux semaines');
  }
  assert.ok(Date.parse(older.at(-1)) >= Date.parse('2026-06-03'), 'pas plus vieux que 6 mois');

  // Interrupteur : désactivée, plus d'envoi (réglages gardés), puis réactivée
  r = await adm.put('/api/admin/cloud/active', { active: false });
  assert.equal(r.data.enabled, false);
  assert.ok(r.data.webdav.url, 'réglages gardés');
  const before = files.size;
  r = await adm.post('/api/admin/cloud/run');
  assert.equal(r.status, 400);
  assert.match(r.data.error, /désactivée/);
  assert.equal(files.size, before);
  r = await adm.put('/api/admin/cloud/active', { active: true });
  assert.equal(r.data.enabled, true);

  // Liste, vérification, restauration
  r = await adm.post('/api/admin/cloud/list', { source: 'webdav' });
  const latest = r.data.items[0];
  assert.match(latest.name, /^bcd-enligne_20\d\d/);
  r = await adm.post('/api/admin/cloud/check', { source: 'webdav', name: latest.name });
  assert.equal(r.data.ok, true, r.data.error);
  assert.equal(r.data.contents.documents, 1);
  r = await adm.post('/api/admin/cloud/check', { source: 'webdav', name: latest.name, passphrase: 'pas la bonne phrase' });
  assert.equal(r.status, 400);
  assert.equal(r.data.code, 'bad_passphrase');
});

test('PC neuf : récupérer la BCD depuis le Nuage avec la phrase secrète', async () => {
  // Nouvel ordinateur : base vide, coffre vide
  const db2 = openDb(':memory:');
  const s2 = http.createServer(createApp(db2, { lookupIsbn: async () => ({ found: false, errors: [] }), secrets: memorySecrets(), cloudAllowLocal: true }));
  await new Promise((r) => s2.listen(0, '127.0.0.1', r));
  const b2 = `http://127.0.0.1:${s2.address().port}`;
  const post = async (p, body) => {
    const res = await fetch(b2 + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: res.status, data: await res.json() };
  };
  try {
    const access = { url: davUrl, user: USER, password: PASSWORD };
    let r = await post('/api/admin/cloud/list', { source: 'webdav', access });
    assert.equal(r.status, 200, r.data.error);
    const name = r.data.items[0].name;
    r = await post('/api/admin/cloud/restore', { source: 'webdav', name, access, passphrase: 'abcd efgh jkmn pqrs tuvw'.toUpperCase().replace(/ /g, '-') });
    assert.equal(r.status, 200, r.data.error);
    assert.equal(db2.prepare('SELECT COUNT(*) AS n FROM documents').get().n, 1);
    // Une fois restaurée, la BCD est protégée : plus de restauration sans être administrateur
    r = await post('/api/admin/cloud/list', { source: 'webdav', access });
    assert.equal(r.status, 401);
    // La phrase et l'accès au Nuage ont été gardés : l'envoi reprend tout seul sur ce PC
    const login = await fetch(b2 + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'secret123' }) });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const st = await (await fetch(b2 + '/api/admin/cloud', { headers: { cookie } })).json();
    assert.equal(st.key_ok, true);
    assert.equal(st.webdav.has_password, true);
  } finally {
    s2.close();
    db2.close();
  }
});

test('Restauration d\'un fichier .bcdx choisi sur l\'ordinateur', async () => {
  // Copie téléchargée depuis le Nuage (la plus récente)
  const f = [...files.keys()].filter((x) => x.endsWith('.bcdx') && !x.includes('2020-')).sort().pop();
  const data = files.get(f).data;
  let r = await adm.post('/api/admin/cloud/restore-file', data, { 'X-Bcd-Passphrase': encodeURIComponent('mauvaise phrase !!') });
  assert.equal(r.status, 400);
  r = await adm.post('/api/admin/cloud/restore-file', data, { 'X-Bcd-Passphrase': encodeURIComponent('ABCD-EFGH-JKMN-PQRS-TUVW') });
  assert.equal(r.status, 200, r.data.error);
  assert.equal(r.data.documents, 1);
});

test('Rappel sur l\'accueil si la phrase manque sur ce PC', async () => {
  const login = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'secret123' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  let rem = await (await fetch(base + '/api/admin/reminders', { headers: { cookie } })).json();
  assert.equal(rem.cloud, null);
  // Changement de clé enregistré ailleurs (sauvegarde restaurée d'un autre PC) : empreinte différente
  db.prepare(`UPDATE settings SET value = 'autre' WHERE key = 'cloud_key_check'`).run();
  rem = await (await fetch(base + '/api/admin/reminders', { headers: { cookie } })).json();
  assert.equal(rem.cloud.key_ok, false);
  void davCalls;
});

test('Seul le Nuage d\'apps.education.fr est accepté', async () => {
  assert.ok(isNuageUrl('https://nuage03.apps.education.fr/remote.php/dav/files/jdupont/'));
  assert.ok(isNuageUrl('https://apps.education.fr/remote.php/dav/files/x/'));
  for (const bad of [
    'https://nuage.example.fr/remote.php/dav/files/x/', // autre Nextcloud
    'https://apps.education.fr.pirate.example/remote.php/dav/files/x/', // faux nom
    'https://pirateapps.education.fr/remote.php/dav/files/x/',
    'http://nuage03.apps.education.fr/remote.php/dav/files/x/', // sans https
    'https://nuage03.apps.education.fr:8443/remote.php/dav/files/x/', // autre port
    'https://moi:secret@nuage03.apps.education.fr/remote.php/dav/files/x/',
    'http://127.0.0.1:8080/remote.php/dav/files/x/', // sur cet ordinateur : tests seulement
    'pas une adresse',
  ]) assert.equal(isNuageUrl(bad), false, bad);
  assert.ok(isNuageUrl('http://127.0.0.1:8080/remote.php/dav/files/x/', { allowLocal: true }));

  // Dans BCD (sans l'autorisation des tests) : refusé avant toute connexion, mot de passe jamais envoyé
  const db3 = openDb(':memory:');
  let called = 0;
  const s3 = http.createServer(createApp(db3, { lookupIsbn: async () => ({ found: false, errors: [] }), cloudFetch: async () => { called++; return new Response('', { status: 207 }); } }));
  await new Promise((ok) => s3.listen(0, '127.0.0.1', ok));
  const b3 = `http://127.0.0.1:${s3.address().port}`;
  const post = (method, p, body) => fetch(b3 + p, { method, headers: { 'Content-Type': 'application/json', cookie: c3 }, body: JSON.stringify(body) });
  let c3 = '';
  const res = await post('POST', '/api/setup', { username: 'admin', password: 'secret123', first_name: 'A', last_name: 'B' });
  c3 = res.headers.get('set-cookie').split(';')[0];
  try {
    for (const url of ['https://nuage.example.fr', davUrl]) {
      const r = await post('PUT', '/api/admin/cloud/webdav', { url, user: 'u', password: 'p' });
      assert.equal(r.status, 400);
      assert.match((await r.json()).error, /apps\.education\.fr/);
    }
    // Restauration sur un PC neuf vers un autre serveur : refusée aussi
    const r = await post('POST', '/api/admin/cloud/list', { source: 'webdav', access: { url: 'https://nuage.example.fr', user: 'u', password: 'p' } });
    assert.equal(r.status, 400);
    assert.equal(called, 0, 'aucune requête envoyée');
    // Ancienne adresse enregistrée (autre Nextcloud) : signalée et plus utilisée
    db3.prepare(`INSERT INTO settings (key, value) VALUES ('cloud_webdav_url', 'https://nuage.example.fr/remote.php/dav/files/u/')`).run();
    const st = await (await fetch(b3 + '/api/admin/cloud', { headers: { cookie: c3 } })).json();
    assert.equal(st.webdav.allowed, false);
  } finally {
    s3.close();
    db3.close();
  }
});
