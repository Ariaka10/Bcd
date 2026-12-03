/**
 * Sauvegarde en ligne, toujours chiffrée : le fichier quitte l'ordinateur illisible sans la phrase secrète de l'école.
 *
 * Destination : le « Nuage » d'apps.education.fr, en WebDAV avec un mot de passe d'application.
 * Les images des couvertures (réserve chiffrée, voir cover-store.js) sont copiées dans le sous-dossier « Couvertures » :
 * seules les nouvelles partent à chaque envoi.
 *
 * Format .bcdx : « BCDX » + version (1 octet) + sel scrypt (16) + nonce (12) + base compressée (gzip) chiffrée en AES-256-GCM + étiquette (16).
 * L'en-tête est authentifié. La clé est tirée de la phrase secrète par scrypt, avec un sel propre à l'école.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { HttpError, randomToken } from './util.js';
import { lightSnapshot, inspectBackup, checkBackup, contentsOf } from './backup.js';
import { STORE_FOLDER, packFiles, isPackFor } from './cover-store.js';

const MAGIC = Buffer.from('BCDX');
const VERSION = 1;
const HEADER = MAGIC.length + 1 + 16 + 12; // 33 octets
const TAG = 16;
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export const PREFIX = 'bcd-enligne';
export const KEEP_CHOICES = [5, 10, 20, 30];
export const KEEP_DEFAULT = 10;

export const SAFETY_DAYS = 14; // filet de sécurité : une copie ancienne toutes les deux semaines…
export const SAFETY_MONTHS = 6; // … sur les 6 derniers mois

const dayOf = (name) => name.match(/_(\d{4}-\d{2}-\d{2})_/)?.[1] ?? null;

/**
 * Copies qu'on peut supprimer. On garde :
 *  - une copie par jour (la dernière de la journée) pour les `days` derniers jours d'utilisation :
 *    fermer BCD trois fois dans la journée ne fait pas disparaître plus vite les jours précédents ;
 *  - plus ancien : une copie toutes les deux semaines sur 6 mois, au cas où une erreur serait remarquée tard.
 */
export function toPrune(items, days, now = new Date()) {
  const sorted = [...items].sort((a, b) => b.name.localeCompare(a.name)); // le nom contient la date et l'heure
  const kept = new Set();
  const periods = new Set();
  const limit = new Date(now);
  limit.setMonth(limit.getMonth() - SAFETY_MONTHS);
  const out = [];
  for (const f of sorted) {
    const day = dayOf(f.name) ?? f.name;
    if (kept.has(day)) { out.push(f); continue; }
    if (kept.size < days) { kept.add(day); continue; }
    // Au-delà : la plus récente de chaque période de deux semaines, si elle a moins de 6 mois
    const t = Date.parse(day + 'T12:00:00');
    const period = Number.isNaN(t) ? null : Math.floor(t / (SAFETY_DAYS * 86400000));
    if (period != null && t >= limit && !periods.has(period)) { periods.add(period); kept.add(day); continue; }
    out.push(f);
  }
  return out;
}
export const FOLDER = 'BCD-sauvegardes';
export const MIN_PASSPHRASE = 12;

/* ---------- Chiffrement ---------- */

/** Phrase secrète → clé AES-256. Espaces, tirets, majuscules et minuscules sans importance (fiche recopiée à la main). */
export function normalizePassphrase(p) {
  return String(p ?? '').normalize('NFC').toLowerCase().replace(/[\s\-‐-―]+/g, '');
}

export function deriveKey(passphrase, salt) {
  return crypto.scryptSync(normalizePassphrase(passphrase), salt, 32, SCRYPT);
}

/** Empreinte de la clé, gardée dans les paramètres pour reconnaître la bonne phrase (ne permet pas de la retrouver). */
export function keyCheck(key) {
  return crypto.createHmac('sha256', key).update('bcd-cle-de-sauvegarde').digest('hex');
}

/** Phrase proposée : 5 groupes de 4 caractères sans confusion possible (0/O, 1/I/L), environ 100 bits. */
export function suggestPassphrase() {
  const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const groups = [];
  for (let g = 0; g < 5; g++) {
    let s = '';
    for (let i = 0; i < 4; i++) s += A[crypto.randomInt(A.length)];
    groups.push(s);
  }
  return groups.join('-');
}

