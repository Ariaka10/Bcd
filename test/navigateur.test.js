import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { openDb } from '../server/db.js';
import { createApp } from '../server/app.js';

async function serve(opts) {
  const db = openDb(':memory:');
  const server = http.createServer(createApp(db, opts));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { base, close: () => { server.close(); db.close(); } };
}

test('Mode navigateur : signalé à la page, « Fermer BCD » arrête l\'application', async () => {
  let quits = 0;
  const s = await serve({ browserMode: true, quitApp: () => { quits++; return { ok: true, cloud: false }; } });
  try {
    assert.equal((await (await fetch(s.base + '/api/public/info')).json()).browser_mode, true);
    const r = await fetch(s.base + '/api/app/quit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { ok: true, cloud: false });
    assert.equal(quits, 1);
    // Une autre page web ouverte sur l'ordinateur ne peut pas fermer BCD
    const other = await fetch(s.base + '/api/app/quit', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://exemple.fr' }, body: '{}' });
    assert.equal(other.status, 403);
    assert.equal(quits, 1);
  } finally { s.close(); }
});

test('Fenêtre habituelle ou serveur seul : pas de bouton « Fermer BCD »', async () => {
  const s = await serve({});
  try {
    assert.equal((await (await fetch(s.base + '/api/public/info')).json()).browser_mode, false);
    const r = await fetch(s.base + '/api/app/quit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(r.status, 400);
  } finally { s.close(); }
});
