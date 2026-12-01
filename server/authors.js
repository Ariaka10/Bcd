/**
 * Liste intégrée d'auteurs, d'illustrateurs et d'éditeurs jeunesse (maternelle et élémentaire),
 * tirée des notices de la BnF (Licence Ouverte) : propositions pendant la saisie, sans Internet.
 * Et l'éditeur deviné d'après le début de l'ISBN (978-2-211 → L'École des loisirs).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalize } from './util.js';
import { hyphenateIsbn } from '../public/js/isbn-format.js';

const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data', 'jeunesse.json');

let cache = null;
/** { authors: [{ name, role, key, words }], publishers: [{ name, key, words }], prefixes: { '978-2-211': nom } } */
export function builtinLists() {
  if (cache) return cache;
  let raw = { authors: [], publishers: [], prefixes: {} };
  try { raw = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { /* liste absente : seules les saisies de la BCD sont proposées */ }
  const prep = (name, extra = {}) => {
    const key = normalize(name);
    return { name, key, words: key.split(/[\s,.'-]+/).filter(Boolean), ...extra };
  };
  cache = {
    authors: raw.authors.map(([name, role]) => prep(name, { role })),
    publishers: raw.publishers.map((name) => prep(name)),
    prefixes: raw.prefixes ?? {},
  };
  return cache;
}

/** Rang d'un nom pour un début de saisie : 0 début du nom, 1 début d'un mot, 2 ailleurs ; -1 sinon. */
export function matchRank(item, term) {
  if (item.key.startsWith(term)) return 0;
  if (item.words.some((w) => w.startsWith(term))) return 1;
  if (term.length >= 3 && item.key.includes(term)) return 2;
  return -1;
}

const ROLE_LABEL = { a: 'auteur jeunesse', i: 'illustrateur·rice', ai: 'auteur et illustrateur·rice' };

/** Propositions de la liste intégrée, hors noms déjà proposés depuis la BCD (clés normalisées). */
export function builtinSuggestions(field, term, exclude = new Set(), limit = 6) {
  const lists = builtinLists();
  const list = field === 'authors' ? lists.authors : field === 'publisher' ? lists.publishers : [];
  const found = [];
  for (const item of list) {
    if (exclude.has(item.key)) continue;
    const rank = matchRank(item, term);
    if (rank >= 0) found.push({ item, rank });
  }
  // La liste est déjà triée du plus publié au moins publié : à rang égal, l'ordre est conservé.
  found.sort((a, b) => a.rank - b.rank);
  return found.slice(0, limit).map(({ item }) => ({
    name: item.name, builtin: true, label: field === 'authors' ? ROLE_LABEL[item.role] ?? 'auteur jeunesse' : 'éditeur jeunesse',
  }));
}

/** « 978-2-211 » pour un ISBN français (10 ou 13 chiffres) ; null sinon. */
export function isbnPrefix(isbn13) {
  const h = hyphenateIsbn(isbn13);
  return h ? h.split('-').slice(0, 3).join('-') : null;
}

/**
 * Éditeur probable d'un ISBN : d'abord celui des livres de la BCD qui ont le même début d'ISBN
 * (l'orthographe habituelle de l'école), sinon la liste intégrée.
 */
export function guessPublisher(db, isbn13) {
  const prefix = isbnPrefix(isbn13);
  if (!prefix) return null;
  const digits = prefix.replace(/-/g, '');
  const local = db.prepare(`SELECT publisher, COUNT(*) AS n FROM documents
    WHERE isbn LIKE ? AND publisher IS NOT NULL AND publisher != '' GROUP BY publisher ORDER BY n DESC LIMIT 1`).get(digits + '%');
  if (local) return { publisher: local.publisher, prefix, source: 'bcd' };
  const builtin = builtinLists().prefixes[prefix];
  return builtin ? { publisher: builtin, prefix, source: 'liste' } : null;
}
