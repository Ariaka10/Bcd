/**
 * Coffre de l'application : clé de la sauvegarde en ligne et mot de passe du Nuage.
 * Fichier à part (jamais dans la base, donc jamais dans les sauvegardes), chiffré par Windows pour la session
 * de l'utilisateur (safeStorage / DPAPI) : copié sur un autre PC ou un autre compte Windows, il est illisible.
 */
import fs from 'node:fs';
import { safeStorage } from 'electron';

export function createSecretStore(file) {
  const read = () => {
    try {
      if (!fs.existsSync(file)) return {};
      const raw = fs.readFileSync(file);
      const json = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(raw) : raw.toString('utf8');
      return JSON.parse(json);
    } catch (e) {
      console.error('Coffre illisible (autre ordinateur ou autre compte Windows ?) :', e.message);
      return {};
    }
  };
  let data = read();
  const write = () => {
    const json = JSON.stringify(data);
    const out = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(json) : Buffer.from(json);
    fs.writeFileSync(file + '.tmp', out);
    fs.renameSync(file + '.tmp', file);
  };
  return {
    get: (k) => data[k] ?? null,
    set: (k, v) => {
      if (v == null) delete data[k];
      else data[k] = v;
      write();
    },
  };
}
