import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { openDb } from '../server/db.js';
import { createApp } from '../server/app.js';
import { autoBackup, restoreFrom, checkBackup, writeBackup, copyToExtraDir, snapshot, packFile } from '../server/backup.js';
import { storeCover } from '../server/covers.js';
import { STORE_FOLDER, syncStore, listPacks, coverKey, keyIdOf } from '../server/cover-store.js';
import { memorySecrets } from '../server/cloud-backup.js';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bcd-v1100-'));
let n = 0;
const fresh = (label) => fs.mkdtempSync(path.join(root, `${label}-${n++}-`));

/** Base avec `count` livres et une couverture « JPEG » aléatoire (peu compressible) par livre. */
function library(dir, count, { source = 'internet', size = 30 * 1024 } = {}) {
  const db = openDb(path.join(dir, 'bcd.sqlite'));
  const ins = db.prepare('INSERT INTO documents (title, isbn) VALUES (?, ?)');
  const images = new Map();
  for (let i = 0; i < count; i++) {
    const id = Number(ins.run(`Livre ${i}`, `978000000${String(i).padStart(4, '0')}`).lastInsertRowid);
    const data = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), crypto.randomBytes(size)]);
    storeCover(db, id, { mime: 'image/jpeg', data, source });
    images.set(id, data);
  }
  return { db, images };
}

const coverOf = (db, id) => Buffer.from(db.prepare('SELECT data FROM covers WHERE document_id = ?').get(id)?.data ?? []);
const latest = (dir) => {
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.bcdl'));
  return path.join(dir, files.sort().at(-1));
};

test('Sauvegarde sans images : la réserve chiffrée garde les couvertures une seule fois', () => {
  const dir = fresh('reserve');
  const { db, images } = library(dir, 40);
  const backups = path.join(dir, 'Sauvegardes');
  try {
    const full = writeBackup(db, path.join(dir, 'complete.bcdl'));
    const file = autoBackup(db, backups, { keep: 15 });
    // La sauvegarde ne contient plus les images : bien plus légère que la sauvegarde complète
    assert.ok(fs.statSync(file).size < fs.statSync(full).size / 5, `${fs.statSync(file).size} vs ${fs.statSync(full).size}`);
    const store = path.join(backups, STORE_FOLDER);
    const packs = listPacks(store, coverKey(db));
    assert.equal(packs.length, 1);
    assert.equal(packs[0].entries.length, 40);
    assert.match(packs[0].name, new RegExp(`^lot-${keyIdOf(coverKey(db)).toString('hex')}-`));

    // Chiffrée : aucune image n'apparaît en clair dans la réserve
    const raw = fs.readFileSync(packs[0].file);
    assert.equal(raw.subarray(0, 4).toString('latin1'), 'BCDC');
    for (const data of [...images.values()].slice(0, 5)) assert.equal(raw.indexOf(data.subarray(4, 64)), -1);
    // … et la clé n'y est pas
    assert.equal(raw.indexOf(coverKey(db)), -1);

    // Vérification : toutes les images sont dans la réserve
    const check = checkBackup(file, { coverStores: [store] });
    assert.equal(check.ok, true, check.error);
    assert.deepEqual(check.covers, { total: 40, light: 40, missing: 0 });
    assert.deepEqual(checkBackup(file).covers, { total: 40, light: 40, missing: 40 });

    // Deuxième sauvegarde : rien de nouveau à ranger
    autoBackup(db, backups, { keep: 15 });
    assert.equal(listPacks(store, coverKey(db)).length, 1);
    // Une nouvelle couverture : un petit lot de plus, avec seulement elle
    const id = Number(db.prepare('INSERT INTO documents (title) VALUES (?)').run('Nouveau').lastInsertRowid);
    storeCover(db, id, { mime: 'image/png', data: crypto.randomBytes(5000), source: 'manuel' });
    autoBackup(db, backups, { keep: 15 });
    const after = listPacks(store, coverKey(db));
    assert.equal(after.length, 2);
    assert.deepEqual(after.map((p) => p.entries.length).sort((a, b) => a - b), [1, 40]);

  } finally {
    db.close();
  }
});

