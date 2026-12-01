import { HttpError } from '../util.js';
import { catalog } from '../guards.js';

/**
 * Étiquettes des livres : numéros d'exemplaire à imprimer sur planche A4.
 * Exemplaires ajoutés aujourd'hui, depuis une date, une plage de numéros, ou les livres sélectionnés.
 */

const SELECT = `SELECT c.id AS copy_id, c.barcode, c.labeled_at, c.acquired_at, d.id AS document_id, d.cote,
    d.title || coalesce(' — ' || c.issue_label, '') AS title
  FROM copies c JOIN documents d ON d.id = c.document_id`;
// Numéros 1, 2, 10 dans l'ordre (et les numéros avec lettres après)
const ORDER = `ORDER BY c.barcode GLOB '[0-9]*' DESC, CAST(c.barcode AS INTEGER), c.barcode`;

export function labelCopies(db, q) {
  const where = [`c.state != 'perdu'`];
  const args = [];
  const mode = q.mode ?? 'today';
  if (mode === 'today') where.push(`c.acquired_at = date('now', 'localtime')`);
  else if (mode === 'since') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(q.since ?? '')) throw new HttpError(400, 'Date invalide');
    where.push('c.acquired_at >= ?');
    args.push(q.since);
  } else if (mode === 'range') {
    const from = Number(q.from);
    const to = Number(q.to);
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < from) throw new HttpError(400, 'Numéros invalides');
    if (to - from > 5000) throw new HttpError(400, '5 000 étiquettes au plus');
    where.push(`c.barcode GLOB '[0-9]*' AND c.barcode NOT GLOB '*[^0-9]*' AND CAST(c.barcode AS INTEGER) BETWEEN ? AND ?`);
    args.push(from, to);
  } else if (mode === 'selection') {
    const ids = String(q.ids ?? '').split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 5000);
    if (!ids.length) return [];
    where.push(`c.document_id IN (${ids.map(() => '?').join(',')})`);
    args.push(...ids);
  } else throw new HttpError(400, 'Choix inconnu');
  if (q.unprinted === '1') where.push('c.labeled_at IS NULL');
  return db.prepare(`${SELECT} WHERE ${where.join(' AND ')} ${ORDER} LIMIT 5000`).all(...args)
    .map((c) => ({ ...c, labeled: Boolean(c.labeled_at) }));
}

export default function (r) {
  r.get('/api/labels', catalog, ({ db, query }) => {
    const today = db.prepare(`SELECT COUNT(*) AS n, MIN(CAST(barcode AS INTEGER)) AS first, MAX(CAST(barcode AS INTEGER)) AS last
      FROM copies WHERE acquired_at = date('now', 'localtime') AND state != 'perdu'`).get();
    return { items: labelCopies(db, query), today };
  });

  // Étiquettes imprimées : « seulement celles jamais imprimées » les laissera de côté.
  r.post('/api/labels/printed', catalog, ({ db, body }) => {
    const ids = (Array.isArray(body.copy_ids) ? body.copy_ids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0);
    const upd = db.prepare(`UPDATE copies SET labeled_at = datetime('now') WHERE id = ?`);
    db.exec('BEGIN');
    try { for (const id of ids) upd.run(id); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
    return { updated: ids.length };
  });
}
