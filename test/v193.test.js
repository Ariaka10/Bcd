import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../server/db.js';
import { createApp } from '../server/app.js';
import {
  snapshot, autoBackup, listBackups, checkBackup, restoreFrom, fileKind, organizeBackups, resolveBackup, latestBackupIn, copyToExtraDir,
} from '../server/backup.js';

function fill(db, n = 300) {
  for (let i = 0; i < n; i++) {
    db.prepare('INSERT INTO documents (title, authors, summary) VALUES (?, ?, ?)')
      .run(`Livre ${i}`, 'Donaldson, Julia', 'Une petite souris se promène dans les bois et rencontre un renard, un hibou et un serpent.');
  }
}

test('Sauvegardes .bcdl rangées par type ; les anciennes .sqlite déplacées et toujours restaurables', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bcd-bcdl-'));
  const db = openDb(path.join(dir, 'bcd.sqlite'));
  try {
    fill(db);
    const bk = path.join(dir, 'Sauvegardes');
    fs.mkdirSync(bk);
    // Dossier d'avant la 1.9.3 : tout en vrac à la racine
    const old = snapshot(db, path.join(bk, 'bcd-auto_2026-11-30_16h00.sqlite'));
    snapshot(db, path.join(bk, 'bcd-periodique_2026-11-30_15h30.sqlite'));
    snapshot(db, path.join(bk, 'bcd-avant-version-1.9.2_2026-11-29_08h12.sqlite'));
    fs.writeFileSync(path.join(bk, 'notes de la directrice.txt'), 'à garder');
    fs.utimesSync(old, new Date('2026-11-30T16:00:00'), new Date('2026-11-30T16:00:00'));

    organizeBackups(bk);
    organizeBackups(bk); // sans effet la deuxième fois
    assert.deepEqual(fs.readdirSync(bk).sort(), [
      '1 - À la fermeture', "2 - Pendant l'utilisation", '4 - Avant une mise à jour', 'LISEZ-MOI.txt', 'notes de la directrice.txt',
    ]);
    assert.deepEqual(fs.readdirSync(path.join(bk, '1 - À la fermeture')), ['2026-11-30 16h00.sqlite']);
    assert.deepEqual(fs.readdirSync(path.join(bk, '4 - Avant une mise à jour')), ['2026-11-29 08h12 (avant la version 1.9.2).sqlite']);
    assert.match(fs.readFileSync(path.join(bk, 'LISEZ-MOI.txt'), 'utf8'), /1 - À la fermeture/);

    // Nouvelle sauvegarde : .bcdl daté, dans le sous-dossier de son type
    const file = autoBackup(db, bk, { keep: 5, prefix: 'bcd-auto' });
    assert.equal(path.dirname(file), path.join(bk, '1 - À la fermeture'));
    assert.match(path.basename(file), /^\d{4}-\d{2}-\d{2} \d{2}h\d{2}\.bcdl$/);
    assert.equal(fileKind(file), 'bcdl');
    const moved = path.join(bk, '1 - À la fermeture', '2026-11-30 16h00.sqlite');
    assert.ok(fs.statSync(file).size < fs.statSync(moved).size / 2, 'compressée');

    const list = listBackups(bk);
    assert.equal(list.length, 4);
    assert.ok(list.some((b) => b.name === "2 - Pendant l'utilisation/2026-11-30 15h30.sqlite" && b.kind === "pendant l'utilisation"));
    assert.equal(list.find((b) => b.file === path.basename(file)).kind, 'à la fermeture');
    // Chemins de la liste uniquement
    assert.equal(resolveBackup(bk, '../bcd.sqlite'), null);
    assert.equal(resolveBackup(bk, 'notes de la directrice.txt'), null);
    assert.equal(resolveBackup(bk, '1 - À la fermeture/2026-11-30 16h00.sqlite'), moved);

    // Vérification et restauration d'un .bcdl, puis d'une ancienne .sqlite
    assert.equal(checkBackup(file).contents.documents, 300);
    db.exec('DELETE FROM documents');
    restoreFrom(db, file, { safetyDir: bk });
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM documents').get().n, 300);
    assert.equal(fs.readdirSync(path.join(bk, '5 - Avant une restauration')).length, 1);
    db.exec('DELETE FROM documents');
    restoreFrom(db, moved);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM documents').get().n, 300);

    // Ménage : l'ancienne .sqlite compte parmi les sauvegardes gardées, et part la première
    autoBackup(db, bk, { keep: 1, prefix: 'bcd-auto' });
    assert.equal(fs.readdirSync(path.join(bk, '1 - À la fermeture')).length, 1);
    assert.ok(fs.existsSync(path.join(bk, 'notes de la directrice.txt')), 'les autres fichiers ne sont jamais touchés');

    // .bcdl abîmé : signalé, rien n'est restauré
    const broken = path.join(dir, 'abimee.bcdl');
    const good = fs.readFileSync(file.replace(/[^/\\]+$/, fs.readdirSync(path.join(bk, '1 - À la fermeture'))[0]));
    fs.writeFileSync(broken, good.subarray(0, Math.floor(good.length / 2)));
    assert.equal(checkBackup(broken).ok, false);
    assert.throws(() => restoreFrom(db, broken), /endommagée/);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM documents').get().n, 300);
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Clé USB : pas de sous-dossier, fichiers datés, anciennes copies comprises dans le ménage', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bcd-usb-'));
  const db = openDb(':memory:');
  try {
    fill(db, 5);
    const usb = path.join(dir, 'BCD-sauvegardes');
    fs.mkdirSync(usb);
    const old = snapshot(db, path.join(usb, 'bcd-auto_2026-11-01_16h00.sqlite'));
    fs.utimesSync(old, new Date('2026-11-01'), new Date('2026-11-01'));
    fs.writeFileSync(path.join(usb, 'photo de classe.jpg'), 'x');
    const f = copyToExtraDir(db, usb);
    assert.equal(path.dirname(f), usb);
    assert.match(path.basename(f), /^\d{4}-\d{2}-\d{2} \d{2}h\d{2}\.bcdl$/);
    assert.equal(latestBackupIn(usb).name, path.basename(f));
    for (let i = 0; i < 11; i++) {
      const g = autoBackup(db, usb, { keep: 10, flat: true });
      fs.renameSync(g, g.replace('.bcdl', ` ${String(i).padStart(2, '0')}.bcdl`));
    }
    autoBackup(db, usb, { keep: 10, flat: true });
    const left = fs.readdirSync(usb);
    assert.equal(left.filter((x) => x.endsWith('.bcdl') || x.endsWith('.sqlite')).length, 10);
    assert.ok(!left.includes('bcd-auto_2026-11-01_16h00.sqlite'), 'la plus ancienne est partie');
    assert.ok(left.includes('photo de classe.jpg'));
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Paramètres : vérifier et restaurer une sauvegarde rangée dans un sous-dossier', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bcd-api-'));
  const db = openDb(':memory:');
  const bk = path.join(dir, 'Sauvegardes');
  const server = http.createServer(createApp(db, { lookupIsbn: async () => ({ found: false, errors: [] }), backupDir: bk }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const call = async (method, p, body) => {
    const res = await fetch(base + p, { method, headers: { cookie, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, data: await res.json() };
  };
  try {
    await call('POST', '/api/setup', { username: 'admin', password: 'secret123', first_name: 'C', last_name: 'M' });
    await call('POST', '/api/documents', { title: 'Le Gruffalo', doc_type: 'album' });
    const made = await call('POST', '/api/admin/backups');
    assert.equal(made.status, 200, made.data.error);
    const { items } = (await call('GET', '/api/admin/backups')).data;
    assert.equal(items[0].kind, 'manuelle');
    assert.match(items[0].name, /^3 - Manuelles\/\d{4}-\d{2}-\d{2} \d{2}h\d{2}\.bcdl$/);
    const enc = encodeURIComponent(items[0].name);
    let r = await call('POST', `/api/admin/backups/${enc}/check`);
    assert.equal(r.data.ok, true, r.data.error);
    assert.equal(r.data.contents.documents, 1);
    assert.equal((await call('POST', `/api/admin/backups/${encodeURIComponent('../secret')}/check`)).status, 404);
    await call('POST', '/api/documents', { title: 'Après', doc_type: 'album' });
    r = await call('POST', `/api/admin/backups/${enc}/restore`);
    assert.equal(r.status, 200, r.data.error);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM documents').get().n, 1);
  } finally {
    server.close();
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
