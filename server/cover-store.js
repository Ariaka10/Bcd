/**
 * Réserve de couvertures : les images des livres sont rangées une seule fois, à côté des sauvegardes,
 * au lieu d'être recopiées dans chacune d'elles. Une sauvegarde ne garde alors que l'empreinte de chaque image.
 *
 * La réserve est un dossier « Couvertures » qui contient des « lots » (fichiers .bcdc) :
 *  - un lot n'est jamais modifié une fois écrit ; chaque sauvegarde ajoute au besoin un lot avec les nouvelles images ;
 *  - tout est chiffré (AES-256-GCM) avec la clé de la réserve, tirée au hasard et gardée dans la base (table cover_key) :
 *    elle part donc avec chaque sauvegarde, et seul BCD, avec une sauvegarde de cette BCD, peut relire les images ;
 *  - un lot décrit lui-même son contenu (index chiffré à la fin) : pas de fichier d'index qui pourrait se désaccorder.
 *
 * Une image qui n'est plus utilisée (livre supprimé, couverture changée) reste dans la réserve 6 mois
 * (table cover_history), pour qu'une ancienne sauvegarde retrouve ses images ; ensuite, les lots sont réécrits sans elle.
 * Format détaillé : format.md.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const STORE_FOLDER = 'Couvertures';
const MAGIC = Buffer.from('BCDC');
const END = Buffer.from('FIN!');
const VERSION = 1;
const HEADER = 4 + 1 + 8 + 16; // signature, version, identifiant de la clé, identifiant du lot
const NONCE = 12;
const TAG = 16;
const INDEX_RECORD = 0xffffffff;
export const PACK_MAX = 16 * 1024 * 1024;
const SMALL_PACK = 8 * 1024 * 1024;
const MAX_PACKS = 12;
export const KEEP_DAYS = 183; // images plus utilisées : gardées 6 mois

/* ---------- Clé de la réserve ---------- */

/** Clé de la réserve (créée au premier besoin). Elle est dans la base, donc dans chaque sauvegarde. */
export function coverKey(db) {
  let row = db.prepare('SELECT key FROM cover_key WHERE id = 1').get();
  if (!row) {
    db.prepare('INSERT OR IGNORE INTO cover_key (id, key) VALUES (1, ?)').run(crypto.randomBytes(32));
    row = db.prepare('SELECT key FROM cover_key WHERE id = 1').get();
  }
  return Buffer.from(row.key);
}

/** Identifiant public de la clé (8 octets) : reconnaître ses lots sans révéler la clé. */
export function keyIdOf(key) {
  return crypto.createHmac('sha256', key).update('bcd-reserve-couvertures').digest().subarray(0, 8);
}

const packPattern = (kid) => new RegExp(`^lot-${kid}-[\\w-]+\\.bcdc$`);
const isPackName = (f) => /^lot-[0-9a-f]{16}-[\w-]+\.bcdc$/.test(f);

/* ---------- Chiffrement d'un enregistrement ---------- */

function aadOf(packId, i) {
  const n = Buffer.alloc(4);
  n.writeUInt32BE(i >>> 0);
  return Buffer.concat([packId, n]);
}

function seal(key, aad, plain) {
  const iv = crypto.randomBytes(NONCE);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(aad);
  const body = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([iv, body, c.getAuthTag()]);
}

function unseal(key, aad, box) {
  const d = crypto.createDecipheriv('aes-256-gcm', key, box.subarray(0, NONCE));
  d.setAAD(aad);
  d.setAuthTag(box.subarray(box.length - TAG));
  return Buffer.concat([d.update(box.subarray(NONCE, box.length - TAG)), d.final()]);
}

/* ---------- Lecture et écriture d'un lot ---------- */

