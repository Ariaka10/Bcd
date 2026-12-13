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
