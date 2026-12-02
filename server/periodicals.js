/** Magazines du catalogue retrouvés par leur ISSN (code-barres de presse « 977… » ou ISSN tapé). */
import { parseIssn, issnDigitsOf } from './isbn.js';

/** Magazines (périodiques) du catalogue qui ont cet ISSN. `code` : EAN 977, ISSN, ou déjà analysé par parseIssn. */
export function findPeriodicals(db, code) {
  const info = typeof code === 'string' ? parseIssn(code) : code;
  if (!info) return [];
  return db.prepare(`SELECT id, title, cote, isbn, cover_url FROM documents WHERE doc_type = 'periodique' AND isbn IS NOT NULL`).all()
    .filter((d) => issnDigitsOf(d.isbn) === info.digits);
}
