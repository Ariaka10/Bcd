import crypto from 'node:crypto';

/** Minuscules, sans accents, espaces simplifiés. */
export function normalize(s) {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/œ/gi, 'oe')
    .replace(/æ/gi, 'ae')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password, stored) {
  if (!stored) return false;
  const [algo, salt, hash] = stored.split('$');
  if (algo !== 'scrypt' || !salt || !hash) return false;
  const test = crypto.scryptSync(String(password), salt, 64);
  const ref = Buffer.from(hash, 'hex');
  return ref.length === test.length && crypto.timingSafeEqual(ref, test);
}

export function randomToken() {
  return crypto.randomBytes(32).toString('hex');
}

/** Date locale au format AAAA-MM-JJ. */
export function localDate(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return localDate(new Date(y, m - 1, d + days));
}

export function daysBetween(fromStr, toStr) {
  const a = new Date(fromStr + 'T00:00:00');
  const b = new Date(toStr + 'T00:00:00');
  return Math.round((b - a) / 86400000);
}

export function nowIso() {
  return new Date().toISOString();
}

export class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    if (code) this.code = code;
  }
}

/**
 * Avatars, rangés par familles pour le choix. Seulement des pictogrammes que Windows 10 affiche (Unicode 11 au plus),
 * aucun visage ni personnage, et aucun des pictogrammes du code secret (pour ne pas les confondre).
 * Les 40 premiers animaux sont ceux des versions précédentes : ne pas en retirer, des élèves les ont déjà.
 */
export const AVATAR_GROUPS = [
  ['Animaux', [
    '🦊', '🐼', '🐨', '🦁', '🐯', '🐸', '🐵', '🐰', '🐻', '🐶',
    '🐱', '🐭', '🐹', '🐷', '🐮', '🐔', '🐧', '🐦', '🦉', '🦄',
    '🐝', '🐞', '🦋', '🐢', '🐙', '🐬', '🐳', '🦈', '🦀', '🐌',
    '🦒', '🦓', '🐘', '🦔', '🦕', '🦖', '🐲', '🦜', '🦩', '🐿️',
    '🐺', '🦌', '🐗', '🐴', '🦘', '🐊', '🦎', '🐍', '🦚', '🦢',
    '🐠', '🦑', '🐋', '🐫', '🦙', '🦝', '🦡', '🐓', '🦆', '🦅',
  ]],
  ['Monstres et espace', ['👻', '🤖', '👽', '👾', '🛸', '☄️', '🌍', '🎃', '⛄', '🧸']],
  ['Véhicules', ['🚗', '🚕', '🚙', '🚌', '🚓', '🚑', '🚒', '🚜', '🏎️', '🚂', '🚁', '✈️', '⛵', '🚤', '🛴', '🏍️']],
  ['Nature', ['🌸', '🌼', '🌷', '🌵', '🌲', '🍄', '🍀', '🍁', '☀️', '❄️', '🌊', '🔥', '⚡', '💧', '🐚']],
  ['Fruits et gourmandises', ['🍓', '🍌', '🍉', '🍒', '🍐', '🍋', '🍍', '🥕', '🌽', '🥨', '🍕', '🧁', '🍩', '🍪', '🍭', '🍫']],
  ['Jeux et musique', ['🏀', '🏈', '🎾', '🏐', '🏓', '🎨', '🎸', '🥁', '🎺', '🎻', '🎲', '🧩', '🎯', '🛹', '🏆', '👑', '💎', '🔮']],
];
export const AVATARS = AVATAR_GROUPS.flatMap(([, list]) => list);

/** Pictogrammes utilisables comme « code secret » des élèves. */
export const CODE_SYMBOLS = ['🍎', '⭐', '🌈', '⚽', '🚀', '🎈', '🌻', '🍦', '🎵', '❤️', '🌙', '🚲'];

/**
 * Avatar tiré au hasard. Avec `taken` (avatars déjà pris dans la classe), on évite les doublons : les élèves se
 * reconnaissent à leur avatar sur l'écran de connexion et au comptoir. Les animaux d'abord, les autres familles ensuite.
 */
export function randomAvatar(taken = []) {
  const used = new Set(taken);
  const animals = AVATAR_GROUPS[0][1].filter((a) => !used.has(a));
  const pool = animals.length ? animals : AVATARS.filter((a) => !used.has(a));
  const list = pool.length ? pool : AVATARS;
  return list[crypto.randomInt(list.length)];
}

/** Avatars des élèves actifs d'une classe (sauf `exceptId`). */
export function classAvatars(db, classId, exceptId = null) {
  if (!classId) return [];
  return db.prepare(`SELECT avatar FROM users WHERE class_id = ? AND active = 1 AND avatar IS NOT NULL AND id != ?`)
    .all(Number(classId), exceptId ?? -1).map((r) => r.avatar);
}
