/**
 * Sauvegardes de la base : copie à chaud, sauvegardes automatiques et restauration.
 *
 * Fichier de sauvegarde locale (.bcdl) : « BCDL » + version (1 octet) + base SQLite compressée en gzip (voir format.md).
 * Les anciennes sauvegardes .sqlite (avant la 1.9.3) restent lisibles et restaurables.
 *
 * Depuis la 1.10, les images des couvertures ne sont plus recopiées dans chaque sauvegarde : elles sont rangées
 * une seule fois dans la réserve chiffrée « Couvertures » à côté des sauvegardes (voir cover-store.js).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { HttpError } from './util.js';
import { STORE_FOLDER, syncStore, mirrorStore, stripCovers, fillFromStores, dropMissingCovers, missingCount, storeHashes } from './cover-store.js';

const BCDL = Buffer.from('BCDL');
const BCDL_VERSION = 1;
export const BACKUP_EXT = '.bcdl';
/** Fichier de sauvegarde BCD, au nouveau format ou à l'ancien. */
export const isBackupName = (f) => f.endsWith('.bcdl') || f.endsWith('.sqlite');

/** Nature d'un fichier d'après ses premiers octets : 'bcdl', 'bcdx' (copie en ligne chiffrée), 'sqlite' ou null. */
export function fileKind(file) {
  const head = Buffer.alloc(16);
  const fd = fs.openSync(file, 'r');
  try {
    fs.readSync(fd, head, 0, 16, 0);
  } finally {
    fs.closeSync(fd);
  }
  if (head.subarray(0, 4).equals(BCDL)) return 'bcdl';
  if (head.subarray(0, 4).toString('latin1') === 'BCDX') return 'bcdx';
  if (head.toString('latin1') === 'SQLite format 3\0') return 'sqlite';
  return null;
}

/** Taille des morceaux compressés : la mémoire utilisée par une sauvegarde ne dépend plus de la taille de la base. */
export const PACK_CHUNK = 4 * 1024 * 1024;

/**
 * Base SQLite → fichier .bcdl, sans jamais laisser un fichier à moitié écrit.
 * La base est lue et compressée par morceaux de 4 Mo : chaque morceau donne un « membre » gzip, mis bout à bout.
 * C'est du gzip standard (RFC 1952) : tout décompresseur gzip relit l'ensemble d'un coup.
 */
export function packFile(sqliteFile, dest) {
  const input = fs.openSync(sqliteFile, 'r');
  const fd = fs.openSync(dest + '.part', 'w');
  try {
    fs.writeSync(fd, Buffer.concat([BCDL, Buffer.from([BCDL_VERSION])]));
    const buf = Buffer.allocUnsafe(PACK_CHUNK);
    let total = 0;
    for (;;) {
      const n = fs.readSync(input, buf, 0, PACK_CHUNK, null);
      if (!n) break;
      fs.writeSync(fd, zlib.gzipSync(buf.subarray(0, n), { level: 4 }));
      total += n;
    }
    if (!total) fs.writeSync(fd, zlib.gzipSync(Buffer.alloc(0)));
    // Forcé sur le disque (fsync) avant d'être renommé : une coupure de courant ne laisse pas un .bcdl vide.
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
    fs.closeSync(input);
  }
  fs.renameSync(dest + '.part', dest);
  return dest;
}

/** .bcdl → base SQLite temporaire (à supprimer par l'appelant). */
function unpackToTemp(file) {
  const data = fs.readFileSync(file);
  if (data[4] !== BCDL_VERSION) throw new HttpError(400, 'Sauvegarde faite par une version plus récente de BCD : mettez BCD à jour');
  let raw;
  try {
    raw = zlib.gunzipSync(data.subarray(5));
  } catch {
    throw new HttpError(400, 'Sauvegarde endommagée');
  }
  const tmp = path.join(os.tmpdir(), `bcd-${crypto.randomBytes(6).toString('hex')}.sqlite`);
  fs.writeFileSync(tmp, raw);
  return tmp;
}

