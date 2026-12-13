import { HttpError, verifyPassword } from '../util.js';
import { staff, anyUser } from '../guards.js';
import { createLoan, returnLoan, borrowerLoanFor } from './loans.js';

/**
 * Libre-service : sur un poste de la BCD, l'élève emprunte ou rend seul, avec sa carte et la douchette.
 * Chaque enseignant·e l'active pour ses classes depuis « Mon compte » ; le poste est ouvert par un adulte
 * (sa session sert aux enregistrements) et ne se ferme qu'avec un mot de passe d'adulte.
 */

/** Classes dont au moins un·e enseignant·e a activé le libre-service. */
export function selfServiceClasses(db) {
  return db.prepare(`SELECT DISTINCT c.id, c.name, c.level FROM classes c
    JOIN class_teachers ct ON ct.class_id = c.id JOIN users t ON t.id = ct.user_id
    WHERE t.self_service = 1 AND t.active = 1 ORDER BY c.name`).all();
}

/**
 * « à la maîtresse », « au maître », ou les deux, d'après les enseignant·es de la classe (Mon compte → Je suis).
 * Utilisé dans les messages lus aux enfants.
 */
export function teacherPhrase(db, classId) {
  const sexes = new Set(db.prepare(`SELECT u.sex FROM class_teachers ct JOIN users u ON u.id = ct.user_id
    WHERE ct.class_id = ? AND u.active = 1`).all(classId ?? 0).map((t) => t.sex ?? '?'));
  if (sexes.size === 1 && sexes.has('M')) return 'au maître';
  if (sexes.size === 1 && sexes.has('F')) return 'à la maîtresse';
  return 'à la maîtresse ou au maître';
}
const say = (msg, phrase) => msg.replace('{ADULTE}', phrase);

function student(db, id) {
  const u = db.prepare(`SELECT u.id, u.first_name, u.last_name, u.avatar, u.role, u.active, u.class_id, c.name AS class_name
    FROM users u LEFT JOIN classes c ON c.id = u.class_id WHERE u.id = ?`).get(id);
  if (!u || u.role !== 'eleve') throw new HttpError(404, 'Carte inconnue');
  if (!u.active) throw new HttpError(409, say('Demande {ADULTE} : ton compte est fermé', teacherPhrase(db, u.class_id)));
  if (!selfServiceClasses(db).some((c) => c.id === u.class_id)) {
    const e = new HttpError(403, say(`${u.first_name}, ta classe n'emprunte pas encore toute seule : demande {ADULTE}`, teacherPhrase(db, u.class_id)));
    e.code = 'class_off';
    throw e;
  }
  return u;
}

function studentLoans(db, userId) {
  return db.prepare(`SELECT l.id, l.due_at, d.id AS document_id, d.title, d.cover_url, c.barcode FROM loans l
    LEFT JOIN documents d ON d.id = l.document_id LEFT JOIN copies c ON c.id = l.copy_id
    WHERE l.user_id = ? AND l.returned_at IS NULL ORDER BY l.loaned_at`).all(userId);
}

/** Message simple (lu à voix haute) à la place des messages du comptoir, pensés pour les adultes. */
function childMessage(err) {
  const m = err.message ?? '';
  if (/Limite atteinte/.test(m)) return 'Tu as déjà tous tes livres. Rapporte d\'abord un livre.';
  if (/retard/.test(m)) return 'Tu dois d\'abord rapporter ton livre en retard.';
  if (/mis de côté pour/.test(m)) return 'Ce livre est gardé pour un autre enfant. Choisis-en un autre.';
  if (/déjà en prêt/.test(m)) return 'Ce livre est déjà emprunté. Montre-le {ADULTE}.';
  if (/pas empruntable|disponible/.test(m)) return 'Ce livre ne peut pas être emprunté. Montre-le {ADULTE}.';
  if (/Aucun livre/.test(m)) return 'Je ne connais pas ce livre. Montre-le {ADULTE}.';
  return 'Demande {ADULTE}.';
}

