import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../server/db.js';
import { snapshot, autoBackup, listBackups, checkBackup, restoreFrom, fileKind, backupFileName } from '../server/backup.js';

test('Sauvegardes locales .bcdl : compressées, vérifiables, restaurables ; les anciennes .sqlite aussi', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bcd-bcdl-'));
  const db = openDb(path.join(dir, 'bcd.sqlite'));
  try {
    for (let i = 0; i < 300; i++) {
      db.prepare('INSERT INTO documents (title, authors, summary) VALUES (?, ?, ?)')
        .run(`Livre ${i}`, 'Donaldson, Julia', 'Une petite souris se promène dans les bois et rencontre un renard, un hibou et un serpent.');
    }
    const bk = path.join(dir, 'Sauvegardes');
    fs.mkdirSync(bk);
    // Une ancienne sauvegarde .sqlite (BCD 1.9.2 et avant)
    const old = snapshot(db, path.join(bk, 'bcd-auto_2026-11-30_16h00.sqlite'));
    fs.utimesSync(old, new Date('2026-11-30T16:00:00'), new Date('2026-11-30T16:00:00'));

    const file = autoBackup(db, bk, { keep: 5, prefix: 'bcd-auto' });
    assert.ok(file.endsWith('.bcdl'));
    assert.match(backupFileName('bcd-auto'), /^bcd-auto_\d{4}-\d{2}-\d{2}_\d{2}h\d{2}\.bcdl$/);
    assert.equal(fileKind(file), 'bcdl');
    assert.equal(fileKind(old), 'sqlite');
    assert.ok(fs.statSync(file).size < fs.statSync(old).size / 2, 'compressée');
    // Les deux formats sont listés et vérifiables
    assert.deepEqual(listBackups(bk).map((b) => path.extname(b.name)).sort(), ['.bcdl', '.sqlite']);
    const c = checkBackup(file);
    assert.equal(c.ok, true, c.error);
    assert.equal(c.contents.documents, 300);
    assert.equal(checkBackup(old).ok, true);
    // Restauration d'un .bcdl, puis d'une ancienne .sqlite
    db.exec('DELETE FROM documents');
    restoreFrom(db, file);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM documents').get().n, 300);
    db.exec('DELETE FROM documents');
    restoreFrom(db, old);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM documents').get().n, 300);
    // Rotation : l'ancienne .sqlite compte parmi les sauvegardes gardées, et part la première
    autoBackup(db, bk, { keep: 1, prefix: 'bcd-auto' });
    assert.deepEqual(listBackups(bk).filter((b) => b.name.startsWith('bcd-auto_')).map((b) => path.extname(b.name)), ['.bcdl']);
    // .bcdl abîmé : signalé, rien n'est restauré
    const broken = path.join(dir, 'abimee.bcdl');
    const good = fs.readFileSync(listBackups(bk)[0] && path.join(bk, listBackups(bk)[0].name));
    fs.writeFileSync(broken, good.subarray(0, Math.floor(good.length / 2)));
    assert.equal(checkBackup(broken).ok, false);
    assert.throws(() => restoreFrom(db, broken), /endommagée/);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM documents').get().n, 300);
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
