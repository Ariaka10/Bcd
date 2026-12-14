import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { openDb } from '../server/db.js';
import { createApp } from '../server/app.js';

test('1.10.10 : données mal formées refusées proprement (400/404), jamais « Erreur interne »', async () => {
  const db = openDb(':memory:');
  const server = http.createServer(createApp(db, {}));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const call = async (method, p, raw) => {
    const res = await fetch(base + p, { method, headers: { cookie, 'Content-Type': 'application/json' }, body: raw });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, data: await res.json() };
  };
  try {
    await call('POST', '/api/setup', JSON.stringify({ username: 'admin', password: 'secret123', first_name: 'A', last_name: 'B' }));
    for (const raw of ['null', '"x"', '[]', '42']) {
      const r = await call('POST', '/api/themes', raw);
      assert.equal(r.status, 400, raw);
      assert.equal(r.data.error, 'Données invalides');
    }
    assert.equal((await call('POST', '/api/login/carte', '{}')).status, 404);
    assert.equal((await call('POST', '/api/login/eleve', '{}')).status, 404);
    await call('POST', '/api/login', JSON.stringify({ username: 'admin', password: 'secret123' }));
    assert.equal((await call('POST', '/api/reservations', '{}')).status, 404);
    assert.equal((await call('POST', '/api/themes/order', '{"ids":"x"}')).status, 200);
    assert.equal((await call('POST', '/api/users/batch', '{"ids":"x","action":"archive"}')).status < 500, true);
    assert.equal((await call('POST', '/api/lists', '{"name":"L","document_ids":"x"}')).status, 200);

    // Code-barres d'un exemplaire : la fiche du livre revient (plantait avant)
    const doc = db.prepare(`INSERT INTO documents (title) VALUES ('Matilda')`).run().lastInsertRowid;
    db.prepare(`INSERT INTO copies (document_id, barcode) VALUES (?, 'B1')`).run(doc);
    const r = await call('GET', '/api/copies/by-barcode/B1');
    assert.equal(r.status, 200);
    assert.equal(r.data.document.title, 'Matilda');
  } finally { server.close(); db.close(); }
});
