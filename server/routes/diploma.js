import { HttpError } from '../util.js';
import { staff } from '../guards.js';
import { getSettings, currentSchoolYear } from '../db.js';

/**
 * Diplôme du petit lecteur : les livres empruntés pendant l'année scolaire, les préférés d'abord.
 * Un diplôme par élève (fiche de l'élève) ou pour toute une classe.
 */

/** « La maîtresse », « Le maître », « Les maîtresses »… d'après les enseignant·es de la classe. */
export function signatureTitle(teachers) {
  const f = teachers.filter((t) => t.sex === 'F').length;
  const m = teachers.filter((t) => t.sex === 'M').length;
  const unknown = teachers.length - f - m;
  if (!teachers.length || unknown) return teachers.length > 1 ? 'Les enseignants' : 'La maîtresse ou le maître';
  if (f && m) return f === 1 && m === 1 ? 'La maîtresse et le maître' : 'Les enseignants';
  if (f) return f > 1 ? 'Les maîtresses' : 'La maîtresse';
  return m > 1 ? 'Les maîtres' : 'Le maître';
}

/** « Mme Bernard », « M. Petit » ; sans sexe indiqué, prénom et nom. */
export function teacherName(t) {
  if (t.sex === 'F') return `Mme ${t.last_name}`;
  if (t.sex === 'M') return `M. ${t.last_name}`;
  return `${t.first_name} ${t.last_name}`;
}

/** Début de l'année scolaire en cours (1er septembre). */
function yearStart(d = new Date()) {
  const y = Number(currentSchoolYear(d).slice(0, 4));
  return `${y}-09-01`;
}

function diplomaFor(db, kid, since) {
  const books = db.prepare(`SELECT d.id, d.title, d.cover_url, COUNT(*) AS times, MAX(l.loaned_at) AS last_at,
      (SELECT rating FROM reviews r WHERE r.user_id = l.user_id AND r.document_id = d.id) AS rating
    FROM loans l JOIN documents d ON d.id = l.document_id
    WHERE l.user_id = ? AND l.loaned_at >= ?
    GROUP BY d.id ORDER BY coalesce(rating, 0) DESC, times DESC, last_at DESC`).all(kid.id, since);
  const favorite = books.find((b) => b.rating === 3) ?? (books[0]?.times > 1 ? books[0] : null);
  const teachers = db.prepare(`SELECT u.first_name, u.last_name, u.sex FROM class_teachers ct JOIN users u ON u.id = ct.user_id
    WHERE ct.class_id = ? AND u.active = 1 ORDER BY u.last_name`).all(kid.class_id ?? 0);
  return {
    student: { id: kid.id, first_name: kid.first_name, last_name: kid.last_name, avatar: kid.avatar, sex: kid.sex },
    class_name: kid.class_name, level: kid.level,
    teachers: teachers.map(teacherName),
    signature: signatureTitle(teachers),
    teacher_sex_missing: teachers.some((t) => !t.sex),
    count: books.length,
    books: books.map(({ id, title, cover_url, rating }) => ({ id, title, cover_url, rating })),
    favorite: favorite ? { id: favorite.id, title: favorite.title } : null,
  };
}

export default function (r) {
  r.get('/api/diplomas', staff, ({ db, query }) => {
    const select = `SELECT u.id, u.first_name, u.last_name, u.avatar, u.sex, u.class_id, c.name AS class_name, c.level
      FROM users u LEFT JOIN classes c ON c.id = u.class_id WHERE u.role = 'eleve'`;
    let kids;
    if (query.user_id) kids = db.prepare(`${select} AND u.id = ?`).all(Number(query.user_id));
    else if (query.class_id) kids = db.prepare(`${select} AND u.class_id = ? AND u.active = 1 ORDER BY u.first_name, u.last_name`).all(Number(query.class_id));
    else throw new HttpError(400, 'Choisissez un élève ou une classe');
    if (!kids.length) throw new HttpError(404, query.user_id ? 'Élève introuvable' : 'Aucun élève dans cette classe');
    const since = yearStart();
    return {
      school_name: getSettings(db).school_name,
      school_year: currentSchoolYear(),
      diplomas: kids.map((k) => diplomaFor(db, k, since)),
    };
  });
}