test('Restauration sur un ordinateur neuf : les images reviennent de la réserve, à l\'identique', () => {
  const dir = fresh('neuf');
  const { db, images } = library(dir, 25);
  const backups = path.join(dir, 'Sauvegardes');
  const file = autoBackup(db, backups, { keep: 15 });
  db.close();

  const other = fresh('pc2');
  const db2 = openDb(path.join(other, 'bcd.sqlite'));
  try {
    // Le nouvel ordinateur a sa propre clé ; celle de la sauvegarde la remplace
    const before = coverKey(db2);
    const info = restoreFrom(db2, file, { safetyDir: path.join(other, 'Sauvegardes'), coverStores: [path.join(backups, STORE_FOLDER)] });
    assert.deepEqual(info.covers, { light: 25, restored: 25, refetch: 0, lost: 0 });
    for (const [id, data] of images) assert.ok(coverOf(db2, id).equals(data), `couverture ${id}`);
    assert.ok(!coverKey(db2).equals(before));
    // Les sauvegardes suivantes de ce PC continuent avec la même clé : sa réserve se remplit
    autoBackup(db2, path.join(other, 'Sauvegardes'), { keep: 15 });
    assert.equal(listPacks(path.join(other, 'Sauvegardes', STORE_FOLDER), coverKey(db2))[0].entries.length, 25);
  } finally {
    db2.close();
  }
});

test('Réserve absente : couvertures d\'Internet recherchées à nouveau, photos perdues, le reste intact', () => {
  const dir = fresh('sans');
  const { db } = library(dir, 6);
  const id = Number(db.prepare('INSERT INTO documents (title) VALUES (?)').run('Photo').lastInsertRowid);
  storeCover(db, id, { mime: 'image/jpeg', data: crypto.randomBytes(4000), source: 'manuel' });
  const backups = path.join(dir, 'Sauvegardes');
  const file = autoBackup(db, backups, { keep: 15 });
  fs.rmSync(path.join(backups, STORE_FOLDER), { recursive: true });
  db.exec('DELETE FROM documents');
  try {
    const info = restoreFrom(db, file);
    assert.deepEqual(info.covers, { light: 7, restored: 0, refetch: 6, lost: 1 });
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM documents').get().n, 7);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM covers').get().n, 0);
    // Prêts à être cherchés de nouveau
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM documents WHERE cover_url IS NULL AND cover_tried_at IS NULL').get().n, 7);
  } finally {
    db.close();
  }
});

test('Lot abîmé ou modifié : l\'image touchée est ignorée, les autres sont reprises', () => {
  const dir = fresh('abime');
  const { db } = library(dir, 5);
  const backups = path.join(dir, 'Sauvegardes');
  const file = autoBackup(db, backups, { keep: 15 });
  const [pack] = listPacks(path.join(backups, STORE_FOLDER), coverKey(db));
  const raw = fs.readFileSync(pack.file);
  raw[pack.entries[2].offset + 100] ^= 0xff; // un octet changé dans la 3e image
  fs.writeFileSync(pack.file, raw);
  try {
    const info = restoreFrom(db, file, { coverStores: [path.join(backups, STORE_FOLDER)] });
    assert.equal(info.covers.restored, 4);
    assert.equal(info.covers.refetch, 1);
  } finally {
    db.close();
  }
});

test('Clé USB : la réserve y est recopiée ; restauration depuis la clé seule', () => {
  const dir = fresh('usb');
  const { db, images } = library(dir, 12);
  const backups = path.join(dir, 'Sauvegardes');
  const usb = path.join(dir, 'E', 'BCD-sauvegardes');
  fs.mkdirSync(usb, { recursive: true });
  try {
    copyToExtraDir(db, usb, { backupDir: backups });
    const onKey = path.join(usb, STORE_FOLDER);
    assert.deepEqual(fs.readdirSync(onKey), fs.readdirSync(path.join(backups, STORE_FOLDER)));
    const file = latest(usb);

    const db2 = openDb(':memory:');
    try {
      const info = restoreFrom(db2, file, { coverStores: [onKey] });
      assert.equal(info.covers.restored, 12);
      for (const [id, data] of images) assert.ok(coverOf(db2, id).equals(data));
    } finally {
      db2.close();
    }
  } finally {
    db.close();
  }
});

