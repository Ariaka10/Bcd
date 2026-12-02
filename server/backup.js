/**
 * Sauvegardes de la base : copie à chaud, sauvegardes automatiques et restauration.
 *
 * Fichier de sauvegarde locale (.bcdl) : « BCDL » + version (1 octet) + base SQLite compressée en gzip (voir format.md).
 * Les anciennes sauvegardes .sqlite (avant la 1.9.3) restent lisibles et restaurables.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { HttpError } from './util.js';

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

/** Base SQLite → fichier .bcdl (écrit d'un coup, sans jamais laisser un fichier à moitié écrit). */
export function packFile(sqliteFile, dest) {
  const gz = zlib.gzipSync(fs.readFileSync(sqliteFile), { level: 4 });
  fs.writeFileSync(dest + '.part', Buffer.concat([BCDL, Buffer.from([BCDL_VERSION]), gz]));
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
  'themes', 'document_themes', 'reviews', 'reservations', 'covers', 'cover_rejects'];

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

/** Sauvegarde compressée (.bcdl) de la base, même pendant son utilisation. */
export function writeBackup(db, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const tmp = path.join(os.tmpdir(), `bcd-${crypto.randomBytes(6).toString('hex')}.sqlite`);
  try {
    snapshot(db, tmp);
    return packFile(tmp, dest);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

/** Sauvegarde automatique : garde les `keep` plus récentes de ce type (anciennes .sqlite comprises). */
export function autoBackup(db, dir, { keep = 10, prefix = 'bcd-auto' } = {}) {
  const file = writeBackup(db, path.join(dir, backupFileName(prefix)));
  const old = fs.readdirSync(dir).filter((f) => f.startsWith(prefix + '_') && isBackupName(f))
    .map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => b.t - a.t || b.f.localeCompare(a.f));
  for (const { f } of old.slice(keep)) fs.rmSync(path.join(dir, f), { force: true });
  return file;
}

export function listBackups(dir) {
  if (!dir || !fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter(isBackupName)
    .map((name) => {
      const st = fs.statSync(path.join(dir, name));
      return { name, size: st.size, date: st.mtime.toISOString() };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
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
export function checkBackup(file) {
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

/** Sauvegarde la plus récente d'un dossier (clé USB…), ou null. */
export function latestBackupIn(dir) {
  return listBackups(dir).find((b) => b.name.startsWith('bcd-')) ?? null;
}

/**
 * Remplace le contenu de la base par celui d'une sauvegarde.
 * Une copie de sécurité de l'état actuel est faite avant, dans `safetyDir`.
 */
export function restoreFrom(db, file, { safetyDir } = {}) {
  const info = inspectBackup(file);
  if (safetyDir) autoBackup(db, safetyDir, { keep: 5, prefix: 'bcd-avant-restauration' });
  withSqlite(file, (plain) => attachAndCopy(db, plain));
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
        db.exec(`DELETE FROM main.${t}`);
        if (!backupCols.size) continue;
        const common = cols('main').filter((c) => backupCols.has(c)).map((c) => `"${c}"`).join(', ');
        db.exec(`INSERT INTO main.${t} (${common}) SELECT ${common} FROM bk.${t}`);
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
export function copyToExtraDir(db, dir) {
  const target = resolveExtraDir(dir);
  if (!target) return null;
  const file = autoBackup(db, target, { keep: 10, prefix: 'bcd-auto' });
  db.prepare(`INSERT INTO settings (key, value) VALUES ('extra_backup_last', ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(new Date().toISOString());
  return file;
}

/**
 * Sauvegardes périodiques pendant l'utilisation : toutes les `minutes`, seulement si la base a changé
 * depuis la dernière. Les `keep` plus récentes sont gardées (12 × 30 min = une journée de travail).
 * Renvoie une fonction pour arrêter.
 */
export function startPeriodicBackups(db, dir, { minutes = 30, keep = 12, onError = console.error } = {}) {
  const changes = () => db.prepare('SELECT total_changes() AS n').get().n;
  let last = changes();
  const timer = setInterval(() => {
    try {
      const now = changes();
      if (now === last) return;
      autoBackup(db, dir, { keep, prefix: 'bcd-periodique' });
      last = now;
    } catch (e) {
      onError(e);
    }
  }, minutes * 60 * 1000);
  timer.unref?.();
  return () => clearInterval(timer);
}