/** Écrit un lot d'images [{ hash, mime, data }] dans `file`. */
function writePack(file, key, images) {
  const packId = crypto.randomBytes(16);
  const fd = fs.openSync(file, 'w');
  try {
    let pos = 0;
    const write = (b) => { fs.writeSync(fd, b); pos += b.length; };
    write(Buffer.concat([MAGIC, Buffer.from([VERSION]), keyIdOf(key), packId]));
    const entries = [];
    images.forEach((img, i) => {
      const mime = Buffer.from(img.mime, 'latin1');
      const box = seal(key, aadOf(packId, i), Buffer.concat([Buffer.from(img.hash, 'hex'), Buffer.from([mime.length]), mime, img.data]));
      const len = Buffer.alloc(4);
      len.writeUInt32BE(box.length);
      entries.push({ hash: img.hash, offset: pos, size: img.data.length });
      write(len);
      write(box);
    });
    // Index : nombre, puis pour chaque image son empreinte (20), sa position (4) et sa taille (4)
    const index = Buffer.alloc(4 + entries.length * 28);
    index.writeUInt32BE(entries.length, 0);
    entries.forEach((e, i) => {
      Buffer.from(e.hash, 'hex').copy(index, 4 + i * 28);
      index.writeUInt32BE(e.offset, 24 + i * 28);
      index.writeUInt32BE(e.size, 28 + i * 28);
    });
    const indexAt = pos;
    write(seal(key, aadOf(packId, INDEX_RECORD), index));
    const foot = Buffer.alloc(8);
    foot.writeUInt32BE(indexAt);
    END.copy(foot, 4);
    write(foot);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

/** En-tête et index d'un lot : { kid, packId, entries: [{ hash, offset, size }] }. Erreur si le lot est abîmé. */
export function readPackIndex(file, key) {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const head = Buffer.alloc(HEADER);
    const foot = Buffer.alloc(8);
    if (size < HEADER + 8) throw new Error('lot incomplet');
    fs.readSync(fd, head, 0, HEADER, 0);
    fs.readSync(fd, foot, 0, 8, size - 8);
    if (!head.subarray(0, 4).equals(MAGIC) || !foot.subarray(4).equals(END)) throw new Error('pas un lot de couvertures');
    if (head[4] !== VERSION) throw new Error('lot fait par une version plus récente de BCD');
    const kid = head.subarray(5, 13);
    const packId = head.subarray(13, 29);
    if (key && !kid.equals(keyIdOf(key))) throw new Error('lot chiffré avec une autre clé');
    const out = { kid: kid.toString('hex'), packId, entries: [] };
    if (!key) return out;
    const at = foot.readUInt32BE(0);
    const box = Buffer.alloc(size - 8 - at);
    fs.readSync(fd, box, 0, box.length, at);
    const index = unseal(key, aadOf(packId, INDEX_RECORD), box);
    const n = index.readUInt32BE(0);
    for (let i = 0; i < n; i++) {
      out.entries.push({ hash: index.subarray(4 + i * 28, 24 + i * 28).toString('hex'), offset: index.readUInt32BE(24 + i * 28), size: index.readUInt32BE(28 + i * 28) });
    }
    return out;
  } finally {
    fs.closeSync(fd);
  }
}

/** Images d'un lot, une par une (fn reçoit { hash, mime, data }). Une image abîmée est ignorée. */
function eachImage(file, key, entries, fn) {
  const { packId, entries: all } = readPackIndex(file, key);
  const wanted = new Set(entries ? entries.map((e) => e.offset) : all.map((e) => e.offset));
  const fd = fs.openSync(file, 'r');
  try {
    all.forEach((e, i) => {
      if (!wanted.has(e.offset)) return;
      try {
        const len = Buffer.alloc(4);
        fs.readSync(fd, len, 0, 4, e.offset);
        const box = Buffer.alloc(len.readUInt32BE(0));
        fs.readSync(fd, box, 0, box.length, e.offset + 4);
        const plain = unseal(key, aadOf(packId, i), box);
        const hash = plain.subarray(0, 20).toString('hex');
        const ml = plain[20];
        const data = plain.subarray(21 + ml);
        // Contrôle final : l'image est bien celle qu'annonce son empreinte
        if (hash !== e.hash || crypto.createHash('sha1').update(data).digest('hex') !== hash) return;
        fn({ hash, mime: plain.subarray(21, 21 + ml).toString('latin1'), data });
      } catch { /* image illisible : on passe */ }
    });
  } finally {
    fs.closeSync(fd);
  }
}

/* ---------- Réserve (dossier) ---------- */

/** Lots lisibles de la réserve pour cette clé : [{ name, file, size, mtime, entries }]. Les lots abîmés sont ignorés. */
export function listPacks(dir, key) {
  if (!dir || !fs.existsSync(dir)) return [];
  const re = packPattern(keyIdOf(key).toString('hex'));
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    if (!re.test(name)) continue;
    const file = path.join(dir, name);
    try {
      const st = fs.statSync(file);
      out.push({ name, file, size: st.size, mtime: st.mtimeMs, entries: readPackIndex(file, key).entries });
    } catch { /* lot abîmé ou incomplet */ }
  }
  return out;
}

