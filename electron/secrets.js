/**
 * Coffre de l'application : clé de la sauvegarde en ligne et mot de passe du Nuage.
 * Fichier à part (jamais dans la base, donc jamais dans les sauvegardes), chiffré par Windows pour la session
 * de l'utilisateur (safeStorage / DPAPI) : copié sur un autre PC ou un autre compte Windows, il est illisible.
 */
import fs from 'node:fs';
import { safeStorage } from 'electron';
import { HttpError } from '../server/util.js';

export function createSecretStore(file) {
  const read = () => {
    try {
      if (!fs.existsSync(file)) return {};
      const raw = fs.readFileSync(file);
      if (!safeStorage.isEncryptionAvailable()) return {};
      return JSON.parse(safeStorage.decryptString(raw));
    } catch (e) {
      console.error('Coffre illisible (autre ordinateur ou autre compte Windows ?) :', e.message);
      return {};
    }
  };
  let data = read();
  const write = () => {
    if (!safeStorage.isEncryptionAvailable()) return; // rien à écrire : seuls des effacements ont pu avoir lieu
    const out = safeStorage.encryptString(JSON.stringify(data));
    fs.writeFileSync(file + '.tmp', out);
    fs.renameSync(file + '.tmp', file);
  };
  return {
    get: (k) => data[k] ?? null,
    set: (k, v) => {
      // Jamais de secret en clair sur le disque : sans le chiffrement de Windows, on refuse.
      if (v != null && !safeStorage.isEncryptionAvailable()) {
        throw new HttpError(503, 'Le coffre de Windows est indisponible : la clé et le mot de passe ne peuvent pas être enregistrés sur cet ordinateur');
      }
      if (v == null) delete data[k];
      else data[k] = v;
      write();
    },
  };
}
