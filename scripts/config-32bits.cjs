// Version de secours pour Windows 32 bits : npx electron-builder --win --config scripts/config-32bits.cjs --publish never
// Electron a cessé de fabriquer des versions 32 bits pour Windows après la 43 : cette version reste donc sur Electron 43,
// quelle que soit celle de la version 64 bits. Mêmes fichiers d'application ; noms de fichiers distincts (« 32bits »),
// pour que la mise à jour automatique de la version 64 bits ne les prenne jamais. Fabriquée dans dist32.
const base = require('../package.json').build;

module.exports = {
  ...base,
  electronVersion: '43.9.1',
  directories: { ...base.directories, output: 'dist32' },
  win: {
    ...base.win,
    target: [
      { target: 'nsis', arch: ['ia32'] },
      { target: 'zip', arch: ['ia32'] },
    ],
    artifactName: 'BCD-${version}-32bits-sans-installation.${ext}',
  },
  nsis: { ...base.nsis, artifactName: 'Installer-32bits-BCD-${version}.${ext}' },
};
