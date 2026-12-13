import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from '../server/db.js';
import { createApp } from '../server/app.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('1.10.6 : les pages portent une politique de sécurité (CSP) stricte pour les scripts', async () => {
  const db = openDb(':memory:');
  const server = http.createServer(createApp(db, {}));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const url of ['/', '/#/catalogue', '/index.html']) {
      const csp = (await fetch(base + url)).headers.get('content-security-policy');
      assert.ok(csp, `CSP absente sur ${url}`);
      const rules = Object.fromEntries(csp.split(';').map((r) => r.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));
      assert.deepEqual(rules['script-src'], ["'self'"]);
      assert.deepEqual(rules['connect-src'], ["'self'"]);
      assert.deepEqual(rules['object-src'], ["'none'"]);
      assert.deepEqual(rules['base-uri'], ["'none'"]);
    }
    const js = await fetch(base + '/js/main.js');
    assert.equal(js.headers.get('content-security-policy'), null);
    assert.equal(js.headers.get('x-content-type-options'), 'nosniff');
  } finally { server.close(); db.close(); }
});

test('1.10.6 : aucun script écrit dans le HTML (onclick=…, javascript:…), que la CSP bloquerait', () => {
  const files = [];
  const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) f.isDirectory() ? walk(path.join(d, f.name)) : files.push(path.join(d, f.name)); };
  walk(path.join(root, 'public'));
  for (const f of files.filter((x) => /\.(js|html)$/.test(x))) {
    const text = fs.readFileSync(f, 'utf8');
    assert.doesNotMatch(text, /\son[a-z]+\s*=\s*["']/i, `gestionnaire en ligne dans ${path.relative(root, f)}`);
    assert.doesNotMatch(text, /["']javascript:/i, `lien javascript: dans ${path.relative(root, f)}`);
    if (f.endsWith('.html')) assert.doesNotMatch(text, /<script(?![^>]*\ssrc=)[^>]*>/i, `script en ligne dans ${path.relative(root, f)}`);
  }
});

test('1.10.6 : disposition du menu choisie par chaque adulte, astuce montrée une seule fois', async () => {
  const db = openDb(':memory:');
  const server = http.createServer(createApp(db, {}));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const call = async (method, p, body) => {
    const res = await fetch(base + p, { method, headers: { cookie, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, data: await res.json() };
  };
  try {
    await call('POST', '/api/setup', { username: 'admin', password: 'secret123', first_name: 'Claire', last_name: 'Martin' });
    let me = (await call('GET', '/api/me')).data.user;
    assert.equal(me.layout, 'top');
    assert.equal(me.layout_tip, false, 'pas d\'astuce la première semaine');
    // Une semaine plus tard, sans choix : l'astuce apparaît, puis disparaît une fois vue.
    db.prepare(`UPDATE users SET created_at = datetime('now', '-8 days')`).run();
    assert.equal((await call('GET', '/api/me')).data.user.layout_tip, true);
    assert.equal((await call('PUT', '/api/me/preferences', { layout_tip_done: true })).status, 200);
    assert.equal((await call('GET', '/api/me')).data.user.layout_tip, false);
    // Choix du menu à gauche, retour à la barre en haut ; valeur inconnue refusée.
    assert.equal((await call('PUT', '/api/me/preferences', { layout: 'side' })).status, 200);
    assert.equal((await call('GET', '/api/me')).data.user.layout, 'side');
    assert.equal((await call('PUT', '/api/me/preferences', { layout: 'gauche' })).status, 400);
    assert.equal((await call('GET', '/api/me')).data.user.layout, 'side');
    // Le compte « Ajout de livres » peut choisir sa disposition, pas le libre-service.
    const cat = (await call('POST', '/api/users', { role: 'catalogueur', first_name: 'Julie', last_name: 'Bénévole' })).data.id;
    const eleveClass = (await call('POST', '/api/classes', { name: 'GS', level: 'GS' })).data.id;
    const kid = (await call('POST', '/api/users', { role: 'eleve', first_name: 'Tom', last_name: 'Petit', class_id: eleveClass })).data.id;
    await call('POST', '/api/logout');
    await call('POST', '/api/login/carte', { user_id: cat });
    assert.equal((await call('GET', '/api/me')).data.user.layout, 'top', 'choix propre à chaque adulte');
    assert.equal((await call('PUT', '/api/me/preferences', { layout: 'side' })).status, 200);
    assert.equal((await call('PUT', '/api/me/preferences', { self_service: true })).status, 403);
    // Élève : pas de choix de disposition.
    await call('POST', '/api/logout');
    await call('POST', '/api/login/eleve', { user_id: kid });
    assert.equal((await call('PUT', '/api/me/preferences', { layout: 'side' })).status, 403);
  } finally { server.close(); db.close(); }
});