export function isEncrypted(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const head = Buffer.alloc(MAGIC.length);
    fs.readSync(fd, head, 0, head.length, 0);
    return head.equals(MAGIC);
  } finally {
    fs.closeSync(fd);
  }
}

/** Sel d'un fichier chiffré (pour retrouver la clé à partir de la phrase). */
export function saltOf(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const head = Buffer.alloc(HEADER);
    if (fs.readSync(fd, head, 0, HEADER, 0) < HEADER || !head.subarray(0, 4).equals(MAGIC)) {
      throw new HttpError(400, 'Ce fichier n\'est pas une sauvegarde chiffrée BCD');
    }
    if (head[4] !== VERSION) throw new HttpError(400, 'Sauvegarde faite par une version plus récente de BCD : mettez BCD à jour');
    return head.subarray(5, 21);
  } finally {
    fs.closeSync(fd);
  }
}

/** Base SQLite → fichier .bcdx (compressé puis chiffré). */
export async function encryptFile(src, dest, key, salt) {
  const iv = crypto.randomBytes(12);
  const header = Buffer.concat([MAGIC, Buffer.from([VERSION]), salt, iv]);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(header);
  const tmp = dest + '.part';
  fs.writeFileSync(tmp, header);
  await pipeline(fs.createReadStream(src), zlib.createGzip({ level: 6 }), cipher, fs.createWriteStream(tmp, { flags: 'a' }));
  fs.appendFileSync(tmp, cipher.getAuthTag());
  fs.renameSync(tmp, dest);
  return dest;
}

/** Fichier .bcdx → base SQLite. Mauvaise phrase ou fichier modifié : erreur claire, rien n'est écrit. */
export async function decryptFile(src, dest, key) {
  const size = fs.statSync(src).size;
  if (size < HEADER + TAG) throw new HttpError(400, 'Sauvegarde chiffrée incomplète');
  const fd = fs.openSync(src, 'r');
  const header = Buffer.alloc(HEADER);
  const tag = Buffer.alloc(TAG);
  fs.readSync(fd, header, 0, HEADER, 0);
  fs.readSync(fd, tag, 0, TAG, size - TAG);
  fs.closeSync(fd);
  saltOf(src); // vérifie l'en-tête
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, header.subarray(21, 33));
  decipher.setAAD(header);
  decipher.setAuthTag(tag);
  const tmp = dest + '.part';
  try {
    const body = size - TAG > HEADER
      ? fs.createReadStream(src, { start: HEADER, end: size - TAG - 1 })
      : Readable.from([]);
    await pipeline(body, decipher, zlib.createGunzip(), fs.createWriteStream(tmp));
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    if (/auth|unsupported state/i.test(e.message) || /^Z_/.test(e.code ?? '')) throw new HttpError(400, 'Phrase secrète incorrecte (ou fichier abîmé)', 'bad_passphrase');
    throw new HttpError(400, 'Sauvegarde chiffrée illisible : ' + e.message);
  }
  fs.renameSync(tmp, dest);
  return dest;
}

/* ---------- WebDAV (Nextcloud) ---------- */

/**
 * Adresse WebDAV complète, à partir de ce que l'utilisateur a collé :
 * « nuage03.apps.education.fr » ou l'adresse affichée dans Fichiers → Paramètres de fichiers → WebDAV.
 */
export function davBase(input, user) {
  let s = String(input ?? '').trim();
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  let u;
  try {
    u = new URL(s);
  } catch {
    throw new HttpError(400, 'Adresse du Nuage invalide');
  }
  const local = ['localhost', '127.0.0.1'].includes(u.hostname);
  if (u.protocol !== 'https:' && !local) throw new HttpError(400, 'L\'adresse du Nuage doit commencer par https://');
  if (!/\/remote\.php\//.test(u.pathname)) {
    if (!user) throw new HttpError(400, 'Identifiant manquant');
    u.pathname = `/remote.php/dav/files/${encodeURIComponent(user)}/`;
  }
  if (!u.pathname.endsWith('/')) u.pathname += '/';
  u.search = '';
  u.hash = '';
  return u.toString();
}

/**
 * Seul le Nuage d'apps.education.fr (Éducation nationale, hébergé en France) est accepté : https, adresse en
 * « …apps.education.fr », port habituel. `allowLocal` : faux Nuage des tests automatiques, sur cet ordinateur.
 */