test('Ménage de la réserve : images plus utilisées gardées 6 mois, puis retirées ; petits lots regroupés', () => {
  const dir = fresh('menage');
  const { db } = library(dir, 20, { size: 20 * 1024 });
  const store = path.join(dir, STORE_FOLDER);
  try {
    syncStore(db, store);
    // 15 livres supprimés : leurs images restent (anciennes sauvegardes)
    db.exec('DELETE FROM documents WHERE id <= 15');
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM cover_history').get().n, 15);
    syncStore(db, store);
    assert.equal(listPacks(store, coverKey(db)).flatMap((p) => p.entries).length, 20);
    // 7 mois plus tard : retirées
    db.exec(`UPDATE cover_history SET gone_at = datetime('now', '-7 months')`);
    syncStore(db, store);
    const packs = listPacks(store, coverKey(db));
    assert.equal(packs.flatMap((p) => p.entries).length, 5);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM cover_history').get().n, 0);

    // Beaucoup de petits lots (un par jour avec une nouvelle couverture) : regroupés
    for (let i = 0; i < 14; i++) {
      const id = Number(db.prepare('INSERT INTO documents (title) VALUES (?)').run(`Jour ${i}`).lastInsertRowid);
      storeCover(db, id, { mime: 'image/jpeg', data: crypto.randomBytes(3000), source: 'internet' });
      syncStore(db, store);
    }
    const merged = listPacks(store, coverKey(db));
    assert.ok(merged.length <= 12, `${merged.length} lots`);
    assert.equal(new Set(merged.flatMap((p) => p.entries.map((e) => e.hash))).size, 19);
    // Rien de perdu : restauration complète depuis la réserve regroupée
    const file = writeBackup(db, path.join(dir, 'x.bcdl'), { coverStore: store });
    const db2 = openDb(':memory:');
    try {
      assert.equal(restoreFrom(db2, file, { coverStores: [store] }).covers.restored, 19);
    } finally {
      db2.close();
    }
  } finally {
    db.close();
  }
});

test('Anciennes sauvegardes (images comprises) : toujours restaurées telles quelles', () => {
  const dir = fresh('ancienne');
  const { db, images } = library(dir, 4);
  // Comme une sauvegarde 1.9 : la base entière
  const raw = snapshot(db, path.join(dir, 'raw.sqlite'));
  db.exec('DROP TABLE cover_key; DROP TABLE cover_history');
  const old = packFile(raw, path.join(dir, 'ancienne.bcdl'));
  db.close();
  const db2 = openDb(':memory:');
  try {
    const info = restoreFrom(db2, old);
    assert.deepEqual(info.covers, { light: 0, restored: 0, refetch: 0, lost: 0 });
    for (const [id, data] of images) assert.ok(coverOf(db2, id).equals(data));
    // Une nouvelle clé est créée au besoin
    assert.equal(coverKey(db2).length, 32);
  } finally {
    db2.close();
  }
});

/* ---------- Nuage : lots de couvertures dans BCD-sauvegardes/Couvertures ---------- */

