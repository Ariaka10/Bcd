import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assetPatterns } from '../electron/release-assets.js';

// Fichiers d'une version publiée, avec la version de secours 32 bits à côté de la version 64 bits.
const files = [
  'Installer-BCD-1.10.2.exe', 'BCD-1.10.2-sans-installation.zip', 'BCD-app-1.10.2.asar', 'BCD-maj-1.10.2.json',
  'Installer-32bits-BCD-1.10.2.exe', 'BCD-1.10.2-32bits-sans-installation.zip', 'BCD-32bits-app-1.10.2.asar', 'BCD-32bits-maj-1.10.2.json',
];
const pick = (arch) => Object.fromEntries(Object.entries(assetPatterns(arch)).map(([k, re]) => [k, files.filter((f) => re.test(f))]));

test('Mise à jour : chaque architecture ne voit que ses propres fichiers', () => {
  assert.deepEqual(pick('x64'), {
    installer: ['Installer-BCD-1.10.2.exe'], asar: ['BCD-app-1.10.2.asar'], manifest: ['BCD-maj-1.10.2.json'],
  });
  assert.deepEqual(pick('ia32'), {
    installer: ['Installer-32bits-BCD-1.10.2.exe'], asar: ['BCD-32bits-app-1.10.2.asar'], manifest: ['BCD-32bits-maj-1.10.2.json'],
  });
});

test('Les versions déjà installées (anciens motifs 64 bits) ignorent les fichiers 32 bits', () => {
  const old = [/^Installer-BCD-.*\.exe$/i, /^BCD-app-.*\.asar$/i, /^BCD-maj-.*\.json$/i];
  for (const re of old) assert.equal(files.filter((f) => re.test(f) && f.includes('32bits')).length, 0);
});
