import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../server/db.js';
import { createApp } from '../server/app.js';
import { autoBackup } from '../server/backup.js';
import { simpleName } from '../server/routes/selfservice.js';

let server;
let base;
let db;
const kioskCalls = [];

function client() {
  let cookie = '';
  const call = async (method, p, body, headers = {}) => {
    const res = await fetch(base + p, {
      method, headers: { cookie, 'Content-Type': 'application/json', ...headers }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
  return { call, get: (p) => call('GET', p), post: (p, b) => call('POST', p, b ?? {}) };
}
const adm = client();

before(async () => {
  db = openDb(':memory:');
  server = http.createServer(createApp(db, { lookupIsbn: async () => ({ found: false, errors: [] }), onKiosk: (on, o) => kioskCalls.push([on, o.quit]) }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  await adm.post('/api/setup', { username: 'admin', password: 'secret123', first_name: 'Claire', last_name: 'Martin' });
  db.prepare(`INSERT INTO users (role, username, first_name, last_name) VALUES ('enseignant', 'elodie', 'Élodie', 'Durand')`).run();
  db.prepare(`INSERT INTO users (role, username, first_name, last_name) VALUES ('catalogueur', 'paul', 'Paul', 'Petit')`).run();
});
after(() => { server.close(); db.close(); });

test('Libre-service : fermeture avec le prénom d\'un adulte, fenêtre Windows prévenue', async () => {
  assert.equal(simpleName(' Marie-Anne '), 'marieanne');
  assert.equal(simpleName('ÉLODIE'), 'elodie');

  assert.equal((await adm.post('/api/self/kiosk', { on: true })).status, 200);
  assert.equal((await adm.post('/api/self/unlock', { first_name: 'elodie' })).status, 200);
  assert.equal((await adm.post('/api/self/unlock', { first_name: ' ÉLODIE ' })).status, 200);
  assert.equal((await adm.post('/api/self/unlock', { first_name: 'claire' })).status, 200);
  assert.equal((await adm.post('/api/self/unlock', { first_name: 'secret123' })).status, 200, 'le mot de passe marche toujours');
  const bad = await adm.post('/api/self/unlock', { first_name: 'Lou' });
  assert.equal(bad.status, 403, '403 et pas 401 : la page ne repart pas à l\'écran de connexion');
  assert.match(bad.data.error, /prénom/);
  assert.equal((await adm.post('/api/self/unlock', { first_name: 'Paul' })).status, 403, 'bénévole « Ajout de livres » : non');
  assert.equal((await adm.post('/api/self/unlock', { first_name: '' })).status, 403);
  assert.equal((await adm.post('/api/self/kiosk', { on: false, quit: true })).status, 200);
  assert.deepEqual(kioskCalls, [[true, false], [false, true]]);
  // Sans session : refusé
  assert.equal((await client().post('/api/self/kiosk', { on: false })).status, 401);
});

test('Une autre page web ne peut pas agir sur BCD (Origin, text/plain)', async () => {
  const evil = await adm.call('POST', '/api/self/kiosk', { on: false }, { Origin: 'https://site-malveillant.example' });
  assert.equal(evil.status, 403);
  const plain = await adm.call('POST', '/api/self/kiosk', '{"on":false}', { 'Content-Type': 'text/plain' });
  assert.equal(plain.status, 415);
  const form = await adm.call('POST', '/api/login', 'username=admin&password=secret123', { 'Content-Type': 'application/x-www-form-urlencoded' });
  assert.equal(form.status, 415);
  // BCD elle-même : même origine acceptée, POST sans corps accepté
  assert.equal((await adm.call('POST', '/api/self/kiosk', { on: false }, { Origin: base })).status, 200);
  assert.equal((await adm.call('POST', '/api/logout', undefined, { 'Content-Type': '' })).status, 200);
  // Lecture : pas concernée
  assert.equal((await adm.call('GET', '/api/public/info', undefined, { Origin: 'https://ailleurs.example' })).status, 200);
});

test('Sauvegarde : restes « .part » d\'une sauvegarde interrompue nettoyés', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bcd-part-'));
  const d = openDb(path.join(dir, 'bcd.sqlite'));
  try {
    const target = path.join(dir, 'Sauvegardes', '1 - À la fermeture');
    fs.mkdirSync(target, { recursive: true });
    const old = path.join(target, '2026-11-30 16h00.bcdl.part');
    const fresh = path.join(target, '2026-12-02 10h00.bcdl.part');
    fs.writeFileSync(old, 'coupure');
    fs.writeFileSync(fresh, 'en cours');
    fs.utimesSync(old, new Date(Date.now() - 2 * 3600_000), new Date(Date.now() - 2 * 3600_000));
    const file = autoBackup(d, path.join(dir, 'Sauvegardes'), { prefix: 'bcd-auto' });
    assert.ok(fs.existsSync(file));
    assert.ok(!fs.existsSync(old), 'vieux reste supprimé');
    assert.ok(fs.existsSync(fresh), 'une sauvegarde en cours n\'est pas touchée');
  } finally {
    d.close();
  }
});