/** Appelle fn avec un fichier SQLite lisible : le fichier lui-même (.sqlite) ou sa version décompressée (.bcdl). */
export function withSqlite(file, fn) {
  const kind = fileKind(file);
  if (kind === 'bcdx') throw new HttpError(400, 'Copie en ligne chiffrée (.bcdx) : la phrase secrète est nécessaire', 'need_passphrase');
  if (kind !== 'bcdl') return fn(file);
  const tmp = unpackToTemp(file);
  try {
    return fn(tmp);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

// Ordre sans importance : les clés étrangères sont désactivées pendant la restauration.
const TABLES = ['settings', 'classes', 'class_teachers', 'users', 'documents', 'copies', 'loans', 'lists', 'list_items',
  'themes', 'document_themes', 'reviews', 'reservations', 'covers', 'cover_rejects', 'cover_key', 'cover_history'];
// Tables complétées par la sauvegarde au lieu d'être remplacées : les images de l'état d'avant la restauration
// restent ainsi gardées 6 mois dans la réserve (la sauvegarde « avant restauration » en a besoin).
const MERGED = new Set(['cover_history']);

function stamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}h${p(d.getMinutes())}`;
}

/** Copie cohérente de la base, même pendant son utilisation. */
export function snapshot(db, file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.rmSync(file, { force: true });
  db.prepare('VACUUM INTO ?').run(file);
  return file;
}

export function backupFileName(prefix = 'bcd-sauvegarde') {
  return `${prefix}_${stamp()}${BACKUP_EXT}`;
}

/*
 * Sauvegardes sur l'ordinateur : un sous-dossier par type, les fichiers au nom de leur date (« 2026-12-02 16h30.bcdl »).
 * Sur une clé USB (ou un dossier choisi), les sauvegardes sont toutes du même type : pas de sous-dossier.
 */
export const KINDS = {
  'bcd-auto': { folder: '1 - À la fermeture', label: 'à la fermeture' },
  'bcd-periodique': { folder: "2 - Pendant l'utilisation", label: "pendant l'utilisation" },
  'bcd-manuelle': { folder: '3 - Manuelles', label: 'manuelle' },
  'bcd-avant-version': { folder: '4 - Avant une mise à jour', label: 'avant mise à jour' },
  'bcd-avant-restauration': { folder: '5 - Avant une restauration', label: 'avant restauration' },
};

/** « 2026-12-02 16h30.bcdl », avec un complément éventuel : « 2026-12-02 16h30 (avant la version 1.9.3).bcdl ». */
export function datedName(d = new Date(), suffix = '') {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}h${p(d.getMinutes())}${suffix}${BACKUP_EXT}`;
}

/** Fichier de sauvegarde fait par BCD (nouveau nom daté, ou ancien nom « bcd-… »), pour le ménage sans toucher au reste. */
const isOurs = (f) => isBackupName(f) && (/^bcd-/.test(f) || /^\d{4}-\d{2}-\d{2} \d{2}h\d{2}/.test(f));

/** Dossier d'un type de sauvegarde. */
export function kindDir(dir, prefix) {
  return path.join(dir, KINDS[prefix]?.folder ?? prefix);
}

/** Garde les `keep` sauvegardes les plus récentes d'un dossier. */
export function pruneDir(dir, keep) {
  if (!fs.existsSync(dir)) return;
  const all = fs.readdirSync(dir).filter(isOurs)
    .map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => b.t - a.t || b.f.localeCompare(a.f));
  for (const { f } of all.slice(keep)) fs.rmSync(path.join(dir, f), { force: true });
}

