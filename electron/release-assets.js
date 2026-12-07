/**
 * Noms des fichiers d'une version publiée sur GitHub, selon l'architecture de BCD.
 * - 64 bits (cas général) : Installer-BCD-x.y.z.exe, BCD-app-x.y.z.asar, BCD-maj-x.y.z.json
 * - 32 bits (version de secours, Electron 43) : Installer-32bits-BCD-x.y.z.exe, BCD-32bits-app-x.y.z.asar,
 *   BCD-32bits-maj-x.y.z.json
 * Les motifs 64 bits ne correspondent jamais aux fichiers 32 bits (et inversement) : les versions déjà installées,
 * qui ne connaissent que les motifs 64 bits, ne téléchargeront jamais un fichier 32 bits.
 */
export function assetPatterns(arch = process.arch) {
  if (arch === 'ia32') {
    return {
      installer: /^Installer-32bits-BCD-.*\.exe$/i,
      asar: /^BCD-32bits-app-.*\.asar$/i,
      manifest: /^BCD-32bits-maj-.*\.json$/i,
    };
  }
  return {
    installer: /^Installer-BCD-.*\.exe$/i,
    asar: /^BCD-app-.*\.asar$/i,
    manifest: /^BCD-maj-.*\.json$/i,
  };
}
