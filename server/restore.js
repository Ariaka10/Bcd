/**
 * Fin commune des restaurations : les images des couvertures d'une sauvegarde sans images (1.10) sont reprises
 * dans les réserves disponibles — ordinateur, clé USB, puis Nuage —, et celles qu'on ne retrouve pas sont retirées
 * (celles venues d'Internet sont recherchées à nouveau).
 */
import fs from 'node:fs';
import path from 'node:path';
import { resolveExtraDir } from './backup.js';
import { STORE_FOLDER, fillFromStores, dropMissingCovers, missingCount } from './cover-store.js';

/** Réserves de couvertures accessibles sur cet ordinateur : dossier des sauvegardes, dossier supplémentaire, clés USB. */
export function coverStoresFor(db, { backupDir, usb } = {}) {
  const dirs = [];
  if (backupDir) dirs.push(path.join(backupDir, STORE_FOLDER));
  const extra = db.prepare(`SELECT value FROM settings WHERE key = 'extra_backup_dir'`).get()?.value;
  const resolved = resolveExtraDir(extra);
  if (resolved) dirs.push(path.join(resolved, STORE_FOLDER));
  try {
    if (usb?.coverStores) dirs.push(...usb.coverStores());
  } catch { /* clés indisponibles */ }
  return [...new Set(dirs)];
}

/**
 * À appeler après restoreFrom(…, { keepMissing: true }) et ensureDefaults : les réglages sont alors ceux
 * de la sauvegarde (clé USB, Nuage), ce qui permet de retrouver ses réserves. `access` : accès au Nuage saisi.
 */
export async function completeRestore(db, info, deps = {}, { access } = {}) {
  const c = info.covers ?? (info.covers = { light: 0, restored: 0, refetch: 0, lost: 0 });
  c.restored += fillFromStores(db, coverStoresFor(db, deps));
  if (missingCount(db) && deps.cloud) {
    let dir = null;
    try {
      dir = await deps.cloud.fetchCoverStore(access);
      if (dir) c.restored += fillFromStores(db, [dir]);
    } catch (e) {
      c.cloud_error = e.message;
    } finally {
      if (dir) fs.rmSync(dir, { recursive: true, force: true });
    }
  }
  Object.assign(c, dropMissingCovers(db));
  if (c.refetch && deps.autoCovers && deps.covers) deps.covers.start();
  return info;
}