const LISEZ_MOI = `Sauvegardes de la BCD
=====================

Chaque fichier .bcdl est une copie complète de la BCD (livres, élèves, prêts, réglages) à la date indiquée.
BCD les fait tout seul ; les plus anciennes sont supprimées au fur et à mesure.

Les images des couvertures sont rangées une seule fois dans le dossier « Couvertures » (chiffré, lisible
seulement par BCD) au lieu d'être recopiées dans chaque sauvegarde. Ne le supprimez pas : sans lui, une
restauration retrouve tout sauf les images (BCD retélécharge celles venues d'Internet, les photos sont perdues).

1 - À la fermeture          une à chaque fermeture de BCD (les 15 dernières) : en général, c'est celle qu'on restaure
2 - Pendant l'utilisation   toutes les 30 minutes s'il y a eu des changements (les 12 dernières)
3 - Manuelles               « Sauvegarder maintenant » dans Paramètres (les 30 dernières)
4 - Avant une mise à jour   juste avant l'installation d'une nouvelle version (les 3 dernières)
5 - Avant une restauration  l'état de la BCD juste avant une restauration (les 5 dernières)

Pour revenir à une sauvegarde : dans BCD, Paramètres → Sauvegardes, bouton « Restaurer » sur la bonne ligne,
ou « Restaurer depuis un fichier… » en choisissant le fichier ici.
Une copie de cet état est faite avant, rien n'est perdu.

Ces sauvegardes contiennent les noms des élèves : ne les copiez pas n'importe où.
Pour les protéger d'une panne ou d'un vol de l'ordinateur, gardez aussi une copie sur une clé USB (Paramètres → Sauvegardes).
`;

/**
 * Range les sauvegardes d'avant la 1.9.3 (« bcd-auto_2026-11-30_16h00.sqlite » à la racine) dans les sous-dossiers,
 * sous leur nom daté, et écrit le LISEZ-MOI. Sans danger si on l'appelle plusieurs fois.
 */
export function organizeBackups(dir) {
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(dir)) {
    const m = f.match(/^(bcd-avant-version-(\d+(?:\.\d+)*)|bcd-[a-z-]+?)_(\d{4}-\d{2}-\d{2})_(\d{2})h(\d{2})\.(sqlite|bcdl)$/);
    if (!m) continue;
    const prefix = m[2] ? 'bcd-avant-version' : m[1];
    if (!KINDS[prefix]) continue;
    const target = kindDir(dir, prefix);
    const name = `${m[3]} ${m[4]}h${m[5]}${m[2] ? ` (avant la version ${m[2]})` : ''}.${m[6]}`;
    fs.mkdirSync(target, { recursive: true });
    if (!fs.existsSync(path.join(target, name))) fs.renameSync(path.join(dir, f), path.join(target, name));
  }
  try {
    fs.writeFileSync(path.join(dir, 'LISEZ-MOI.txt'), LISEZ_MOI.replace(/\n/g, '\r\n'));
  } catch { /* sans importance */ }
}

/** Fichier d'une sauvegarde de la liste (« 1 - À la fermeture/2026-12-02 16h30.bcdl »), ou null s'il n'existe pas. */
export function resolveBackup(dir, name) {
  const parts = String(name ?? '').split('/');
  if (!dir || parts.length > 2 || parts.some((x) => !x || x === '..' || x.startsWith('.'))) return null;
  const file = path.join(dir, ...parts);
  if (!path.resolve(file).startsWith(path.resolve(dir) + path.sep) || !isBackupName(file) || !fs.existsSync(file)) return null;
  return file;
}

/**
 * Copie de la base sans les images des couvertures, prête à être chiffrée ou compressée (`file` : fichier temporaire).
 * Sans `coverStore`, la copie est complète (images comprises). Avec, la réserve est d'abord mise à jour
 * (et recopiée dans `mirror`, sur une clé USB) : toute image retirée de la copie s'y trouve.
 */
export function lightSnapshot(db, file, { coverStore = null, mirror = null } = {}) {
  if (coverStore) {
    syncStore(db, coverStore);
    if (mirror) mirrorStore(db, coverStore, mirror);
  }
  snapshot(db, file);
  if (coverStore) stripCovers(file);
  return file;
}