export function isNuageUrl(url, { allowLocal = false } = {}) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.username || u.password) return false;
  if (allowLocal && ['localhost', '127.0.0.1'].includes(u.hostname)) return true;
  return u.protocol === 'https:' && !u.port && (u.hostname === 'apps.education.fr' || u.hostname.endsWith('.apps.education.fr'));
}

export const NOT_NUAGE = 'Seul le Nuage d\'apps.education.fr est accepté (adresse en « …apps.education.fr »)';

function davError(status, what) {
  if (status === 401 || status === 403) {
    return new HttpError(400, 'Le Nuage refuse l\'identifiant ou le mot de passe d\'application', 'cloud_auth');
  }
  if (status === 404) return new HttpError(400, 'Adresse du Nuage introuvable : vérifiez l\'adresse WebDAV', 'cloud_url');
  if (status === 507) return new HttpError(400, 'Le Nuage est plein : libérez de la place', 'cloud_full');
  return new HttpError(400, `Le Nuage a répondu ${status} (${what})`, 'cloud_http');
}

export function createDavClient({ url, user, password, fetchImpl = fetch, timeoutMs = 120000, allowLocal = false }) {
  if (!isNuageUrl(url, { allowLocal })) throw new HttpError(400, NOT_NUAGE, 'cloud_not_nuage');
  const auth = 'Basic ' + Buffer.from(`${user}:${password}`).toString('base64');
  return davFolder(new URL(FOLDER + '/', url).toString(), { url, auth, fetchImpl, timeoutMs });
}

function davFolder(folder, { url, auth, fetchImpl, timeoutMs }) {
  const call = async (method, target, { body, headers = {}, ok = [200, 201, 204, 207] } = {}) => {
    let res;
    try {
      // redirect: 'error' : le mot de passe n'est jamais envoyé ailleurs que sur le Nuage, même s'il redirige
      res = await fetchImpl(target, { method, body, redirect: 'error', headers: { Authorization: auth, ...headers }, signal: AbortSignal.timeout(timeoutMs) });
    } catch (e) {
      throw new HttpError(400, `Pas de connexion au Nuage (${e.cause?.code ?? e.name ?? e.message})`, 'cloud_offline');
    }
    if (!ok.includes(res.status)) {
      await res.arrayBuffer().catch(() => {});
      throw davError(res.status, method);
    }
    return res;
  };
  const fileUrl = (name) => folder + encodeURIComponent(name);
  return {
    folder,
    /** Sous-dossier (« Couvertures ») : mêmes opérations. */
    child(name) {
      return davFolder(folder + encodeURIComponent(name) + '/', { url, auth, fetchImpl, timeoutMs });
    },
    /** Crée ce dossier s'il n'existe pas (le dossier parent doit exister). */
    async ensureSelf() {
      await (await call('MKCOL', folder, { ok: [201, 405] })).arrayBuffer();
    },
    /** Vérifie l'accès et crée le dossier BCD-sauvegardes s'il n'existe pas. */
    async ensureFolder() {
      await (await call('PROPFIND', url, { headers: { Depth: '0' } })).arrayBuffer();
      // 405 : le dossier existe déjà
      await (await call('MKCOL', folder, { ok: [201, 405] })).arrayBuffer();
    },
    async list(accept = isCopyName) {
      const res = await call('PROPFIND', folder, {
        headers: { Depth: '1', 'Content-Type': 'application/xml' },
        body: '<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:getlastmodified/><d:getcontentlength/></d:prop></d:propfind>',
      });
      return parsePropfind(await res.text(), accept);
    },
    async put(name, data) {
      await (await call('PUT', fileUrl(name), { body: data, headers: { 'Content-Type': 'application/octet-stream' } })).arrayBuffer();
    },
    async get(name) {
      return Buffer.from(await (await call('GET', fileUrl(name))).arrayBuffer());
    },
    /** Téléchargement écrit directement dans un fichier (lots de couvertures de plusieurs Mo). */
    async download(name, file) {
      const res = await call('GET', fileUrl(name));
      await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(file));
    },
    async remove(name) {
      await (await call('DELETE', fileUrl(name), { ok: [200, 204, 404] })).arrayBuffer();
    },
  };
}

const isCopyName = (name) => name.startsWith(PREFIX + '_') && name.endsWith('.bcdx');

