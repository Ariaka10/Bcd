import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { openDb } from '../server/db.js';
import { packFile, PACK_CHUNK, writeBackup, checkBackup, restoreFrom } from '../server/backup.js';

test('.bcdl par morceaux : base de plus de 4 Mo, relue d\'un coup par gzip et restaurable', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bcd-v196-'));
  const db = openDb(path.join(dir, 'bcd.sqlite'));
  try {
    // Couvertures peu compressibles, comme de vrais JPEG : la base dépasse plusieurs morceaux
    const ins = db.prepare('INSERT INTO documents (title) VALUES (?)');
    const cov = db.prepare(`INSERT INTO covers (document_id, mime, data, source) VALUES (?, 'image/jpeg', ?, 'manuel')`);
    for (let i = 0; i < 300; i++) cov.run(Number(ins.run(`Livre ${i}`).lastInsertRowid), crypto.randomBytes(40 * 1024));
    const file = writeBackup(db, path.join(dir, 'copie.bcdl'));
    const raw = fs.readFileSync(file);
    assert.equal(raw.subarray(0, 4).toString('latin1'), 'BCDL');
    const sqlite = zlib.gunzipSync(raw.subarray(5)); // plusieurs membres gzip : relus d'un coup
    assert.ok(sqlite.length > 2 * PACK_CHUNK, `plusieurs morceaux (${sqlite.length} octets)`);
    assert.equal(sqlite.subarray(0, 16).toString('latin1'), 'SQLite format 3\0');
    const check = checkBackup(file);
    assert.equal(check.ok, true, check.error);
    assert.equal(check.contents.documents, 300);

    // Restauration dans une base vide
    const db2 = openDb(path.join(dir, 'autre.sqlite'));
    try {
      restoreFrom(db2, file);
      assert.equal(db2.prepare('SELECT COUNT(*) AS n FROM covers').get().n, 300);
    } finally {
      db2.close();
    }

    // Fichier vide : un membre gzip vide, toujours lisible
    fs.writeFileSync(path.join(dir, 'vide.sqlite'), '');
    const empty = packFile(path.join(dir, 'vide.sqlite'), path.join(dir, 'vide.bcdl'));
    assert.equal(zlib.gunzipSync(fs.readFileSync(empty).subarray(5)).length, 0);
  } finally {
    db.close();
  }
});