/** Sauvegarde compressée (.bcdl) de la base, même pendant son utilisation. Options : voir lightSnapshot. */
export function writeBackup(db, dest, options = {}) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const tmp = path.join(os.tmpdir(), `bcd-${crypto.randomBytes(6).toString('hex')}.sqlite`);
  try {
    lightSnapshot(db, tmp, options);
    return packFile(tmp, dest);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

/**
 * Sauvegarde automatique : garde les `keep` plus récentes de ce type.
 * Sur l'ordinateur, dans le sous-dossier du type ; `flat` (clé USB, dossier choisi) : directement dans `dir`.
 */
export function autoBackup(db, dir, { keep = 10, prefix = 'bcd-auto', flat = false, suffix = '', coverStore } = {}) {
  const target = flat ? dir : kindDir(dir, prefix);
  removeLeftovers(target);
  // Clé USB, dossier choisi : une seule copie « (en cours) » (celle des 30 minutes), remplacée par la suivante ou
  // par la copie de fermeture. Les copies de fermeture gardent ainsi plusieurs jours d'historique sur la clé.
  if (flat) removeInProgress(target);
  // Sur l'ordinateur : réserve « Couvertures » du dossier des sauvegardes. Sur une clé : copie de celle de l'ordinateur.
  const store = coverStore !== undefined ? coverStore : flat ? null : path.join(dir, STORE_FOLDER);
  const mirror = flat && store ? path.join(dir, STORE_FOLDER) : null;
  const file = writeBackup(db, path.join(target, datedName(new Date(), suffix)), { coverStore: store, mirror });
  pruneDir(target, keep);
  return file;
}

/** Suffixe des copies faites toutes les 30 minutes sur la clé USB ou dans le dossier choisi. */
export const IN_PROGRESS = ' (en cours)';

function removeInProgress(dir) {
  if (!fs.existsSync(dir)) return;
  for (const f of fs.readdirSync(dir)) {
    if (isOurs(f) && f.endsWith(IN_PROGRESS + BACKUP_EXT)) fs.rmSync(path.join(dir, f), { force: true });
  }
}

/** Restes d'une sauvegarde interrompue (disque plein, coupure) : fichiers « .part » de plus d'une heure. */
function removeLeftovers(dir) {
  if (!fs.existsSync(dir)) return;
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.part')) continue;
    const p = path.join(dir, f);
    try {
      if (Date.now() - fs.statSync(p).mtimeMs > 3600_000) fs.rmSync(p, { force: true });
    } catch { /* fichier déjà parti */ }
  }
}