const files = new Map();
const folders = new Set(['/remote.php/dav/files/prof/']);
const dav = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (req.method === 'MKCOL') {
      if (folders.has(p)) { res.writeHead(405); res.end(); return; }
      if (!folders.has(p.replace(/[^/]+\/$/, ''))) { res.writeHead(409); res.end(); return; }
      folders.add(p); res.writeHead(201); res.end(); return;
    }
    if (req.method === 'PROPFIND') {
      if (!folders.has(p)) { res.writeHead(404); res.end(); return; }
      const inside = [...files.entries()].filter(([f]) => f.startsWith(p) && !f.slice(p.length).includes('/'));
      const resp = (href, size) => `<d:response><d:href>${href}</d:href><d:propstat><d:prop>${size != null ? `<d:getcontentlength>${size}</d:getcontentlength>` : ''}</d:prop></d:propstat></d:response>`;
      res.writeHead(207, { 'Content-Type': 'application/xml' });
      res.end(`<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">${resp(encodeURI(p))}${req.headers.depth === '1' ? inside.map(([f, v]) => resp(encodeURI(f), v.length)).join('') : ''}</d:multistatus>`);
      return;
    }
    if (req.method === 'PUT') { files.set(p, Buffer.concat(chunks)); res.writeHead(201); res.end(); return; }
    if (req.method === 'GET') { const f = files.get(p); res.writeHead(f ? 200 : 404); res.end(f); return; }
    if (req.method === 'DELETE') { files.delete(p); res.writeHead(204); res.end(); return; }
    res.writeHead(400); res.end();
  });
});
let davUrl;
before(async () => {
  await new Promise((r) => dav.listen(0, '127.0.0.1', r));
  davUrl = `http://127.0.0.1:${dav.address().port}/remote.php/dav/files/prof/`;
});
after(() => dav.close());

test('Nuage : seules les nouvelles images partent ; restauration sur un PC neuf depuis le Nuage seul', async () => {
  const dir = fresh('nuage');
  const { db, images } = library(dir, 15);
  const backups = path.join(dir, 'Sauvegardes');
  const app = createApp(db, { backupDir: backups, cloudAllowLocal: true, secrets: memorySecrets() });
  const { cloud } = app;
  try {
    cloud.setPassphrase('ABCD-EFGH-JKMN-PQRS-TUVW');
    await cloud.configureWebdav({ url: davUrl, user: 'prof', password: 'x' });
    cloud.setActive(true);
    await cloud.run({ strict: true });
    const remote = () => [...files.keys()].filter((f) => f.includes(`/BCD-sauvegardes/${STORE_FOLDER}/`));
    assert.equal(remote().length, 1);
    const copies = [...files.entries()].filter(([f]) => f.endsWith('.bcdx'));
    assert.equal(copies.length, 1);
    // Copie chiffrée légère : les images n'y sont pas
    assert.ok(copies[0][1].length < 15 * 30 * 1024 / 3, `${copies[0][1].length} octets`);

    // Deuxième envoi : pas de nouveau lot
    await new Promise((r) => setTimeout(r, 1100)); // nom de copie à la seconde près
    await cloud.run({ strict: true });
    assert.equal(remote().length, 1);

    // PC neuf, sans clé USB ni réserve locale : restauration depuis le Nuage
    const pc2 = fresh('nuage-pc2');
    const db2 = openDb(path.join(pc2, 'bcd.sqlite'));
    const app2 = createApp(db2, { backupDir: path.join(pc2, 'Sauvegardes'), cloudAllowLocal: true, secrets: memorySecrets() });
    try {
      const srv = http.createServer(app2);
      await new Promise((r) => srv.listen(0, '127.0.0.1', r));
      try {
        const base = `http://127.0.0.1:${srv.address().port}`;
        const access = { url: davUrl, user: 'prof', password: 'x' };
        const list = await (await fetch(base + '/api/admin/cloud/list', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ source: 'webdav', access }) })).json();
        const res = await fetch(base + '/api/admin/cloud/restore', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ source: 'webdav', name: list.items[0].name, passphrase: 'abcd efgh jkmn pqrs tuvw', access }),
        });
        const info = await res.json();
        assert.equal(res.status, 200, info.error);
        assert.deepEqual(info.covers, { light: 15, restored: 15, refetch: 0, lost: 0 });
        for (const [id, data] of images) assert.ok(coverOf(db2, id).equals(data));
      } finally {
        srv.close();
      }
    } finally {
      db2.close();
    }
  } finally {
    db.close();
  }
});

test('Format .bcdl inchangé : une sauvegarde sans images reste lisible par gzip et SQLite', () => {
  const dir = fresh('format');
  const { db } = library(dir, 3);
  try {
    const file = autoBackup(db, path.join(dir, 'S'), { keep: 15 });
    const raw = fs.readFileSync(file);
    assert.equal(zlib.gunzipSync(raw.subarray(5)).subarray(0, 16).toString('latin1'), 'SQLite format 3\0');
  } finally {
    db.close();
  }
});
