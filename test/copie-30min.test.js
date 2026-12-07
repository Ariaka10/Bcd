import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../server/db.js';
import { createUsbWatcher, USB_FOLDER } from '../server/usb.js';
import { startPeriodicBackups, copyToExtraDir, IN_PROGRESS } from '../server/backup.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bcd-30min-'));
const list = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.bcdl')).sort() : []);
const inProgress = (dir) => list(dir).filter((f) => f.includes(IN_PROGRESS));

test('Clé mémorisée : une seule copie « (en cours) », sans message, remplacée par la copie de fermeture', async () => {
  const db = openDb(':memory:');
  const key = { serial: 'CAFE1234', label: 'ECOLE', root: path.join(tmp, 'cle') };
  fs.mkdirSync(key.root);
  db.prepare(`INSERT INTO settings (key, value) VALUES ('usb_keys', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`)
    .run(JSON.stringify([{ serial: key.serial, label: key.label }]));
  const usb = createUsbWatcher(db, { listDrives: async () => [key] });
  await usb.poll(); // clé mémorisée branchée : copie tout de suite
  const dir = path.join(key.root, USB_FOLDER);
  assert.equal(list(dir).length, 1);
  const shown = usb.status().events.length;

  db.exec(`INSERT OR REPLACE INTO settings (key, value) VALUES ('essai', '1')`);
  assert.equal(usb.copyToRemembered('périodique', { quiet: true, suffix: IN_PROGRESS }), 1);
  db.exec(`UPDATE settings SET value = '2' WHERE key = 'essai'`);
  usb.copyToRemembered('périodique', { quiet: true, suffix: IN_PROGRESS });
  assert.equal(inProgress(dir).length, 1, list(dir).join(', '));
  assert.equal(usb.status().events.length, shown, 'pas de message toutes les 30 minutes');

  usb.copyOnQuit();
  assert.equal(inProgress(dir).length, 0);
  assert.equal(list(dir).length >= 1, true);
  db.close();
});

test('Dossier choisi : même principe que la clé', () => {
  const db = openDb(':memory:');
  const dir = path.join(tmp, 'dossier');
  fs.mkdirSync(dir);
  copyToExtraDir(db, dir, { suffix: IN_PROGRESS });
  copyToExtraDir(db, dir, { suffix: IN_PROGRESS });
  assert.equal(inProgress(dir).length, 1);
  copyToExtraDir(db, dir);
  assert.equal(inProgress(dir).length, 0);
  db.close();
});

test('Sauvegarde des 30 minutes : la copie hors du PC suit, seulement s\'il y a eu des changements', async () => {
  const db = openDb(':memory:');
  let copies = 0;
  const stop = startPeriodicBackups(db, path.join(tmp, 'pc'), { minutes: 0.001, onBackup: () => copies++ });
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(copies, 0);
  db.exec(`INSERT OR REPLACE INTO settings (key, value) VALUES ('essai', '1')`);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(copies, 1);
  stop();
  db.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});