export default function (r, deps = {}) {
  // Réglages de l'adulte connecté : libre-service pour ses classes, et maître / maîtresse (diplômes).
  // Disposition du menu (tous les adultes) : barre en haut ou menu à gauche.
  r.put('/api/me/preferences', anyUser, ({ db, user, body }) => {
    if (user.role === 'eleve') throw new HttpError(403, 'Réservé aux adultes');
    if (body.layout !== undefined) {
      if (!['top', 'side'].includes(body.layout)) throw new HttpError(400, 'Disposition inconnue');
      db.prepare('UPDATE users SET layout = ?, layout_tip_done = 1 WHERE id = ?').run(body.layout, user.id);
    }
    if (body.layout_tip_done) db.prepare('UPDATE users SET layout_tip_done = 1 WHERE id = ?').run(user.id);
    if ((body.self_service !== undefined || body.sex !== undefined) && !['admin', 'enseignant'].includes(user.role)) {
      throw new HttpError(403, 'Réservé aux enseignants');
    }
    if (body.self_service !== undefined) db.prepare('UPDATE users SET self_service = ? WHERE id = ?').run(body.self_service ? 1 : 0, user.id);
    if (body.sex !== undefined) {
      if (!['F', 'M', null, ''].includes(body.sex)) throw new HttpError(400, 'Valeur inconnue');
      db.prepare('UPDATE users SET sex = ? WHERE id = ?').run(body.sex || null, user.id);
    }
    return { ok: true };
  });

  r.get('/api/self/classes', staff, ({ db }) => {
    const classes = selfServiceClasses(db);
    const kids = db.prepare(`SELECT id, first_name, last_name, avatar FROM users
      WHERE class_id = ? AND role = 'eleve' AND active = 1 ORDER BY first_name, last_name`);
    return classes.map((c) => ({ ...c, students: kids.all(c.id) }));
  });

  // L'élève passe sa carte (E00042) ou touche son avatar.
  r.post('/api/self/identify', staff, ({ db, body }) => {
    const code = String(body.code ?? '').trim();
    const id = /^E\d{5}$/i.test(code) ? Number(code.slice(1)) : Number(body.user_id);
    if (!id) throw new HttpError(404, 'Ce n\'est pas une carte de lecteur');
    const u = student(db, id);
    return { user: u, loans: studentLoans(db, u.id) };
  });

  // Un livre montré à la douchette : prêté, ou rendu si l'élève l'avait déjà.
  r.post('/api/self/book', staff, ({ db, body, user }) => {
    const kid = student(db, Number(body.user_id));
    const mine = borrowerLoanFor(db, { user_id: kid.id }, body.barcode);
    if (mine) {
      const ret = returnLoan(db, { loan_id: mine.id });
      return { action: 'return', ...ret, loans: studentLoans(db, kid.id) };
    }
    try {
      const loan = createLoan(db, { user_id: kid.id, barcode: body.barcode, loaned_by: user.id });
      return { action: 'loan', ...loan, loans: studentLoans(db, kid.id) };
    } catch (e) {
      if (!(e instanceof HttpError)) throw e;
      throw Object.assign(new HttpError(e.status, say(childMessage(e), teacherPhrase(db, kid.class_id))), { code: e.code });
    }
  });

  // Retour sans carte : le livre suffit.
  r.post('/api/self/return', staff, ({ db, body }) => {
    try {
      const ret = returnLoan(db, { barcode: body.barcode });
      const kid = ret.user_id ? db.prepare('SELECT first_name, avatar FROM users WHERE id = ?').get(ret.user_id) : null;
      const doc = db.prepare('SELECT document_id FROM loans WHERE id = ?').get(ret.id);
      return { ...ret, first_name: kid?.first_name ?? null, avatar: kid?.avatar ?? '📦', document_id: doc?.document_id ?? null };
    } catch (e) {
      if (!(e instanceof HttpError)) throw e;
      const msg = /Aucun prêt/.test(e.message) ? 'Ce livre n\'était pas emprunté. Montre-le {ADULTE}.' : childMessage(e);
      throw new HttpError(e.status, say(msg, 'à la maîtresse ou au maître'));
    }
  });

  // « Tu as aimé ? » après un retour : 😍 🙂 😐
  r.post('/api/self/review', staff, ({ db, body }) => {
    const rating = Number(body.rating);
    if (![1, 2, 3].includes(rating)) throw new HttpError(400, 'Avis inconnu');
    const ok = db.prepare('SELECT 1 FROM loans WHERE user_id = ? AND document_id = ?').get(body.user_id, body.document_id);
    if (!ok) throw new HttpError(404, 'Ce livre n\'a pas été emprunté par cet élève');
    db.prepare(`INSERT INTO reviews (user_id, document_id, rating) VALUES (?, ?, ?)
      ON CONFLICT (user_id, document_id) DO UPDATE SET rating = excluded.rating, created_at = datetime('now')`).run(body.user_id, body.document_id, rating);
    return { ok: true };
  });

  // Fermer le libre-service : le prénom d'un·e enseignant·e ou de l'administrateur (sans tenir compte des
  // majuscules, des accents ni des espaces), ou son mot de passe.
  r.post('/api/self/unlock', staff, ({ db, body }) => {
    const given = String(body.first_name ?? body.password ?? '');
    const adults = db.prepare(`SELECT first_name, password_hash FROM users WHERE role IN ('admin', 'enseignant') AND active = 1`).all();
    const name = simpleName(given);
    const ok = given && adults.some((a) => (name && simpleName(a.first_name) === name) || (a.password_hash && verifyPassword(given, a.password_hash)));
    if (!ok) throw new HttpError(403, 'Ce prénom ne correspond à aucun adulte de l\'école');
    return { ok: true };
  });

  // L'écran passe en libre-service ou en sort : l'application Windows verrouille alors la fenêtre
  // (plein écran, menu et outils de développement coupés, fenêtre gardée au premier plan).
  r.post('/api/self/kiosk', staff, ({ body }) => {
    deps.onKiosk?.(Boolean(body.on), { quit: Boolean(body.quit) });
    return { ok: true };
  });
}

/** « Élodie » = « elodie » = « ÉLODIE » ; « Marie-Anne » = « marie anne ». */
export function simpleName(s) {
  return String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}
