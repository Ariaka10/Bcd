import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { openDb } from '../server/db.js';
import { createApp } from '../server/app.js';
import { parseIssn, issnCheck, issnDigitsOf, isValidEan13 } from '../server/isbn.js';

let server;
let base;
let db;
let cookie = '';
const call = async (method, p, body) => {
  const res = await fetch(base + p, { method, headers: { cookie, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const set = res.headers.get('set-cookie');
  if (set) cookie = set.split(';')[0];
  return { status: res.status, data: await res.json() };
};

/** Code-barres de presse d'un ISSN : 977 + 7 chiffres + variante « 00 » + clé EAN. */
function pressEan(issn7) {
  const base12 = `977${issn7}00`;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(base12[i]) * (i % 2 ? 3 : 1);
  return base12 + ((10 - (sum % 10)) % 10);
}
const ISSN7 = '0335510'; // ISSN 0335-5101
const EAN = pressEan(ISSN7);

before(async () => {
  db = openDb(':memory:');
  server = http.createServer(createApp(db, {
    lookupIsbn: async () => ({ found: false, errors: [] }),
    lookupIssn: async (issn) => (issn === '0335-5101' ? { title: 'Les belles histoires', publisher: 'Bayard', source: 'bnf' } : null),
  }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  await call('POST', '/api/setup', { username: 'admin', password: 'secret123', first_name: 'Claire', last_name: 'Martin' });
});
after(() => { server.close(); db.close(); });

test('Code-barres de presse : ISSN, code additionnel, ISSN tapé', () => {
  assert.ok(isValidEan13(EAN));
  assert.equal(issnCheck('0335510'), '1');
  assert.equal(issnCheck('2434561'), 'X'); // 2434-561X
  assert.deepEqual(parseIssn(EAN), { issn: '0335-5101', digits: ISSN7, ean: EAN, addon: null });
  assert.equal(parseIssn(EAN + '07').addon, '07', 'code additionnel à 2 chiffres (numéro)');
  assert.equal(parseIssn(EAN + '12345').addon, '12345');
  assert.equal(parseIssn('0335-5101').issn, '0335-5101');
  assert.equal(parseIssn('2434-561x').issn, '2434-561X');
  assert.equal(parseIssn('0335-5102'), null, 'clé fausse');
  assert.equal(parseIssn('9782070548545'), null, 'un livre n\'est pas un magazine');
  assert.equal(issnDigitsOf(EAN), ISSN7);
  assert.equal(issnDigitsOf('03355101'), ISSN7);
  assert.equal(issnDigitsOf('9782070548545'), null);
});

test('Ajouter : un magazine scanné est reconnu (notice BnF par ISSN, puis « déjà au catalogue »)', async () => {
  let r = await call('GET', `/api/isbn/${EAN}07`);
  assert.equal(r.data.periodical, true);
  assert.equal(r.data.issn, '0335-5101');
  assert.equal(r.data.addon, '07');
  assert.equal(r.data.found, true);
  assert.equal(r.data.notice.title, 'Les belles histoires');
  assert.equal(r.data.notice.doc_type, 'periodique');
  assert.equal(r.data.notice.isbn, EAN);
  // Enregistré avec l'ISSN tapé (et non le code-barres) : le code-barres le retrouve quand même
  const doc = await call('POST', '/api/documents', { title: 'Les belles histoires', doc_type: 'periodique', isbn: '0335-5101', copies: 0 });
  r = await call('GET', `/api/isbn/${EAN}`);
  assert.equal(r.data.local.id, doc.data.id);
  // Magazine inconnu de la BnF : fiche à remplir, mais bien reconnu comme magazine
  r = await call('GET', `/api/isbn/${pressEan('1234567')}`);
  assert.equal(r.data.periodical, true);
  assert.equal(r.data.found, false);
});

test('Prêts : le code-barres d\'un magazine prête le seul numéro disponible, sinon demande lequel', async () => {
  const mag = (await call('GET', `/api/isbn/${EAN}`)).data.local;
  const kid = (await call('POST', '/api/users', { role: 'eleve', first_name: 'Léa', last_name: 'Martin' })).data.id;
  const kid2 = (await call('POST', '/api/users', { role: 'eleve', first_name: 'Tom', last_name: 'Roux' })).data.id;
  const n1 = (await call('POST', `/api/documents/${mag.id}/copies`, { issue_label: 'n° 501', issue_date: '2026-10', count: 1 })).data.barcodes[0];
  const n2 = (await call('POST', `/api/documents/${mag.id}/copies`, { issue_label: 'n° 502', issue_date: '2026-11', count: 1 })).data.barcodes[0];
  // Scan au comptoir (fiche du magazine)
  let r = await call('GET', `/api/scan?code=${EAN}`);
  assert.equal(r.data.kind, 'document');
  assert.equal(r.data.document_id, mag.id);
  // Deux numéros disponibles : il faut choisir
  r = await call('POST', '/api/loans', { user_id: kid, barcode: EAN, toggle: true });
  assert.equal(r.status, 409);
  assert.equal(r.data.code, 'pick_issue');
  assert.match(r.data.error, /n° 502 → n° \d+/);
  // Prêt par le numéro BCD, puis il n'en reste qu'un : le code-barres suffit
  r = await call('POST', '/api/loans', { user_id: kid, barcode: n2 });
  assert.equal(r.status, 200, r.data.error);
  r = await call('POST', '/api/loans', { user_id: kid2, barcode: EAN, toggle: true });
  assert.equal(r.status, 200, r.data.error);
  assert.equal(db.prepare('SELECT c.barcode FROM loans l JOIN copies c ON c.id = l.copy_id WHERE l.user_id = ? AND l.returned_at IS NULL').get(kid2).barcode, n1);
  // Retour : le code-barres du magazine rend le numéro de cet enfant
  r = await call('POST', '/api/loans', { user_id: kid, barcode: EAN, toggle: true });
  assert.equal(r.status, 200, r.data.error);
  assert.ok(r.data.returned, 'rendu');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM loans WHERE user_id = ? AND returned_at IS NULL').get(kid).n, 0);
});

test('Format .bcdx : vecteur de test de docs/format.md', async () => {
  const { deriveKey, normalizePassphrase } = await import('../server/cloud-backup.js');
  assert.equal(normalizePassphrase('ABCD-EFGH-JKMN-PQRS-TUVW'), 'abcdefghjkmnpqrstuvw');
  assert.equal(normalizePassphrase(' abcd efgh – jkmn pqrs tuvw '), 'abcdefghjkmnpqrstuvw', 'espaces et tirets typographiques ignorés');
  const key = deriveKey('ABCD-EFGH-JKMN-PQRS-TUVW', Buffer.from('000102030405060708090a0b0c0d0e0f', 'hex'));
  assert.equal(key.toString('hex'), '06796ace23173039157a473d40ebd4af08ca4ff7a71b36256f60f07257d09384');
});