/** Réponse PROPFIND → [{ name, size, date }] des fichiers retenus par `accept` (préfixes d'espace de noms quelconques). */
export function parsePropfind(xml, accept = isCopyName) {
  const out = [];
  for (const block of xml.split(/<(?:[\w-]+:)?response[\s>]/).slice(1)) {
    const tag = (t) => block.match(new RegExp(`<(?:[\\w-]+:)?${t}[^>]*>([^<]*)<`))?.[1];
    const href = tag('href');
    if (!href) continue;
    const name = decodeURIComponent(href.replace(/\/$/, '').split('/').pop());
    if (!accept(name)) continue;
    const date = tag('getlastmodified');
    out.push({ name, size: Number(tag('getcontentlength') ?? 0), date: date ? new Date(date).toISOString() : null });
  }
  return out.sort((a, b) => b.name.localeCompare(a.name));
}

/* ---------- Service ---------- */

function stamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}h${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** Coffre en mémoire (version web et tests) ; l'application Windows fournit un coffre chiffré par Windows. */
export function memorySecrets() {
  const m = new Map();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => (v == null ? m.delete(k) : m.set(k, v)) };
}

/**
 * @param db base BCD
 * @param secrets coffre { get, set } pour la clé et le mot de passe du Nuage (jamais dans la base, donc jamais dans les sauvegardes)
 * @param fetchImpl fetch (celui d'Electron dans l'application, pour passer par le proxy de l'école)
 */
