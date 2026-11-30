import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb, ensureDefaults } from '../server/db.js';
import { createApp } from '../server/app.js';
import { snapshot, restoreFrom } from '../server/backup.js';

let server;
let base;
let db;
let cookie = '';

before(async () => {
  db = openDb(':memory:');
  server = http.createServer(createApp(db, {}));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  await call('POST', '/api/setup', { username: 'admin', password: 'secret123', first_name: 'Claire', last_name: 'Martin' });
});
after(() => { server.close(); db.close(); });

async function call(method, p, body) {
  const res = await fetch(base + p, { method, headers: { cookie, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const set = res.headers.get('set-cookie');
  if (set) cookie = set.split(';')[0];
  return { status: res.status, data: await res.json() };
}

const classOf = async (id) => (await call('GET', '/api/classes')).data.find((c) => c.id === id);

test('plusieurs enseignants par classe', async () => {
  const anne = (await call('POST', '/api/users', { role: 'enseignant', first_name: 'Anne', last_name: 'Bernard', username: 'anne' })).data.id;
  const paul = (await call('POST', '/api/users', { role: 'enseignant', first_name: 'Paul', last_name: 'Durand', username: 'paul' })).data.id;
  const eleve = (await call('POST', '/api/users', { role: 'eleve', first_name: 'Léa', last_name: 'Petit' })).data.id;

  // Ancien format (un seul enseignant) toujours accepté
  const ms = (await call('POST', '/api/classes', { name: 'MS', teacher_id: anne })).data.id;
  assert.deepEqual((await classOf(ms)).teacher_ids, [anne]);

  // Deux enseignants (un élève est ignoré : ce n'est pas un adulte)
  await call('PUT', `/api/classes/${ms}`, { teacher_ids: [paul, anne, eleve, anne] });
  let c = await classOf(ms);
  assert.deepEqual(c.teacher_ids, [anne, paul]);
  assert.equal(c.teacher_name, 'Anne Bernard, Paul Durand');
  assert.equal(c.teacher_id, paul); // premier coché, gardé pour les anciennes sauvegardes

  // Modifier le nom seulement ne touche pas aux enseignants
  await call('PUT', `/api/classes/${ms}`, { name: 'MS bleue' });
  assert.deepEqual((await classOf(ms)).teacher_ids, [anne, paul]);

  // Compte supprimé : il disparaît de la classe
  await call('DELETE', `/api/users/${paul}`);
  c = await classOf(ms);
  assert.deepEqual(c.teacher_ids, [anne]);

  // Aucun enseignant
  await call('PUT', `/api/classes/${ms}`, { teacher_ids: [] });
  c = await classOf(ms);
  assert.deepEqual(c.teacher_ids, []);
  assert.equal(c.teacher_id, null);
});

test('ancienne base / ancienne sauvegarde : l\'enseignant unique est repris', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bcd-ct-'));
  const file = path.join(dir, 'ancienne.sqlite');
  const old = openDb(':memory:');
  const t = Number(old.prepare(`INSERT INTO users (role, username, first_name, last_name) VALUES ('enseignant', 'zoe', 'Zoé', 'Leroy')`).run().lastInsertRowid);
  const cls = Number(old.prepare('INSERT INTO classes (name, teacher_id) VALUES (?, ?)').run('GS', t).lastInsertRowid);
  old.exec('DELETE FROM class_teachers'); // comme une base d'avant la 1.7.10
  snapshot(old, file);
  old.close();
  // Sauvegarde sans la table class_teachers (antérieure à la 1.7.10)
  const raw = openDb(file);
  raw.exec('DROP TABLE class_teachers');
  raw.close();

  const target = openDb(':memory:');
  restoreFrom(target, file);
  ensureDefaults(target);
  assert.deepEqual(target.prepare('SELECT class_id, user_id FROM class_teachers').all().map((r) => ({ ...r })), [{ class_id: cls, user_id: t }]);
  target.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