/** Empreintes présentes dans la réserve pour cette clé. */
export function storeHashes(dir, key) {
  const set = new Set();
  for (const p of listPacks(dir, key)) for (const e of p.entries) set.add(e.hash);
  return set;
}

function stamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/**
 * Écrit les images en un ou plusieurs lots (16 Mo au plus chacun) dans `dir`.
 * `next()` donne l'image suivante ({ hash, mime, data }) ou null. Le lot est écrit sous un nom temporaire puis renommé.
 */
function writePacks(dir, key, next) {
  const kid = keyIdOf(key).toString('hex');
  const written = [];
  let batch = [];
  let bytes = 0;
  const flush = () => {
    if (!batch.length) return;
    const name = `lot-${kid}-${stamp()}-${crypto.randomBytes(3).toString('hex')}.bcdc`;
    const tmp = path.join(dir, name + '.part');
    try {
      writePack(tmp, key, batch);
      fs.renameSync(tmp, path.join(dir, name));
    } catch (e) {
      fs.rmSync(tmp, { force: true });
      throw e;
    }
    written.push(name);
    batch = [];
    bytes = 0;
  };
  for (let img = next(); img; img = next()) {
    batch.push(img);
    bytes += img.data.length;
    if (bytes >= PACK_MAX) flush();
  }
  flush();
  return written;
}

/** Couvertures sans empreinte (bases anciennes) : empreinte calculée. */
function fillHashes(db) {
  const rows = db.prepare(`SELECT document_id FROM covers WHERE hash IS NULL AND length(data) > 0`).all();
  for (const { document_id: id } of rows) {
    const { data } = db.prepare('SELECT data FROM covers WHERE document_id = ?').get(id);
    db.prepare('UPDATE covers SET hash = ? WHERE document_id = ?').run(crypto.createHash('sha1').update(data).digest('hex'), id);
  }
}

/**
 * Met la réserve à jour : ajoute les images de la base qui n'y sont pas encore, puis fait le ménage si besoin.
 * Après l'appel, toute couverture de la base est dans la réserve. Renvoie { added, packs, removed }.
 */
export function syncStore(db, dir, { now = new Date() } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  fillHashes(db);
  const key = coverKey(db);
  // Restes d'une écriture interrompue
  for (const f of fs.readdirSync(dir)) {
    if (f.endsWith('.bcdc.part')) {
      try {
        if (now - fs.statSync(path.join(dir, f)).mtimeMs > 3600_000) fs.rmSync(path.join(dir, f), { force: true });
      } catch { /* déjà parti */ }
    }
  }
  let packs = listPacks(dir, key);
  const have = new Set(packs.flatMap((p) => p.entries.map((e) => e.hash)));
  const missing = db.prepare(`SELECT DISTINCT hash FROM covers WHERE hash IS NOT NULL AND length(data) > 0`).all()
    .map((r) => r.hash).filter((h) => !have.has(h));
  const one = db.prepare('SELECT mime, data FROM covers WHERE hash = ? AND length(data) > 0 LIMIT 1');
  let i = 0;
  const added = writePacks(dir, key, () => {
    while (i < missing.length) {
      const hash = missing[i++];
      const row = one.get(hash);
      if (row) return { hash, mime: row.mime, data: Buffer.from(row.data) };
    }
    return null;
  });
  const removed = compact(db, dir, key, now);
  packs = listPacks(dir, key);
  return { added: missing.length, packs: packs.length, removed };
}