export function createCloudBackup(db, { secrets = memorySecrets(), fetchImpl = (...a) => fetch(...a), tmpDir = os.tmpdir(), now = () => new Date(), allowLocal = false, coverStore = null } = {}) {
  const get = (k) => db.prepare('SELECT value FROM settings WHERE key = ?').get(k)?.value ?? '';
  const set = (k, v) => db.prepare(`INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(k, v == null ? '' : String(v));
  const tmp = (ext) => path.join(tmpDir, `bcd-${randomToken().slice(0, 12)}${ext}`);
  let running = null;

  const key = () => {
    const hex = secrets.get('cloud_key');
    if (!hex || !get('cloud_salt')) return null;
    const k = Buffer.from(hex, 'hex');
    return keyCheck(k) === get('cloud_key_check') ? k : null;
  };
  const dav = () => {
    const url = get('cloud_webdav_url');
    const password = secrets.get('cloud_webdav_password');
    return url && password ? createDavClient({ url, user: get('cloud_webdav_user'), password, fetchImpl, allowLocal }) : null;
  };
  // Par défaut, BCD demande avant de supprimer les anciennes copies
  const autoPrune = () => get('cloud_prune_mode') === 'auto';
  const keepDays = () => (KEEP_CHOICES.includes(Number(get('cloud_keep_days'))) ? Number(get('cloud_keep_days')) : KEEP_DEFAULT);
  const daysSince = (iso) => (iso ? Math.floor((now() - Date.parse(iso)) / 86400000) : null);

  function status() {
    const k = key();
    const webdavUrl = get('cloud_webdav_url');
    const lastOk = get('cloud_webdav_last_ok') || null;
    const active = get('cloud_active') === '1';
    return {
      // Interrupteur : désactivée, rien n'est envoyé ni rappelé, mais les réglages sont gardés
      active,
      configured: Boolean(webdavUrl),
      key_set: Boolean(get('cloud_key_check')),
      key_ok: Boolean(k),
      key_set_at: get('cloud_key_set_at') || null,
      webdav: webdavUrl ? {
        url: webdavUrl,
        user: get('cloud_webdav_user'),
        has_password: Boolean(secrets.get('cloud_webdav_password')),
        last_ok: get('cloud_webdav_last_ok') || null,
        last_error: get('cloud_webdav_last_error') || null,
        last_try: get('cloud_webdav_last_try') || null,
        // Adresse enregistrée avant la 1.9.5 (autre Nextcloud) : plus utilisée
        allowed: isNuageUrl(webdavUrl, { allowLocal }),
      } : null,
      enabled: active && Boolean(webdavUrl),
      last_ok: lastOk,
      days_since: daysSince(lastOk),
      keep_days: keepDays(),
      auto_prune: autoPrune(),
      // Anciennes copies en attente de l'accord de l'administrateur (mode « me demander »)
      prune_pending: autoPrune() ? 0 : Number(get('cloud_prune_webdav') || 0) * Boolean(webdavUrl),
      prune_snoozed_until: get('cloud_prune_snooze') || null,
      running: Boolean(running),
    };
  }

  /** Nombre de jours d'utilisation gardés en ligne (une copie par jour). */
  function setKeep(n) {
    n = Number(n);
    if (!KEEP_CHOICES.includes(n)) throw new HttpError(400, 'Nombre de copies à garder invalide');
    set('cloud_keep_days', String(n));
    return status();
  }

  /** Anciennes copies supprimables, destination par destination (listées à l'instant). */
  async function pruneCandidates() {
    const st = status();
    const out = [];
    if (st.webdav) {
      const c = dav();
      if (c) for (const f of toPrune(await c.list(), keepDays(), now())) out.push({ source: 'webdav', ...f });
    }
    return out;
  }

  /** Suppression demandée par l'administrateur (et, s'il le souhaite, automatique ensuite). */
  async function prune({ auto = false } = {}) {
    const items = await pruneCandidates();
    const c = dav();
    for (const f of items) await c.remove(f.name);
    set('cloud_prune_webdav', 0);
    set('cloud_prune_snooze', '');
    if (auto) set('cloud_prune_mode', 'auto');
    return { deleted: items.length, ...status() };
  }

  /** « Plus tard » : on ne redemande pas avant 7 jours. */
  function snoozePrune(days = 7) {
    set('cloud_prune_snooze', new Date(now().getTime() + days * 86400000).toISOString());
    return status();
  }

  function setPruneMode(mode) {
    if (!['ask', 'auto'].includes(mode)) throw new HttpError(400, 'Choix inconnu');
    set('cloud_prune_mode', mode);
    return status();
  }

  /** Interrupteur de la sauvegarde en ligne. */
  function setActive(on) {
    set('cloud_active', on ? '1' : '0');
    return status();
  }

  /** Choisit (ou change) la phrase secrète. Les copies déjà envoyées gardent l'ancienne phrase. */
  function setPassphrase(passphrase) {
    const p = normalizePassphrase(passphrase);
    if (p.length < MIN_PASSPHRASE) throw new HttpError(400, `La phrase secrète doit faire au moins ${MIN_PASSPHRASE} caractères`);
    const salt = crypto.randomBytes(16);
    const k = deriveKey(p, salt);
    set('cloud_salt', salt.toString('hex'));
    set('cloud_key_check', keyCheck(k));
    set('cloud_key_set_at', now().toISOString());
    secrets.set('cloud_key', k.toString('hex'));
    return status();
  }

  /** Phrase ressaisie sur cet ordinateur (après une restauration, un changement de PC…) : vérifiée, puis gardée. */
  function unlock(passphrase) {
    const salt = get('cloud_salt');
    if (!salt) throw new HttpError(400, 'Aucune phrase secrète n\'a encore été choisie');
    const k = deriveKey(passphrase, Buffer.from(salt, 'hex'));
    if (keyCheck(k) !== get('cloud_key_check')) throw new HttpError(400, 'Phrase secrète incorrecte', 'bad_passphrase');
    secrets.set('cloud_key', k.toString('hex'));
    return status();
  }

  async function configureWebdav({ url, user, password }) {
    if (!String(url ?? '').trim()) {
      for (const k of ['cloud_webdav_url', 'cloud_webdav_user', 'cloud_webdav_last_ok', 'cloud_webdav_last_error', 'cloud_webdav_last_try']) set(k, '');
      secrets.set('cloud_webdav_password', null);
      return status();
    }
    user = String(user ?? '').trim();
    if (!user) throw new HttpError(400, 'Identifiant manquant');
    const full = davBase(url, user);
    const pwd = String(password ?? '') || (full === get('cloud_webdav_url') ? secrets.get('cloud_webdav_password') : '');
    if (!pwd) throw new HttpError(400, 'Mot de passe d\'application manquant');
    await createDavClient({ url: full, user, password: pwd, fetchImpl, allowLocal }).ensureFolder();
    set('cloud_webdav_url', full);
    set('cloud_webdav_user', user);
    set('cloud_webdav_last_error', '');
    secrets.set('cloud_webdav_password', pwd);
    return status();
  }

  const hasData = () => db.prepare('SELECT (SELECT COUNT(*) FROM documents) + (SELECT COUNT(*) FROM users) AS n').get().n > 0;

  /**
   * Envoie une copie chiffrée vers le Nuage. Les erreurs sont notées (statut), jamais levées,
   * sauf si `strict` (bouton « Envoyer maintenant »).
   */
  async function run({ strict = false } = {}) {
    if (running) return running;
    running = (async () => {
      const k = key();
      const st = status();
      if (!st.enabled) {
        if (strict) throw new HttpError(400, st.active ? 'Nuage pas encore connecté' : 'Sauvegarde en ligne désactivée');
        return st;
      }
      if (!k) {
        if (strict) throw new HttpError(400, 'Phrase secrète à saisir sur cet ordinateur', 'no_key');
        return st;
      }
      if (!hasData()) return st;
      // Copie sans les images des couvertures si la réserve existe : elles partent à part (seulement les nouvelles)
      const raw = lightSnapshot(db, tmp('.sqlite'), { coverStore });
      const name = `${PREFIX}_${stamp(now())}.bcdx`;
      const enc = tmp('.bcdx');
      const errors = [];
      try {
        await encryptFile(raw, enc, k, Buffer.from(get('cloud_salt'), 'hex'));
        if (st.webdav) {
          set('cloud_webdav_last_try', now().toISOString());
          try {
            const c = dav();
            if (!c) throw new HttpError(400, 'Mot de passe d\'application à saisir sur cet ordinateur', 'cloud_auth');
            await c.ensureFolder();
            // Les lots de couvertures d'abord : la copie envoyée ensuite ne fait référence qu'à des images déjà en ligne
            const store = coverStore ? c.child(STORE_FOLDER) : null;
            let stale = [];
            if (store) {
              await store.ensureSelf();
              const local = packFiles(db, coverStore);
              const remote = await store.list(isPackFor(db));
              const have = new Set(remote.map((f) => f.name));
              for (const p of local) if (!have.has(p.name)) await store.put(p.name, await fs.openAsBlob(p.file));
              const mine = new Set(local.map((p) => p.name));
              stale = remote.filter((f) => !mine.has(f.name));
            }
            // Envoyé depuis le fichier, sans le charger en mémoire
            await c.put(name, await fs.openAsBlob(enc));
            const all = await c.list();
            if (!all.some((f) => f.name === name)) throw new HttpError(400, 'Le fichier envoyé n\'apparaît pas dans le Nuage');
            // Lots réécrits sur l'ordinateur (ménage de la réserve) : leurs images utiles sont dans les nouveaux
            for (const f of stale) await store.remove(f.name);
            const old = toPrune(all, keepDays(), now());
            if (autoPrune()) for (const f of old) await c.remove(f.name);
            set('cloud_prune_webdav', autoPrune() ? 0 : old.length);
            set('cloud_webdav_last_ok', now().toISOString());
            set('cloud_webdav_last_error', '');
          } catch (e) {
            set('cloud_webdav_last_error', e.message);
            errors.push('Nuage : ' + e.message);
          }
        }
      } finally {
        fs.rmSync(raw, { force: true });
        fs.rmSync(enc, { force: true });
      }
      if (strict && errors.length) throw new HttpError(400, errors.join(' — '));
      return status();
    })();
    try {
      return await running;
    } finally {
      running = null;
    }
  }

  /**
   * Liste des copies en ligne. `access` permet de lister un Nuage pas encore enregistré (restauration sur un PC neuf).
   */
  async function list(source, access) {
    if (source !== 'webdav') throw new HttpError(400, 'Source inconnue');
    const c = access?.url ? createDavClient({ url: davBase(access.url, access.user), user: access.user, password: access.password, fetchImpl, allowLocal }) : dav();
    if (!c) throw new HttpError(400, 'Nuage non configuré');
    return c.list();
  }

  /** Copie en ligne → base SQLite temporaire déchiffrée (à supprimer par l'appelant). */
  async function fetchCopy(source, name, passphrase, access) {
    name = path.basename(String(name ?? ''));
    if (!name.startsWith(PREFIX + '_') || !name.endsWith('.bcdx')) throw new HttpError(400, 'Nom de sauvegarde invalide');
    const enc = tmp('.bcdx');
    try {
      if (source !== 'webdav') throw new HttpError(400, 'Source inconnue');
      const c = access?.url ? createDavClient({ url: davBase(access.url, access.user), user: access.user, password: access.password, fetchImpl, allowLocal }) : dav();
      if (!c) throw new HttpError(400, 'Nuage non configuré');
      fs.writeFileSync(enc, await c.get(name));
      return await openEncrypted(enc, passphrase);
    } finally {
      fs.rmSync(enc, { force: true });
    }
  }

  /** Fichier .bcdx → base temporaire. Sans phrase : la clé gardée sur ce PC, si c'est la même. */
  async function openEncrypted(file, passphrase) {
    const salt = saltOf(file);
    let k;
    if (passphrase) k = deriveKey(passphrase, salt);
    else if (key() && get('cloud_salt') === salt.toString('hex')) k = key();
    else throw new HttpError(400, 'Phrase secrète nécessaire pour ouvrir cette sauvegarde', 'need_passphrase');
    const out = await decryptFile(file, tmp('.sqlite'), k);
    try {
      inspectBackup(out);
    } catch (e) {
      fs.rmSync(out, { force: true });
      throw e;
    }
    return out;
  }

  /**
   * Lots de couvertures du Nuage pour la clé de la base actuelle (après une restauration), téléchargés dans un dossier
   * temporaire (à supprimer par l'appelant). null si le Nuage n'est pas accessible ou n'en a pas.
   */
  async function fetchCoverStore(access) {
    const c = access?.url ? createDavClient({ url: davBase(access.url, access.user), user: access.user, password: access.password, fetchImpl, allowLocal }) : dav();
    if (!c) return null;
    const store = c.child(STORE_FOLDER);
    let names;
    try {
      names = await store.list(isPackFor(db));
    } catch (e) {
      if (e.code === 'cloud_url') return null; // pas de dossier Couvertures
      throw e;
    }
    if (!names.length) return null;
    const dir = fs.mkdtempSync(path.join(tmpDir, 'bcd-couvertures-'));
    try {
      for (const f of names) await store.download(f.name, path.join(dir, f.name));
    } catch (e) {
      fs.rmSync(dir, { recursive: true, force: true });
      throw e;
    }
    return dir;
  }

  async function check(source, name, passphrase, access, coverStores = []) {
    const file = await fetchCopy(source, name, passphrase, access);
    try {
      return { ...checkBackup(file, { coverStores }), name, current: contentsOf(db) };
    } finally {
      fs.rmSync(file, { force: true });
    }
  }

  /**
   * Après une restauration, les paramètres viennent de la sauvegarde (sel, empreinte de la clé, adresse du Nuage) :
   * la phrase qui vient de servir est gardée si c'est la bonne, et l'accès au Nuage utilisé aussi.
   */
  function adoptAfterRestore(passphrase, access) {
    if (passphrase) {
      try {
        unlock(passphrase);
      } catch { /* sauvegarde faite avec une autre phrase : elle sera redemandée */ }
    }
    if (access?.url && access.password && isNuageUrl(davBase(access.url, access.user), { allowLocal })) {
      set('cloud_webdav_url', davBase(access.url, access.user));
      set('cloud_webdav_user', access.user);
      secrets.set('cloud_webdav_password', access.password);
    }
  }

  /** Vérifie toutes les heures ; envoie si la dernière copie réussie date de plus de `hours`. */
  function startSchedule({ hours = 24, everyMinutes = 60, firstDelayMs = 120000, onError = console.error } = {}) {
    const tick = async () => {
      try {
        const st = status();
        if (!st.enabled || !st.key_ok) return;
        const last = st.webdav?.last_ok;
        const lastTry = st.webdav?.last_try;
        // Pas plus d'un essai par heure en cas d'échec (Nuage injoignable…)
        if (lastTry && now() - Date.parse(lastTry) < 55 * 60000 && st.webdav?.last_error) return;
        if (!last || now() - Date.parse(last) >= hours * 3600000) await run();
      } catch (e) {
        onError(e);
      }
    };
    const first = setTimeout(tick, firstDelayMs);
    const timer = setInterval(tick, everyMinutes * 60000);
    first.unref?.();
    timer.unref?.();
    return () => { clearTimeout(first); clearInterval(timer); };
  }

  return { status, setKeep, pruneCandidates, prune, snoozePrune, setPruneMode, setActive, setPassphrase, unlock, configureWebdav, run, list, fetchCopy, openEncrypted, check, fetchCoverStore, adoptAfterRestore, startSchedule };
}