/** Sauvegardes d'un dossier, sous-dossiers par type compris. `name` : chemin relatif (« 1 - À la fermeture/… »). */
export function listBackups(dir) {
  if (!dir || !fs.existsSync(dir)) return [];
  const out = [];
  const add = (rel, kind) => {
    const st = fs.statSync(path.join(dir, ...rel.split('/')));
    out.push({ name: rel, file: rel.split('/').at(-1), kind, size: st.size, date: st.mtime.toISOString() });
  };
  for (const f of fs.readdirSync(dir)) {
    if (isBackupName(f)) add(f, KINDS[Object.keys(KINDS).find((k) => f.startsWith(k))]?.label ?? '');
  }
  for (const k of Object.values(KINDS)) {
    const sub = path.join(dir, k.folder);
    if (!fs.existsSync(sub)) continue;
    for (const f of fs.readdirSync(sub)) if (isBackupName(f)) add(`${k.folder}/${f}`, k.label);
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/** Vérifie qu'un fichier est bien une sauvegarde BCD ; renvoie quelques chiffres. */
export function inspectBackup(file) {
  if (!fileKind(file)) throw new HttpError(400, 'Ce fichier n\'est pas une sauvegarde BCD');
  return withSqlite(file, inspectSqlite);
}

function inspectSqlite(file) {
  if (fileKind(file) !== 'sqlite') throw new HttpError(400, 'Ce fichier n\'est pas une sauvegarde BCD');
  let bk;
  try {
    bk = new DatabaseSync(file, { readOnly: true });
    const tables = new Set(bk.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all().map((t) => t.name));
    if (!['documents', 'users', 'loans'].every((t) => tables.has(t))) throw new HttpError(400, 'Ce fichier n\'est pas une sauvegarde BCD');
    if (bk.prepare('PRAGMA quick_check').get().quick_check !== 'ok') throw new HttpError(400, 'Sauvegarde endommagée');
    return {
      documents: bk.prepare('SELECT COUNT(*) AS n FROM documents').get().n,
      users: bk.prepare('SELECT COUNT(*) AS n FROM users').get().n,
    };
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(400, 'Fichier illisible : ' + e.message);
  } finally {
    bk?.close();
  }
}

/** Chiffres clés d'une base BCD (actuelle ou sauvegarde), pour les comparer. */
export function contentsOf(db) {
  const n = (sql) => {
    try {
      return db.prepare(sql).get().n;
    } catch {
      return null; // table absente dans une très vieille sauvegarde
    }
  };
  return {
    documents: n('SELECT COUNT(*) AS n FROM documents'),
    copies: n('SELECT COUNT(*) AS n FROM copies'),
    students: n(`SELECT COUNT(*) AS n FROM users WHERE role = 'eleve' AND active = 1`),
    classes: n('SELECT COUNT(*) AS n FROM classes'),
    active_loans: n('SELECT COUNT(*) AS n FROM loans WHERE returned_at IS NULL'),
    loans: n('SELECT COUNT(*) AS n FROM loans'),
    covers: n('SELECT COUNT(*) AS n FROM covers'),
  };
}

/**
 * Vérification complète d'une sauvegarde, sans rien restaurer : fichier lisible, intact (contrôle d'intégrité
 * de toute la base) et contenu. Résultat : { ok, error?, contents, date, size }.
 */
export function checkBackup(file, { coverStores = [] } = {}) {
  const st = fs.statSync(file);
  const out = { ok: false, file: path.basename(file), date: st.mtime.toISOString(), size: st.size };
  try {
    if (!fileKind(file)) throw new Error('Ce fichier n\'est pas une sauvegarde BCD');
    withSqlite(file, (f) => {
      inspectSqlite(f);
      const bk = new DatabaseSync(f, { readOnly: true });
      try {
        const problems = bk.prepare('PRAGMA integrity_check').all().map((r) => r.integrity_check).filter((m) => m !== 'ok');
        if (problems.length) throw new Error('Sauvegarde endommagée');
        out.contents = contentsOf(bk);
        out.covers = coversOf(bk, coverStores);
      } finally {
        bk.close();
      }
    });
    out.ok = true;
  } catch (e) {
    out.error = e.message;
  }
  return out;
}

/**
 * Couvertures d'une sauvegarde : { total, light, missing }. `light` : images rangées dans une réserve (sauvegarde 1.10) ;
 * `missing` : parmi elles, celles qu'aucune des réserves disponibles ne contient.
 */
function coversOf(bk, coverStores) {
  try {
    const total = bk.prepare('SELECT COUNT(*) AS n FROM covers').get().n;
    const light = bk.prepare('SELECT hash FROM covers WHERE length(data) = 0').all().map((r) => r.hash);
    if (!light.length) return { total, light: 0, missing: 0 };
    const key = bk.prepare('SELECT key FROM cover_key WHERE id = 1').get()?.key;
    const have = new Set();
    if (key) for (const d of coverStores.filter(Boolean)) for (const h of storeHashes(d, Buffer.from(key))) have.add(h);
    return { total, light: light.length, missing: light.filter((h) => !have.has(h)).length };
  } catch {
    return null; // très vieille sauvegarde
  }
}

/** Sauvegarde la plus récente d'un dossier (clé USB…), ou null. */
export function latestBackupIn(dir) {
  if (!dir || !fs.existsSync(dir)) return null;
  const f = fs.readdirSync(dir).filter(isOurs)
    .map((name) => ({ name, t: fs.statSync(path.join(dir, name)).mtimeMs })).sort((a, b) => b.t - a.t)[0];
  return f ? { name: f.name, date: new Date(f.t).toISOString() } : null;
}

/**
 * Remplace le contenu de la base par celui d'une sauvegarde.
 * Une copie de sécurité de l'état actuel est faite avant, dans `safetyDir`.
 */
export function restoreFrom(db, file, { safetyDir, coverStores, keepMissing = false } = {}) {
  const info = inspectBackup(file);
  if (safetyDir) autoBackup(db, safetyDir, { keep: 5, prefix: 'bcd-avant-restauration' });
  withSqlite(file, (plain) => attachAndCopy(db, plain));
  // Sauvegarde sans images (1.10) : les images sont reprises dans la réserve de l'ordinateur, puis dans les autres
  const stores = [safetyDir && path.join(safetyDir, STORE_FOLDER), ...(coverStores ?? [])];
  const light = missingCount(db);
  const restored = fillFromStores(db, stores);
  info.covers = { light, restored, refetch: 0, lost: 0 };
  if (!keepMissing) Object.assign(info.covers, dropMissingCovers(db));
  return info;
}

function attachAndCopy(db, file) {
  db.exec('PRAGMA foreign_keys = OFF');
  db.prepare('ATTACH DATABASE ? AS bk').run(file);
  try {
    db.exec('BEGIN');
    try {
      for (const t of TABLES) {
        const cols = (schema) => db.prepare(`PRAGMA ${schema}.table_info(${t})`).all().map((c) => c.name);
        const backupCols = new Set(cols('bk'));
        if (!MERGED.has(t)) db.exec(`DELETE FROM main.${t}`);
        if (!backupCols.size) continue;
        const common = cols('main').filter((c) => backupCols.has(c)).map((c) => `"${c}"`).join(', ');
        db.exec(`INSERT ${MERGED.has(t) ? 'OR REPLACE ' : ''}INTO main.${t} (${common}) SELECT ${common} FROM bk.${t}`);
      }
      // Les sessions ouvertes ne correspondent plus : tout le monde se reconnecte.
      db.exec('DELETE FROM main.sessions');
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  } finally {
    db.exec('DETACH DATABASE bk');
    db.exec('PRAGMA foreign_keys = ON');
  }
}

/**
 * Dossier de sauvegarde supplémentaire (clé USB…). Une clé peut changer de lettre d'un jour à l'autre
 * (E:, F:…) : si le chemin enregistré n'existe pas, on cherche le même dossier sur les autres lecteurs.
 */
export function resolveExtraDir(dir) {
  if (!dir) return null;
  if (fs.existsSync(dir)) return dir;
  const m = dir.match(/^[A-Za-z]:([\\/].*)$/);
  if (process.platform === 'win32' && m) {
    for (const letter of 'DEFGHIJKLMNOPQRSTUVWXYZ') {
      const candidate = `${letter}:${m[1]}`;
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return null;
}

/** Copie une sauvegarde dans le dossier supplémentaire (10 gardées). Renvoie le fichier, ou null si absent. */
export function copyToExtraDir(db, dir, { backupDir, suffix = '' } = {}) {
  const target = resolveExtraDir(dir);
  if (!target) return null;
  const file = autoBackup(db, target, { keep: 10, flat: true, suffix, coverStore: backupDir ? path.join(backupDir, STORE_FOLDER) : null });
  db.prepare(`INSERT INTO settings (key, value) VALUES ('extra_backup_last', ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(new Date().toISOString());
  return file;
}

/**
 * Sauvegardes périodiques pendant l'utilisation : toutes les `minutes`, seulement si la base a changé
 * depuis la dernière ; `onBackup` est appelé ensuite (copie sur la clé USB). Les `keep` plus récentes sont gardées (12 × 30 min = une journée de travail).
 * Renvoie une fonction pour arrêter.
 */
export function startPeriodicBackups(db, dir, { minutes = 30, keep = 12, onError = console.error, onBackup } = {}) {
  const changes = () => db.prepare('SELECT total_changes() AS n').get().n;
  let last = changes();
  const timer = setInterval(() => {
    try {
      const now = changes();
      if (now === last) return;
      autoBackup(db, dir, { keep, prefix: 'bcd-periodique' });
      onBackup?.();
      // Après la sauvegarde et la copie : elles notent leur date dans la base, ce qui ne compte pas comme un changement.
      last = changes();
    } catch (e) {
      onError(e);
    }
  }, minutes * 60 * 1000);
  timer.unref?.();
  return () => clearInterval(timer);
}