/**
 * Ménage : les lots qui contiennent surtout des images plus utilisées, ou trop de petits lots, sont réécrits
 * en un seul (seulement les images utiles), puis supprimés. Les lots d'une autre clé (ancienne BCD) partent après 6 mois.
 */
function compact(db, dir, key, now) {
  const limit = new Date(now.getTime() - KEEP_DAYS * 86400000).toISOString().slice(0, 19).replace('T', ' ');
  db.prepare('DELETE FROM cover_history WHERE gone_at < ?').run(limit);
  const live = new Set([
    ...db.prepare('SELECT hash FROM covers WHERE hash IS NOT NULL').all().map((r) => r.hash),
    ...db.prepare('SELECT hash FROM cover_history').all().map((r) => r.hash),
  ]);
  const packs = listPacks(dir, key);
  const seen = new Set();
  const stats = packs.sort((a, b) => a.mtime - b.mtime).map((p) => {
    let dead = 0;
    for (const e of p.entries) {
      // Une image présente dans deux lots ne compte qu'une fois (lot écrit deux fois après une coupure)
      if (!live.has(e.hash) || seen.has(e.hash)) dead += e.size;
      seen.add(e.hash);
    }
    return { ...p, dead, total: p.entries.reduce((s, e) => s + e.size, 0) };
  });
  const tooMany = stats.length > MAX_PACKS;
  const chosen = stats.filter((p) => p.dead > p.total * 0.3 || (tooMany && p.size < SMALL_PACK));
  let removed = 0;
  if (chosen.length && !(chosen.length === 1 && chosen[0].dead === 0)) {
    // Les images utiles des lots choisis, sans doublon et absentes des lots gardés
    const kept = new Set(stats.filter((p) => !chosen.includes(p)).flatMap((p) => p.entries.map((e) => e.hash)));
    const images = [];
    let size = 0;
    const flushAll = () => {
      writePacks(dir, key, () => images.shift() ?? null);
      size = 0;
    };
    for (const p of chosen) {
      eachImage(p.file, key, null, (img) => {
        if (!live.has(img.hash) || kept.has(img.hash)) return;
        kept.add(img.hash);
        images.push(img);
        size += img.data.length;
        if (size >= PACK_MAX) flushAll();
      });
    }
    flushAll();
    for (const p of chosen) {
      fs.rmSync(p.file, { force: true });
      removed++;
    }
  }
  // Lots d'une autre clé (BCD remplacée par une restauration) : supprimés après 6 mois
  const mine = keyIdOf(key).toString('hex');
  for (const f of fs.readdirSync(dir)) {
    if (!isPackName(f) || f.startsWith(`lot-${mine}-`)) continue;
    try {
      if (now - fs.statSync(path.join(dir, f)).mtimeMs > KEEP_DAYS * 86400000) {
        fs.rmSync(path.join(dir, f), { force: true });
        removed++;
      }
    } catch { /* déjà parti */ }
  }
  return removed;
}

/**
 * Copie la réserve (lots de la clé actuelle) vers une autre (clé USB) : ajoute les lots manquants,
 * puis supprime ceux qui n'existent plus dans l'original. Les lots d'une autre clé ne sont pas touchés.
 */
