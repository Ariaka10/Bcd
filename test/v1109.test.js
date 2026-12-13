import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { openDb } from '../server/db.js';
import { createApp } from '../server/app.js';

test('1.10.9 : retards filtrés par classe, chaque enseignante limitée à ses classes', async () => {
  const db = openDb(':memory:');
  const server = http.createServer(createApp(db, {}));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const client = () => {
    let cookie = '';
    return async (method, p, body) => {
      const res = await fetch(base + p, { method, headers: { cookie, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const text = await res.text();
      let data = text;
      try { data = JSON.parse(text); } catch { /* CSV */ }
      return { status: res.status, data };
    };
  };
  try {
    const adm = client();
    await adm('POST', '/api/setup', { username: 'admin', password: 'secret123', first_name: 'Claire', last_name: 'Martin' });
    const mk = async (b) => (await adm('POST', '/api/users', b)).data.id;
    const anne = await mk({ role: 'enseignant', username: 'anne', password: 'azerty1', first_name: 'Anne', last_name: 'Bernard' });
    await mk({ role: 'enseignant', username: 'paul', password: 'azerty1', first_name: 'Paul', last_name: 'Durand' });
    const cp = (await adm('POST', '/api/classes', { name: 'CP', teacher_ids: [anne] })).data.id;
    const ce1 = (await adm('POST', '/api/classes', { name: 'CE1', teacher_ids: [anne] })).data.id;
    const cm2 = (await adm('POST', '/api/classes', { name: 'CM2' })).data.id;
    const lea = await mk({ role: 'eleve', first_name: 'Léa', last_name: 'Petit', class_id: cp });
    const tom = await mk({ role: 'eleve', first_name: 'Tom', last_name: 'Roux', class_id: ce1 });
    const zoe = await mk({ role: 'eleve', first_name: 'Zoé', last_name: 'Blanc', class_id: cm2 });

    const doc = db.prepare(`INSERT INTO documents (title) VALUES ('Matilda')`).run().lastInsertRowid;
    const lend = (who) => {
      const copy = db.prepare('INSERT INTO copies (document_id, barcode) VALUES (?, ?)').run(doc, `B${who}`).lastInsertRowid;
      db.prepare(`INSERT INTO loans (copy_id, document_id, user_id, loaned_at, due_at) VALUES (?, ?, ?, '2020-01-01T10:00:00', '2020-01-15')`).run(copy, doc, who);
    };
    for (const u of [lea, tom, zoe, anne]) lend(u);

    const names = (r) => r.data.map((l) => l.first_name).sort();
    // Admin : toute l'école, et chaque classe à la demande
    assert.deepEqual(names(await adm('GET', '/api/loans?status=overdue')), ['Anne', 'Léa', 'Tom', 'Zoé']);
    assert.deepEqual(names(await adm('GET', `/api/loans?status=overdue&class_id=${cm2}`)), ['Zoé']);

    // Anne : ses deux classes et ses propres emprunts, jamais le CM2
    const a = client();
    assert.equal((await a('POST', '/api/login', { username: 'anne', password: 'azerty1' })).status, 200);
    assert.deepEqual(names(await a('GET', '/api/loans?status=overdue')), ['Anne', 'Léa', 'Tom']);
    assert.deepEqual(names(await a('GET', `/api/loans?status=overdue&class_id=${ce1}`)), ['Tom']);
    assert.equal((await a('GET', `/api/loans?status=overdue&class_id=${cm2}`)).status, 403);
    assert.equal((await a('GET', `/api/loans/overdue.csv?class_id=${cm2}`)).status, 403);
    const csv = (await a('GET', '/api/loans/overdue.csv')).data;
    assert.match(csv, /Léa/);
    assert.doesNotMatch(csv, /Zoé/);
    // Le paramètre interne ne peut pas venir de l'adresse
    assert.deepEqual(names(await a('GET', '/api/loans?status=overdue&scope=x')), ['Anne', 'Léa', 'Tom']);

    // Paul n'a aucune classe : rien des élèves
    const p = client();
    await p('POST', '/api/login', { username: 'paul', password: 'azerty1' });
    assert.deepEqual((await p('GET', '/api/loans?status=overdue')).data, []);
    assert.equal((await p('GET', `/api/loans?status=overdue&class_id=${cp}`)).status, 403);
  } finally { server.close(); db.close(); }
});

test('1.10.9 : prêts en cours et chiffres de l\'accueil limités aux classes de l\'enseignante', async () => {
  const db = openDb(':memory:');
  const server = http.createServer(createApp(db, {}));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const client = () => {
    let cookie = '';
    return async (method, p, body) => {
      const res = await fetch(base + p, { method, headers: { cookie, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      return { status: res.status, data: await res.json() };
    };
  };
  try {
    const adm = client();
    await adm('POST', '/api/setup', { username: 'admin', password: 'secret123', first_name: 'Claire', last_name: 'Martin' });
    const mk = async (b) => (await adm('POST', '/api/users', b)).data.id;
    const anne = await mk({ role: 'enseignant', username: 'anne', password: 'azerty1', first_name: 'Anne', last_name: 'Bernard' });
    const cp = (await adm('POST', '/api/classes', { name: 'CP', teacher_ids: [anne] })).data.id;
    const cm2 = (await adm('POST', '/api/classes', { name: 'CM2' })).data.id;
    const lea = await mk({ role: 'eleve', first_name: 'Léa', last_name: 'Petit', class_id: cp });
    const zoe = await mk({ role: 'eleve', first_name: 'Zoé', last_name: 'Blanc', class_id: cm2 });
    const doc = db.prepare(`INSERT INTO documents (title) VALUES ('Matilda')`).run().lastInsertRowid;
    const lend = (who, due, cls) => {
      const copy = db.prepare('INSERT INTO copies (document_id, barcode) VALUES (?, ?)').run(doc, `B${who}-${due}-${cls ?? ''}`).lastInsertRowid;
      db.prepare(`INSERT INTO loans (copy_id, document_id, user_id, class_id, loaned_at, due_at) VALUES (?, ?, ?, ?, '2020-01-01T10:00:00', ?)`)
        .run(copy, doc, who, cls ?? null, due);
    };
    lend(lea, '2020-01-15'); lend(lea, '2999-01-01'); lend(zoe, '2020-01-15'); lend(zoe, '2999-01-01'); lend(null, '2999-01-01', cm2);

    let s = (await adm('GET', '/api/stats')).data;
    assert.equal(s.active_loans, 5);
    assert.equal(s.overdue, 2);
    assert.equal(s.scoped, false);
    assert.equal((await adm('GET', '/api/loans?status=current')).data.length, 5);

    const a = client();
    await a('POST', '/api/login', { username: 'anne', password: 'azerty1' });
    s = (await a('GET', '/api/stats')).data;
    assert.equal(s.active_loans, 2);
    assert.equal(s.overdue, 1);
    assert.equal(s.scoped, true);
    const cur = (await a('GET', '/api/loans?status=current')).data;
    assert.deepEqual(cur.map((l) => l.first_name), ['Léa', 'Léa']);
    assert.equal((await a('GET', `/api/loans?status=current&class_id=${cm2}`)).status, 403);
    // Le comptoir (sans statut) et la fiche d'une classe restent ouverts : on prête à toute l'école.
    assert.equal((await a('GET', `/api/loans?loan_class_id=${cm2}`)).data.length, 1);
    assert.equal((await a('GET', `/api/loans?q=Zoé`)).data.length, 2);
  } finally { server.close(); db.close(); }
});
