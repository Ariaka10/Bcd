import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { openDb } from '../server/db.js';
import { createApp } from '../server/app.js';
import { AVATARS, AVATAR_GROUPS, CODE_SYMBOLS, randomAvatar } from '../server/util.js';

let server;
let base;
let db;

before(async () => {
  db = openDb(':memory:');
  server = http.createServer(createApp(db));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); db.close(); });

function client() {
  let cookie = '';
  return async (method, p, body) => {
    const res = await fetch(base + p, { method, headers: { cookie, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, data: await res.json() };
  };
}

test('Avatars : 135, sans doublon, anciens gardés, aucun pictogramme du code secret', () => {
  assert.equal(AVATARS.length, 135);
  assert.equal(new Set(AVATARS).size, AVATARS.length);
  // Les 40 avatars des versions précédentes restent valables (des élèves les ont déjà)
  const old = ['🦊', '🐼', '🐨', '🦁', '🐯', '🐸', '🐵', '🐰', '🐻', '🐶', '🐱', '🐭', '🐹', '🐷', '🐮', '🐔', '🐧', '🐦', '🦉', '🦄',
    '🐝', '🐞', '🦋', '🐢', '🐙', '🐬', '🐳', '🦈', '🦀', '🐌', '🦒', '🦓', '🐘', '🦔', '🦕', '🦖', '🐲', '🦜', '🦩', '🐿️'];
  assert.deepEqual(AVATARS.slice(0, 40), old);
  assert.ok(AVATARS.every((a) => !CODE_SYMBOLS.includes(a)));
  assert.equal(AVATAR_GROUPS[0][0], 'Animaux');
});

test('Avatar au hasard : jamais un avatar déjà pris, les animaux d\'abord', () => {
  const animals = AVATAR_GROUPS[0][1];
  for (let i = 0; i < 200; i++) {
    const taken = animals.slice(0, 59);
    assert.equal(randomAvatar(taken), animals[59]);
  }
  // Tous les animaux pris : une autre famille
  const other = randomAvatar(animals);
  assert.ok(!animals.includes(other) && AVATARS.includes(other));
  // Tout est pris : on accepte un doublon plutôt que rien
  assert.ok(AVATARS.includes(randomAvatar(AVATARS)));
});

test('Classe de 30 : chaque élève créé ou importé a un avatar différent', async () => {
  const adm = client();
  await adm('POST', '/api/setup', { username: 'admin', password: 'secret123', first_name: 'Claire', last_name: 'Martin' });
  const cls = (await adm('POST', '/api/classes', { name: 'CP' })).data.id;
  for (let i = 0; i < 15; i++) {
    const r = await adm('POST', '/api/users', { role: 'eleve', first_name: `Élève${i}`, last_name: 'TEST', class_id: cls });
    assert.equal(r.status, 200);
  }
  const csv = ['Nom;Prénom;Classe', ...Array.from({ length: 15 }, (_, i) => `IMPORT;Enfant${i};CP`)].join('\n');
  const imp = await adm('POST', '/api/users/import', { text: csv });
  assert.equal(imp.status, 200, JSON.stringify(imp.data));
  const avatars = db.prepare('SELECT avatar FROM users WHERE class_id = ?').all(cls).map((r) => r.avatar);
  assert.equal(avatars.length, 30);
  assert.equal(new Set(avatars).size, 30);
});

test('Avatars pris : prénoms pour l\'adulte, sans nom pour l\'élève, qui ne peut pas prendre celui d\'un camarade', async () => {
  const adm = client();
  await adm('POST', '/api/login', { username: 'admin', password: 'secret123' });
  const cls = (await adm('POST', '/api/classes', { name: 'GS' })).data.id;
  const lea = (await adm('POST', '/api/users', { role: 'eleve', first_name: 'Léa', last_name: 'A', class_id: cls, avatar: '🦊' })).data.id;
  const tom = (await adm('POST', '/api/users', { role: 'eleve', first_name: 'Tom', last_name: 'B', class_id: cls, avatar: '🐼' })).data.id;

  const meta = (await adm('GET', `/api/meta/avatars?class_id=${cls}&except=${tom}`)).data;
  assert.deepEqual(meta.taken, [{ avatar: '🦊', name: 'Léa' }]);
  assert.equal(meta.groups.length, AVATAR_GROUPS.length);

  const kid = client();
  assert.equal((await kid('POST', '/api/login/eleve', { user_id: tom })).status, 200);
  const mine = (await kid('GET', '/api/meta/avatars')).data;
  assert.deepEqual(mine.taken, [{ avatar: '🦊' }]);
  const refused = await kid('PUT', '/api/me/avatar', { avatar: '🦊' });
  assert.equal(refused.status, 409);
  assert.equal((await kid('PUT', '/api/me/avatar', { avatar: '🚒' })).status, 200);
  assert.equal(db.prepare('SELECT avatar FROM users WHERE id = ?').get(tom).avatar, '🚒');
  assert.equal(db.prepare('SELECT avatar FROM users WHERE id = ?').get(lea).avatar, '🦊');
});