export function mirrorStore(db, from, to) {
  const kid = keyIdOf(coverKey(db)).toString('hex');
  const re = packPattern(kid);
  fs.mkdirSync(to, { recursive: true });
  const src = new Set(fs.readdirSync(from).filter((f) => re.test(f)));
  const dst = new Set(fs.readdirSync(to).filter((f) => re.test(f)));
  for (const f of src) {
    if (dst.has(f)) continue;
    fs.copyFileSync(path.join(from, f), path.join(to, f + '.part'));
    fs.renameSync(path.join(to, f + '.part'), path.join(to, f));
  }
  for (const f of dst) if (!src.has(f)) fs.rmSync(path.join(to, f), { force: true });
  return { copied: [...src].filter((f) => !dst.has(f)).length };
}

/** Lots de la clé actuelle d'une réserve, avec leur taille (pour la copie vers le Nuage). */
export function packFiles(db, dir) {
  if (!dir || !fs.existsSync(dir)) return [];
  const re = packPattern(keyIdOf(coverKey(db)).toString('hex'));
  return fs.readdirSync(dir).filter((f) => re.test(f)).map((name) => ({ name, file: path.join(dir, name), size: fs.statSync(path.join(dir, name)).size }));
}

export const isPackFor = (db) => {
  const re = packPattern(keyIdOf(coverKey(db)).toString('hex'));
  return (name) => re.test(name);
};

/* ---------- Sauvegardes sans images ---------- */

/** Base « allégée » : images des couvertures retirées (les empreintes restent). `file` doit être une copie. */
export function stripCovers(file) {
  const bk = new DatabaseSync(file);
  try {
    bk.exec(`UPDATE covers SET data = X'' WHERE hash IS NOT NULL`);
    bk.exec('VACUUM');
  } finally {
    bk.close();
  }
}

/** Nombre de couvertures dont l'image est à récupérer dans une réserve. */
export const missingCount = (db) => db.prepare('SELECT COUNT(*) AS n FROM covers WHERE length(data) = 0').get().n;

/**
 * Remet dans la base les images qui manquent (sauvegarde sans images), depuis les réserves données (dossiers),
 * dans l'ordre. Renvoie le nombre d'images retrouvées.
 */
export function fillFromStores(db, dirs) {
  if (!missingCount(db)) return 0;
  const key = coverKey(db);
  let found = 0;
  const update = db.prepare(`UPDATE covers SET data = ? WHERE hash = ? AND length(data) = 0`);
  for (const dir of dirs.filter(Boolean)) {
    const need = new Set(db.prepare('SELECT DISTINCT hash FROM covers WHERE length(data) = 0').all().map((r) => r.hash));
    if (!need.size) break;
    for (const p of listPacks(dir, key)) {
      const entries = p.entries.filter((e) => need.has(e.hash));
      if (!entries.length) continue;
      eachImage(p.file, key, entries, (img) => {
        if (!need.has(img.hash)) return;
        found += Number(update.run(img.data, img.hash).changes);
        need.delete(img.hash);
      });
    }
  }
  return found;
}

/**
 * Dernière étape : les couvertures introuvables dans les réserves sont retirées. Celles venues d'Internet
 * seront cherchées à nouveau ; les photos faites à la main sont perdues. Renvoie { refetch, lost }.
 */
export function dropMissingCovers(db) {
  const rows = db.prepare('SELECT document_id, source FROM covers WHERE length(data) = 0').all();
  for (const r of rows) {
    db.prepare('DELETE FROM covers WHERE document_id = ?').run(r.document_id);
    db.prepare('UPDATE documents SET cover_url = NULL, cover_tried_at = NULL WHERE id = ?').run(r.document_id);
  }
  return { refetch: rows.filter((r) => r.source === 'internet').length, lost: rows.filter((r) => r.source !== 'internet').length };
}

export const tmpDir = (label = 'couvertures') => fs.mkdtempSync(path.join(os.tmpdir(), `bcd-${label}-`));
