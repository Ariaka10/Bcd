import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LAUNCHER_NAME, LAUNCHER_TEXT, ensureBrowserLauncher } from '../electron/browser-launcher.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('1.10.5 : le lanceur .cmd livré est celui que BCD recrée, en ASCII avec fins de ligne Windows', () => {
  const shipped = fs.readFileSync(path.join(root, 'build', LAUNCHER_NAME), 'latin1');
  assert.equal(shipped, LAUNCHER_TEXT);
  assert.match(LAUNCHER_TEXT, /^start "" "%~dp0BCD\.exe" --navigateur\r$/m);
  assert.ok(/^[\x20-\x7e\r\n]*$/.test(LAUNCHER_TEXT), 'caractères hors ASCII');
  assert.ok(!/[^\r]\n/.test(LAUNCHER_TEXT), 'fin de ligne sans \\r');
  assert.ok(!fs.existsSync(path.join(root, 'build', 'BCD dans le navigateur.vbs')));
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.deepEqual(pkg.build.extraFiles, [{ from: `build/${LAUNCHER_NAME}`, to: LAUNCHER_NAME }]);
});

test('1.10.5 : version zip mise à jour, le .cmd remplace l\'ancien .vbs', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bcd-lanceur-'));
  fs.writeFileSync(path.join(dir, 'BCD dans le navigateur.vbs'), "' ancien");
  assert.deepEqual(ensureBrowserLauncher(dir), { created: true, removed: true });
  assert.equal(fs.readFileSync(path.join(dir, LAUNCHER_NAME), 'latin1'), LAUNCHER_TEXT);
  assert.ok(!fs.existsSync(path.join(dir, 'BCD dans le navigateur.vbs')));
  // Déjà en place : rien ne change (le fichier modifié par l'école est respecté).
  fs.writeFileSync(path.join(dir, LAUNCHER_NAME), 'perso');
  assert.deepEqual(ensureBrowserLauncher(dir), { created: false, removed: false });
  assert.equal(fs.readFileSync(path.join(dir, LAUNCHER_NAME), 'utf8'), 'perso');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('1.10.5 : dossier introuvable ou protégé, aucune erreur', () => {
  assert.deepEqual(ensureBrowserLauncher(path.join(os.tmpdir(), 'bcd-inexistant', 'x')), { created: false, removed: false });
});
