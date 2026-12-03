/** Sauvegarde en ligne chiffrée : réglages, envoi, liste des copies, vérification et restauration. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HttpError } from '../util.js';
import { ensureDefaults } from '../db.js';
import { admin } from '../guards.js';
import { restoreFrom } from '../backup.js';
import { coverStoresFor, completeRestore } from '../restore.js';
import { suggestPassphrase } from '../cloud-backup.js';

const noAdmin = (db) => db.prepare(`SELECT COUNT(*) AS n FROM users WHERE role = 'admin'`).get().n === 0;

/** Administrateur, ou ordinateur neuf (aucun compte) : on peut alors récupérer une BCD sauvegardée avant tout. */
const adminOrNew = (ctx) => {
  if (noAdmin(ctx.db)) return;
  admin(ctx);
};

/** Accès au Nuage saisi pour une restauration (pas encore enregistré sur ce PC). */
const accessOf = (b) => (b?.access?.url ? {
  url: String(b.access.url), user: String(b.access.user ?? '').trim(), password: String(b.access.password ?? ''),
} : undefined);

export default function (r, deps) {
  const { cloud, backupDir } = deps;
  r.get('/api/admin/cloud', admin, () => cloud.status());
  r.get('/api/admin/cloud/prune', admin, async () => ({ items: await cloud.pruneCandidates() }));
  r.post('/api/admin/cloud/prune', admin, ({ body }) => cloud.prune({ auto: Boolean(body?.auto) }));
  r.post('/api/admin/cloud/prune/later', admin, () => cloud.snoozePrune());
  r.put('/api/admin/cloud/prune-mode', admin, ({ body }) => cloud.setPruneMode(body?.mode));
  r.put('/api/admin/cloud/keep', admin, ({ body }) => cloud.setKeep(body?.days));
  r.put('/api/admin/cloud/active', admin, ({ body }) => cloud.setActive(Boolean(body?.active)));
  r.get('/api/admin/cloud/suggest', admin, () => ({ passphrase: suggestPassphrase() }));
  r.put('/api/admin/cloud/passphrase', admin, ({ body }) => cloud.setPassphrase(body?.passphrase));
  r.post('/api/admin/cloud/unlock', admin, ({ body }) => cloud.unlock(body?.passphrase));
  r.put('/api/admin/cloud/webdav', admin, ({ body }) => cloud.configureWebdav(body ?? {}));
  r.post('/api/admin/cloud/run', admin, () => cloud.run({ strict: true }));

  r.post('/api/admin/cloud/list', adminOrNew, async ({ body }) => ({ items: await cloud.list(body?.source, accessOf(body)) }));

  r.post('/api/admin/cloud/check', adminOrNew, ({ db, body }) => cloud.check(body?.source, body?.name, body?.passphrase, accessOf(body), coverStoresFor(db, deps)));

  r.post('/api/admin/cloud/restore', adminOrNew, async ({ db, body }) => {
    const access = accessOf(body);
    const file = await cloud.fetchCopy(body?.source, body?.name, body?.passphrase, access);
    try {
      const info = restoreFrom(db, file, { safetyDir: backupDir, keepMissing: true });
      ensureDefaults(db);
      cloud.adoptAfterRestore(body?.passphrase, access);
      return { ok: true, ...(await completeRestore(db, info, deps, { access })) };
    } finally {
      fs.rmSync(file, { force: true });
    }
  });

  // Fichier .bcdx choisi sur l'ordinateur (clé USB, téléchargé depuis le Nuage…), ordinateur neuf compris.
  r.post('/api/admin/cloud/restore-file', adminOrNew, async ({ db, raw, req }) => {
    if (!raw?.length) throw new HttpError(400, 'Aucun fichier reçu');
    const passphrase = decodeURIComponent(String(req.headers['x-bcd-passphrase'] ?? ''));
    const enc = path.join(os.tmpdir(), `bcd-restauration-${Date.now()}.bcdx`);
    fs.writeFileSync(enc, raw);
    let file;
    try {
      file = await cloud.openEncrypted(enc, passphrase || undefined);
      const info = restoreFrom(db, file, { safetyDir: backupDir, keepMissing: true });
      ensureDefaults(db);
      cloud.adoptAfterRestore(passphrase);
      return { ok: true, ...(await completeRestore(db, info, deps)) };
    } finally {
      fs.rmSync(enc, { force: true });
      if (file) fs.rmSync(file, { force: true });
    }
  });
}
