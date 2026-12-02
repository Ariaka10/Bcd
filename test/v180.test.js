import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { openDb } from '../server/db.js';
import { createApp } from '../server/app.js';
import { code128Values, code128Widths, PATTERNS, cardCode } from '../public/js/barcode.js';
import { normalizeScanned, isCardCode, scanChar } from '../public/js/scanner.js';
import { signatureTitle, teacherName } from '../server/routes/diploma.js';
import { builtinLists, isbnPrefix } from '../server/authors.js';

let server;
let base;
let db;

function client() {
  let cookie = '';
  const call = async (method, p, body) => {
    const res = await fetch(base + p, { method, headers: { cookie, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, data: await res.json() };
  };
  return { get: (p) => call('GET', p), post: (p, b) => call('POST', p, b), put: (p, b) => call('PUT', p, b), del: (p) => call('DELETE', p) };
}
const adm = client();

before(async () => {
  db = openDb(':memory:');
  server = http.createServer(createApp(db, { lookupIsbn: async () => ({ found: false, errors: [] }) }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  await adm.post('/api/setup', { username: 'admin', password: 'secret123', first_name: 'Claire', last_name: 'Martin' });
});
after(() => { server.close(); db.close(); });

test('Code 128 : table complète et clé de contrôle', () => {
  assert.equal(PATTERNS.length, 107);
  PATTERNS.forEach((p, i) => {
    const w = [...p].map(Number);
    assert.equal(w.reduce((a, b) => a + b), i === 106 ? 13 : 11, `symbole ${i}`);
    if (i < 106) assert.equal(w.filter((_, j) => j % 2 === 0).reduce((a, b) => a + b) % 2, 0, `barres paires ${i}`);
  });
  assert.equal(new Set(PATTERNS).size, 107);
  // Départ B (104), « 1 » « 2 » (17, 18), clé (104 + 17 + 36) % 103 = 54, fin (106)
  assert.deepEqual(code128Values('12'), [104, 17, 18, 54, 106]);
  // Somme des largeurs : 11 par symbole + 13 pour la fin
  assert.equal(code128Widths('E00042').reduce((a, b) => a + b), 11 * 8 + 13);
  assert.equal(cardCode(42), 'E00042');
});

test('douchette en clavier américain sur un PC français', () => {
  assert.equal(normalizeScanned('&é"'), '123');
  assert.equal(normalizeScanned('Eàààç&'), 'E00091');
  assert.equal(normalizeScanned('978-2-211-04071-6'), '978-2-211-04071-6'); // tirets d'un ISBN tapé : inchangé
  assert.equal(normalizeScanned('loup'), 'loup');
  assert.ok(isCardCode('e00042'));
  assert.ok(!isCardCode('E42'));
  assert.equal(scanChar({ code: 'Digit7', key: 'è' }), '7');
  assert.equal(scanChar({ code: 'KeyE', key: 'E' }), 'E');
});

let cls;
let kid;
let kid2;
let teacher;
let gruffalo;
let etoile;

test('lecture : carte, exemplaire, ISBN', async () => {
  cls = (await adm.post('/api/classes', { name: 'GS' })).data.id;
  kid = (await adm.post('/api/users', { role: 'eleve', first_name: 'Léa', last_name: 'Petit', class_id: cls })).data.id;
  kid2 = (await adm.post('/api/users', { role: 'eleve', first_name: 'Tom', last_name: 'Roux', class_id: cls })).data.id;
  gruffalo = (await adm.post('/api/documents', { title: 'Gruffalo', doc_type: 'album', isbn: '9782070548545', publisher: 'Gallimard jeunesse', copies: 2 })).data;
  etoile = (await adm.post('/api/documents', { title: 'Une étoile pour toi', doc_type: 'album', isbn: '9782211040716', publisher: "L'École des loisirs", copies: 1 })).data;

  let r = await adm.get('/api/scan?code=' + cardCode(kid));
  assert.equal(r.data.kind, 'user');
  assert.equal(r.data.user.first_name, 'Léa');
  r = await adm.get('/api/scan?code=' + gruffalo.barcodes[1]);
  assert.equal(r.data.kind, 'copy');
  assert.equal(r.data.document_id, gruffalo.id);
  r = await adm.get('/api/scan?code=2211040713'); // ISBN-10 du même livre
  assert.equal(r.data.kind, 'document');
  assert.equal(r.data.document_id, etoile.id);
  r = await adm.get('/api/scan?code=9782278091546');
  assert.deepEqual(r.data, { kind: 'isbn', isbn: '9782278091546' });
  assert.equal((await adm.get('/api/scan?code=E99999')).status, 404);
  assert.equal((await adm.get('/api/scan?code=zzz')).status, 404);
});

test('comptoir : le livre que l\'élève a déjà est rendu', async () => {
  let r = await adm.post('/api/loans', { user_id: kid, barcode: '9782211040716', toggle: true });
  assert.equal(r.status, 200);
  assert.ok(r.data.due_at);
  r = await adm.post('/api/loans', { user_id: kid, barcode: '9782211040716', toggle: true });
  assert.equal(r.data.returned.title, 'Une étoile pour toi');
  // Sans « toggle », comportement habituel
  await adm.post('/api/loans', { user_id: kid, barcode: etoile.barcodes[0] });
  r = await adm.post('/api/loans', { user_id: kid, barcode: etoile.barcodes[0] });
  assert.equal(r.status, 409);
  await adm.post('/api/loans/return', { barcode: etoile.barcodes[0] });
});

test('libre-service : activé par l\'enseignante pour sa classe', async () => {
  // Classe pas encore en libre-service
  let r = await adm.post('/api/self/identify', { code: cardCode(kid) });
  assert.equal(r.status, 403);
  assert.match(r.data.error, /demande à la maîtresse ou au maître/);

  teacher = (await adm.post('/api/users', { role: 'enseignant', first_name: 'Anne', last_name: 'Bernard', username: 'anne', password: 'anne1234' })).data.id;
  await adm.put(`/api/classes/${cls}`, { teacher_ids: [teacher] });
  const anne = client();
  assert.equal((await anne.post('/api/login', { username: 'anne', password: 'anne1234' })).status, 200);
  assert.equal((await anne.put('/api/me/preferences', { self_service: true, sex: 'F' })).status, 200);
  const me = (await anne.get('/api/me')).data.user;
  assert.equal(me.self_service, true);
  assert.equal(me.sex, 'F');

  r = await anne.get('/api/self/classes');
  assert.deepEqual(r.data.map((c) => c.name), ['GS']);
  assert.equal(r.data[0].students.length, 2);

  // Carte, puis livre : prêté ; le même livre : rendu
  r = await anne.post('/api/self/identify', { code: cardCode(kid) });
  assert.equal(r.data.user.first_name, 'Léa');
  r = await anne.post('/api/self/book', { user_id: kid, barcode: '9782070548545' });
  assert.equal(r.data.action, 'loan');
  assert.equal(r.data.loans.length, 1);
  r = await anne.post('/api/self/book', { user_id: kid, barcode: '9782070548545' });
  assert.equal(r.data.action, 'return');
  assert.equal(r.data.document_id, gruffalo.id);
  assert.equal(r.data.loans.length, 0);

  // Messages pour les enfants, avec « la maîtresse »
  await anne.post('/api/self/book', { user_id: kid, barcode: gruffalo.barcodes[0] });
  await anne.post('/api/self/book', { user_id: kid, barcode: gruffalo.barcodes[1] });
  r = await anne.post('/api/self/book', { user_id: kid, barcode: etoile.barcodes[0] });
  assert.equal(r.status, 409);
  assert.equal(r.data.error, 'Tu as déjà tous tes livres. Rapporte d\'abord un livre.');
  r = await anne.post('/api/self/book', { user_id: kid2, barcode: gruffalo.barcodes[0] });
  assert.match(r.data.error, /déjà emprunté\. Montre-le à la maîtresse\.$/);
  r = await anne.post('/api/self/book', { user_id: kid2, barcode: '123456' });
  assert.match(r.data.error, /Je ne connais pas ce livre/);

  // Retour sans carte, puis avis
  r = await anne.post('/api/self/return', { barcode: gruffalo.barcodes[0] });
  assert.equal(r.data.first_name, 'Léa');
  assert.equal(r.data.document_id, gruffalo.id);
  assert.equal((await anne.post('/api/self/review', { user_id: kid, document_id: gruffalo.id, rating: 3 })).status, 200);
  assert.equal((await anne.post('/api/self/review', { user_id: kid2, document_id: gruffalo.id, rating: 3 })).status, 404);
  r = await anne.post('/api/self/return', { barcode: gruffalo.barcodes[0] });
  assert.match(r.data.error, /n'était pas emprunté/);

  // Un élève d'une autre classe
  const other = (await adm.post('/api/classes', { name: 'PS' })).data.id;
  const max = (await adm.post('/api/users', { role: 'eleve', first_name: 'Max', last_name: 'Lune', class_id: other })).data.id;
  r = await anne.post('/api/self/identify', { user_id: max });
  assert.equal(r.status, 403);

  // Fermeture : mot de passe d'un adulte
  assert.equal((await anne.post('/api/self/unlock', { password: 'faux' })).status, 403);
  assert.equal((await anne.post('/api/self/unlock', { password: 'secret123' })).status, 200);
  assert.equal((await anne.post('/api/self/unlock', { password: 'anne1234' })).status, 200);

  // Un élève ne peut pas utiliser le libre-service à la place d'un adulte
  const eleveSession = client();
  assert.equal((await eleveSession.post('/api/login/eleve', { user_id: kid })).status, 200);
  assert.equal((await eleveSession.post('/api/self/book', { user_id: kid, barcode: '9782211040716' })).status, 403);
  assert.notEqual((await eleveSession.post('/api/self/book', { user_id: kid, barcode: '9782211040716' })).status, 200);
});

test('diplôme du petit lecteur', async () => {
  const r = await adm.get(`/api/diplomas?user_id=${kid}`);
  const d = r.data.diplomas[0];
  assert.equal(d.student.first_name, 'Léa');
  assert.equal(d.count, 2); // Gruffalo et Une étoile pour toi (plusieurs prêts du même livre = un livre)
  assert.equal(d.books[0].title, 'Gruffalo'); // adoré : en premier
  assert.equal(d.books[0].rating, 3);
  assert.equal(d.favorite.title, 'Gruffalo');
  assert.equal(d.signature, 'La maîtresse');
  assert.deepEqual(d.teachers, ['Mme Bernard']);
  assert.equal(d.teacher_sex_missing, false);
  assert.match(r.data.school_year, /^\d{4}-\d{4}$/);

  const all = await adm.get(`/api/diplomas?class_id=${cls}`);
  assert.deepEqual(all.data.diplomas.map((x) => x.student.first_name), ['Léa', 'Tom']);
  assert.equal(all.data.diplomas[1].count, 0);
  assert.equal((await adm.get('/api/diplomas')).status, 400);
});

test('maître ou maîtresse', () => {
  assert.equal(signatureTitle([{ sex: 'F' }]), 'La maîtresse');
  assert.equal(signatureTitle([{ sex: 'M' }]), 'Le maître');
  assert.equal(signatureTitle([{ sex: 'F' }, { sex: 'F' }]), 'Les maîtresses');
  assert.equal(signatureTitle([{ sex: 'M' }, { sex: 'M' }]), 'Les maîtres');
  assert.equal(signatureTitle([{ sex: 'F' }, { sex: 'M' }]), 'La maîtresse et le maître');
  assert.equal(signatureTitle([{ sex: null }]), 'La maîtresse ou le maître');
  assert.equal(signatureTitle([]), 'La maîtresse ou le maître');
  assert.equal(teacherName({ sex: 'M', first_name: 'Paul', last_name: 'Petit' }), 'M. Petit');
  assert.equal(teacherName({ sex: null, first_name: 'Paul', last_name: 'Petit' }), 'Paul Petit');
});

test('éditeur deviné d\'après l\'ISBN, et liste intégrée', async () => {
  assert.equal(isbnPrefix('9782211040716'), '978-2-211');
  // Un livre de la BCD avec le même début d'ISBN : son éditeur (orthographe de l'école)
  let r = await adm.get('/api/documents/publisher-guess?isbn=9782211063159');
  assert.deepEqual(r.data.guess, { publisher: "L'École des loisirs", prefix: '978-2-211', source: 'bcd' });
  r = await adm.get('/api/documents/publisher-guess?isbn=abc');
  assert.equal(r.data.guess, null);

  const lists = builtinLists();
  assert.ok(lists.authors.length >= 800, `${lists.authors.length} auteurs`);
  assert.ok(lists.publishers.length >= 50);
  assert.ok(lists.prefixes['978-2-278'], 'Didier jeunesse');
  r = await adm.get('/api/documents/publisher-guess?isbn=9782278091546');
  assert.equal(r.data.guess.source, 'liste');
  assert.match(r.data.guess.publisher, /Didier/);

  // Propositions : la BCD d'abord, puis la liste intégrée (sans doublon)
  await adm.post('/api/documents', { title: 'C\'est moi le plus fort', doc_type: 'album', authors: 'Ramos, Mario' });
  r = await adm.get('/api/documents/suggest?field=authors&q=ram');
  assert.equal(r.data.items[0].name, 'Ramos, Mario');
  assert.equal(r.data.items[0].count, 1);
  assert.ok(r.data.items.slice(1).every((x) => x.builtin && x.name !== 'Ramos, Mario'));
  assert.ok(r.data.items.length > 1);
  r = await adm.get('/api/documents/suggest?field=publisher&q=didier');
  assert.ok(r.data.items.some((x) => x.builtin && /Didier/.test(x.name)));
  r = await adm.get('/api/documents/suggest?field=series&q=ram');
  assert.ok(r.data.items.every((x) => !x.builtin));
});

test('étiquettes des livres : aujourd\'hui, depuis une date, plage, sélection, jamais imprimées', async () => {
  const before = (await adm.get('/api/labels?mode=today')).data;
  assert.ok(before.today.n >= 3);
  const doc = (await adm.post('/api/documents', { title: 'Plouf !', doc_type: 'album', copies: 3 })).data;
  const nums = doc.barcodes.map(Number);
  let r = await adm.get('/api/labels?mode=today');
  assert.equal(r.data.today.n, before.today.n + 3);
  assert.equal(r.data.today.last, Math.max(...nums));
  // Ordre numérique : 2 avant 10
  const order = r.data.items.map((c) => Number(c.barcode));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));

  r = await adm.get(`/api/labels?mode=range&from=${nums[0]}&to=${nums[2]}`);
  assert.deepEqual(r.data.items.map((c) => c.barcode), doc.barcodes);
  assert.equal(r.data.items[0].title, 'Plouf !');
  r = await adm.get(`/api/labels?mode=selection&ids=${doc.id}`);
  assert.equal(r.data.items.length, 3);
  r = await adm.get(`/api/labels?mode=since&since=${new Date().toLocaleDateString('sv-SE')}`);
  assert.equal(r.data.items.length, before.today.n + 3);
  assert.equal((await adm.get('/api/labels?mode=since&since=hier')).status, 400);
  assert.equal((await adm.get('/api/labels?mode=range&from=9&to=2')).status, 400);

  // Imprimées : écartées avec « jamais imprimées »
  const first = r.data.items.slice(0, 2).map((c) => c.copy_id);
  assert.equal((await adm.post('/api/labels/printed', { copy_ids: first })).data.updated, 2);
  r = await adm.get('/api/labels?mode=today&unprinted=1');
  assert.equal(r.data.items.length, before.today.n + 1);
  assert.ok(r.data.items.every((c) => !first.includes(c.copy_id)));
});

test('étiquettes : géométrie des planches', async () => {
  const { geometry, overflow, PRESETS } = await import('../public/js/label-sheet.js');
  const bleed = geometry({ ...PRESETS['3x8'], bleed: true });
  assert.equal(bleed.w, 70);
  assert.equal(bleed.h, 297 / 8);
  assert.equal(bleed.top, 0);
  for (const [k, p] of Object.entries(PRESETS)) assert.equal(overflow(geometry({ ...p, bleed: false })), null, k);
  assert.match(overflow(geometry({ ...PRESETS['3x8'], w: 75, bleed: false })), /Trop large/);
  assert.match(overflow(geometry({ ...PRESETS['3x8'], rows: 9, bleed: false })), /Trop haut/);
});
