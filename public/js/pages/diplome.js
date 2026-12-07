/**
 * Diplôme du petit lecteur (fin d'année) : à imprimer en A4 paysage, un par élève.
 * #/diplome?user_id=… (un élève) ou #/diplome?class_id=… (toute la classe).
 */
import { api, qs } from '../api.js';
import { esc, printSheets, $ } from '../ui.js';

const FACES = { 3: '😍', 2: '🙂', 1: '😐' };
const TILE_COLORS = ['#7a5c3e', '#3c5a99', '#4f9a3b', '#c46a2a', '#b04a6a', '#2e7d5b', '#d9a400', '#6a4c93'];
const MAX_BOOKS = 8;

const today = () => new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
  .replace(/^1 /, '1er ');

function bookTile(b, i) {
  const img = b.cover_url ? `<img src="${esc(b.cover_url)}" alt="" onerror="this.remove()">` : '';
  return `<div class="dip-book"><div class="dip-cover" style="background:${TILE_COLORS[i % TILE_COLORS.length]}">
      <span>${esc(b.title)}</span>${img}</div>
    <span class="dip-face">${b.rating ? FACES[b.rating] : ''}</span></div>`;
}

function diploma(d, school, year) {
  const s = d.student;
  const shown = d.books.slice(0, MAX_BOOKS);
  const read = d.count === 1 ? 'un livre' : `${d.count} livres`;
  return `<section class="dip-page"><div class="dip-frame">
    <div class="dip-top"><span>🏫 ${esc(school)} · ${esc(year)}</span><span class="dip-stars">⭐⭐⭐</span></div>
    <h1 class="dip-title">Diplôme du petit lecteur</h1>
    <p class="dip-sub">${d.count ? 'Cette année à la bibliothèque, j\'ai emprunté et découvert…' : 'Cette année, j\'ai découvert la bibliothèque de l\'école !'}</p>
    <div class="dip-kid"><div class="dip-avatar">${esc(s.avatar ?? '📚')}</div>
      <div><div class="dip-name">${esc(s.first_name)} ${esc(s.last_name)}</div>
        <div class="dip-class">${esc(d.class_name ?? '')}${d.teachers.length ? ` · classe de ${esc(d.teachers.join(' et '))}` : ''}</div></div></div>
    ${shown.length ? `<div class="dip-books" style="--n:${Math.max(shown.length, 4)}">${shown.map(bookTile).join('')}</div>` : '<div class="dip-empty">📚</div>'}
    <p class="dip-count">${d.count ? `Bravo ! Tu as lu <b>${read}</b> cette année 📚` : 'Bravo pour ta première année de lecteur ! 📚'}
      ${d.favorite ? `<br>Ton préféré : <b class="dip-fav">${esc(d.favorite.title)}</b> 😍` : ''}</p>
    <div class="dip-foot"><div class="dip-sign">${esc(d.signature)}</div><div class="dip-seal">🏅</div><div class="dip-sign">Le ${today()}</div></div>
  </div></section>`;
}

export async function render(app, { query }) {
  const r = await api.get('/diplomas' + qs({ user_id: query.user_id, class_id: query.class_id }));
  const missing = r.diplomas.some((d) => d.teacher_sex_missing);
  const title = query.user_id ? `${r.diplomas[0].student.first_name} ${r.diplomas[0].student.last_name}` : `Classe ${r.diplomas[0].class_name ?? ''}`;
  app.innerHTML = `<div class="page-head no-print"><div><h1>🏅 Diplôme du petit lecteur</h1>
      <p class="muted">${esc(title)} · ${r.diplomas.length > 1 ? `${r.diplomas.length} diplômes, ` : ''}livres empruntés depuis la rentrée ${esc(r.school_year)}, les préférés d'abord.
        À imprimer en <b>A4 paysage</b>, en couleur.</p>
      ${missing ? `<p class="badge badge-warn">Indiquez « la maîtresse » ou « le maître » dans Mon compte (ou dans la fiche de l'enseignant·e)
        pour que la signature soit exacte.</p>` : ''}</div>
      <div class="row"><a href="javascript:history.back()" class="btn btn-back"><span class="arrow">⬅</span> Retour</a>
        <button class="btn btn-primary" id="print-dip">🖨️ Imprimer</button></div></div>
    <div class="diplomas">${r.diplomas.map((d) => diploma(d, r.school_name, r.school_year)).join('')}</div>`;
  // Feuilles A4 paysage déjà mises en page : impression sans marge ajoutée.
  $('#print-dip').onclick = () => printSheets(`<div class="diplomas">${$('.diplomas').innerHTML}</div>`,
    { orient: 'landscape', title: 'Diplôme du petit lecteur' });
}
