import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { openDb } from '../server/db.js';
import { createApp } from '../server/app.js';
import { setFetch, lookupIsbn, resetGooglePause, googlePaused } from '../server/notice.js';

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
after(() => { server.close(); db.close(); resetGooglePause(); });

async function call(method, p, body) {
  const res = await fetch(base + p, { method, headers: { cookie, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const set = res.headers.get('set-cookie');
  if (set) cookie = set.split(';')[0];
  return { status: res.status, data: await res.json() };
}

// Noms déjà saisis dans la BCD (la liste intégrée d'auteurs et d'éditeurs jeunesse vient après, depuis la 1.8).
const suggest = async (field, q) => (await call('GET', `/api/documents/suggest?${new URLSearchParams({ field, q })}`)).data.items.filter((x) => !x.builtin);

test('suggestions : auteurs, éditeurs et collections déjà saisis', async () => {
  await call('POST', '/api/documents', { title: 'Cocotte tricote', authors: 'Beigel, Christine ; Destours, Christine', publisher: 'Didier jeunesse' });
  await call('POST', '/api/documents', { title: 'Un autre', authors: 'Beigel, Christine', publisher: 'Didier Jeunesse', series: 'Les p\'tits Didier' });
  await call('POST', '/api/documents', { title: 'Le Gruffalo', authors: 'Donaldson, Julia', publisher: 'Gallimard jeunesse' });

  // Début du nom, puis début d'un mot (prénom) ; le plus utilisé d'abord
  assert.deepEqual((await suggest('authors', 'bei')).map((x) => x.name), ['Beigel, Christine']);
  assert.equal((await suggest('authors', 'bei'))[0].count, 2);
  assert.deepEqual((await suggest('authors', 'chris')).map((x) => x.name), ['Beigel, Christine', 'Destours, Christine']);
  // Accents et majuscules ignorés ; même éditeur écrit de deux façons = un seul
  assert.deepEqual((await suggest('publisher', 'DIDIER')).map((x) => x.name), ['Didier jeunesse']);
  assert.deepEqual((await suggest('publisher', 'jeun')).map((x) => x.name), ['Didier jeunesse', 'Gallimard jeunesse']);
  assert.deepEqual((await suggest('series', 'tits')).map((x) => x.name), ['Les p\'tits Didier']);
  assert.deepEqual(await suggest('authors', 'b'), []); // au moins 2 lettres
  assert.equal((await call('GET', '/api/documents/suggest?field=password&q=ab')).status, 400);
});

test('Google Books en erreur 429 : laissé de côté, sans message d\'erreur', async () => {
  resetGooglePause();
  let googleCalls = 0;
  setFetch((url) => {
    if (url.includes('googleapis')) {
      googleCalls++;
      return Promise.resolve(new Response('{"error":"rate"}', { status: 429, headers: { 'Content-Type': 'application/json' } }));
    }
    if (url.includes('openlibrary.org/api/books')) {
      const isbn = url.match(/ISBN:(\d+)/)[1];
      return Promise.resolve(Response.json({ [`ISBN:${isbn}`]: { title: 'Cocotte tricote', authors: [{ name: 'Christine Beigel' }] } }));
    }
    return Promise.resolve(new Response('<x/>', { status: 200, headers: { 'Content-Type': 'text/xml' } }));
  });
  const r1 = await lookupIsbn('9782278091546');
  assert.equal(r1.found, true);
  assert.equal(r1.notice.title, 'Cocotte tricote');
  assert.deepEqual(r1.errors, []); // pas de « Google Books : HTTP 429 » affiché
  assert.equal(googleCalls, 1);
  assert.equal(googlePaused(), true);
  // Livre suivant : Google n'est plus interrogé pendant la pause
  await lookupIsbn('9782070548064');
  assert.equal(googleCalls, 1);
  resetGooglePause();
  setFetch((...a) => fetch(...a));
});

test('livre ancien : notice BnF trouvée par son ISBN à 10 chiffres', async () => {
  resetGooglePause();
  let query = '';
  setFetch((url) => {
    if (url.startsWith('https://catalogue.bnf.fr/api/SRU')) {
      query = decodeURIComponent(url);
      // Notice ancienne : seul l'ISBN-10 est enregistré
      return Promise.resolve(new Response(`<srw:searchRetrieveResponse><srw:record><mxc:record id="ark:/12148/cb35834561k">
        <mxc:datafield tag="200"><mxc:subfield code="a">Une étoile pour toi</mxc:subfield></mxc:datafield>
        <mxc:datafield tag="700"><mxc:subfield code="a">Gay</mxc:subfield><mxc:subfield code="b">Michel</mxc:subfield></mxc:datafield>
        </mxc:record></srw:record></srw:searchRetrieveResponse>`, { status: 200, headers: { 'Content-Type': 'text/xml' } }));
    }
    return Promise.resolve(Response.json({}));
  });
  const r = await lookupIsbn('2211040713');
  assert.equal(r.isbn, '9782211040716');
  assert.equal(r.notice.title, 'Une étoile pour toi');
  assert.match(query, /bib\.isbn all "9782211040716" or bib\.isbn all "2211040713"/);
  setFetch((...a) => fetch(...a));
});

test('recherche de notices par titre : résultats filtrés, déjà au catalogue signalé', async () => {
  setFetch((url) => {
    if (url.startsWith('https://catalogue.bnf.fr/api/SRU')) {
      const rec = (ark, title, year, isbn) => `<srw:record><mxc:record id="ark:/12148/${ark}">
        <mxc:datafield tag="010"><mxc:subfield code="a">${isbn}</mxc:subfield></mxc:datafield>
        <mxc:datafield tag="200"><mxc:subfield code="a">${title}</mxc:subfield></mxc:datafield>
        <mxc:datafield tag="214"><mxc:subfield code="c">l'École des loisirs</mxc:subfield><mxc:subfield code="d">${year}</mxc:subfield></mxc:datafield>
        <mxc:datafield tag="700"><mxc:subfield code="a">Gay</mxc:subfield><mxc:subfield code="b">Michel</mxc:subfield></mxc:datafield>
        </mxc:record></srw:record>`;
      return Promise.resolve(new Response(`<srw:searchRetrieveResponse>${rec('cbA', 'Une étoile pour toi', 1996, '2-211-04071-3')}
        ${rec('cbB', 'Une étoile pour toi', 2001, '978-2-211-06124-7')}${rec('cbC', 'Anthologie de la chanson', 1960, '')}
        </srw:searchRetrieveResponse>`, { status: 200, headers: { 'Content-Type': 'text/xml' } }));
    }
    return Promise.resolve(Response.json({ docs: [] }));
  });
  await call('POST', '/api/documents', { title: 'Une étoile pour toi', isbn: '9782211061247' });
  const r = (await call('GET', `/api/notices?${new URLSearchParams({ title: 'Une étoile pour toi', author: 'Gay, Michel' })}`)).data;
  assert.deepEqual(r.items.map((n) => n.pub_year), [1996, 2001]); // l'anthologie hors sujet est écartée
  assert.equal(r.items[0].isbn, '9782211040716'); // ISBN-10 de la notice converti
  assert.match(r.items[0].cover_url, /idArk=ark:\/12148\/cbA/);
  assert.equal(r.items[0].local, null);
  assert.ok(r.items[1].local); // déjà au catalogue
  assert.ok(r.items[0].cote);
  setFetch((...a) => fetch(...a));
});
