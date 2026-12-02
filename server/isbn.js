/** Outils ISBN / EAN. */

export function cleanIsbn(raw) {
  return String(raw ?? '').toUpperCase().replace(/[^0-9X]/g, '');
}

export function isValidIsbn10(s) {
  if (!/^\d{9}[\dX]$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 10; i++) sum += (s[i] === 'X' ? 10 : Number(s[i])) * (10 - i);
  return sum % 11 === 0;
}

export function isValidEan13(s) {
  if (!/^\d{13}$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(s[i]) * (i % 2 ? 3 : 1);
  return (10 - (sum % 10)) % 10 === Number(s[12]);
}

export function isbn10to13(s) {
  const base = '978' + s.slice(0, 9);
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(base[i]) * (i % 2 ? 3 : 1);
  return base + ((10 - (sum % 10)) % 10);
}

/** Renvoie l'ISBN-13 / EAN normalisé, ou null si invalide. */
export function toIsbn13(raw) {
  const s = cleanIsbn(raw);
  if (s.length === 10 && isValidIsbn10(s)) return isbn10to13(s);
  if (s.length === 13 && isValidEan13(s)) return s;
  return null;
}

/**
 * ISBN à 10 chiffres d'un ISBN-13 en 978 (null pour 979, qui n'en a pas).
 * Les livres d'avant 2007 ne sont souvent connus que sous cette forme (notices anciennes de la BnF).
 */
export function isbn13to10(isbn13) {
  if (!/^978\d{10}$/.test(isbn13 ?? '')) return null;
  const core = isbn13.slice(3, 12);
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += (10 - i) * Number(core[i]);
  const check = (11 - (sum % 11)) % 11;
  return core + (check === 10 ? 'X' : String(check));
}

/* ----- Magazines : ISSN et code-barres de presse (EAN en 977) ----- */

/** Clé de contrôle d'un ISSN à partir de ses 7 premiers chiffres. */
export function issnCheck(d7) {
  let sum = 0;
  for (let i = 0; i < 7; i++) sum += Number(d7[i]) * (8 - i);
  const c = (11 - (sum % 11)) % 11;
  return c === 10 ? 'X' : String(c);
}

/**
 * Code de magazine : code-barres de presse « 977 » + 7 chiffres de l'ISSN + variante + clé, parfois suivi d'un
 * code additionnel de 2 ou 5 chiffres (souvent le numéro), ou ISSN tapé (« 1234-5678 »).
 * Renvoie { issn: '1234-5678', digits: '1234567', ean, addon } ou null.
 */
export function parseIssn(raw) {
  const s = cleanIsbn(raw);
  const m = s.match(/^(977\d{10})(\d{2}|\d{5})?$/);
  if (m && isValidEan13(m[1])) {
    const d7 = m[1].slice(3, 10);
    return { issn: `${d7.slice(0, 4)}-${d7.slice(4)}${issnCheck(d7)}`, digits: d7, ean: m[1], addon: m[2] ?? null };
  }
  const t = String(raw ?? '').trim().toUpperCase().match(/^(\d{4})-?(\d{3})([\dX])$/);
  if (t && issnCheck(t[1] + t[2]) === t[3]) return { issn: `${t[1]}-${t[2]}${t[3]}`, digits: t[1] + t[2], ean: null, addon: null };
  return null;
}

/** Les 7 chiffres d'ISSN d'un document enregistré (EAN 977 ou ISSN), ou null. */
export function issnDigitsOf(stored) {
  const s = cleanIsbn(stored);
  if (/^977\d{10}$/.test(s)) return s.slice(3, 10);
  if (/^\d{7}[\dX]$/.test(s) && issnCheck(s.slice(0, 7)) === s[7]) return s.slice(0, 7);
  return null;
}
