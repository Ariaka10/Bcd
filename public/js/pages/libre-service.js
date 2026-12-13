/**
 * Libre-service : un poste de la BCD où l'élève emprunte et rend seul.
 * Carte de lecteur (ou classe puis avatar) → livre à la douchette → « C'est noté ! ».
 * Un livre rapporté se montre directement à la douchette : « Merci ! Tu as aimé ? ».
 * L'écran reste sur ce mode (même après F5) jusqu'à ce qu'un adulte le ferme avec son mot de passe.
 */
import { api } from '../api.js';
import { esc, cover, modal, $, $$ } from '../ui.js';
import { state } from '../state.js';
import { onScan, normalizeScanned, isCardCode } from '../scanner.js';
import { speak } from '../speech.js';

export const KIOSK_KEY = 'bcd-libre-service';
export function kioskActive() {
  try { return sessionStorage.getItem(KIOSK_KEY) === '1'; } catch { return false; }
}
function setKiosk(on, { quit = false } = {}) {
  try { if (on) sessionStorage.setItem(KIOSK_KEY, '1'); else sessionStorage.removeItem(KIOSK_KEY); } catch { /* stockage indisponible */ }
  document.body.classList.toggle('kiosk', on);
  // Application Windows : plein écran, menu et raccourcis coupés, fenêtre gardée devant.
  api.post('/self/kiosk', { on, quit }).catch(() => {});
}

// Appelé par l'application Windows : fermeture de la fenêtre, touche Windows, Alt+Tab…
// « quit » : BCD se ferme une fois le prénom donné ; « leave » : on demande, l'enfant peut aussi annuler.
window.bcdKioskAsk = (mode = 'leave') => {
  if (!kioskActive()) return;
  if (document.querySelector('dialog #unlock')) return;
  unlockDialog(mode);
};

const FACES = [[3, '😍', 'Adoré'], [2, '🙂', 'Bien'], [1, '😐', 'Bof']];
const dayFr = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

let root = null;
let kid = null; // élève identifié : { user, loans }
let timer = null;
let classes = [];

function later(fn, ms) {
  clearTimeout(timer);
  timer = setTimeout(() => { if (root?.isConnected) fn(); }, ms);
}

export async function render(app) {
  classes = await api.get('/self/classes');
  if (!classes.length) {
    setKiosk(false);
    app.innerHTML = `<div class="page-head"><h1>🙋 Libre-service</h1></div>
      <div class="card"><p>Aucune classe n'emprunte encore en libre-service.</p>
      <p class="muted">Chaque enseignant·e l'active pour ses classes dans <a href="#/parametres?t=compte">Paramètres → Mon compte</a>
        (« Libre-service : mes élèves empruntent seuls »).</p></div>`;
    return;
  }
  if (!kioskActive()) {
    app.innerHTML = `<div class="page-head"><h1>🙋 Libre-service</h1></div>
      <div class="card"><p>Ce poste va passer en <b>libre-service</b> : les élèves de
        ${classes.map((c) => `<b>${esc(c.name)}</b>`).join(', ')} empruntent et rendent seuls, avec leur carte de lecteur et la douchette.</p>
      <ul class="muted"><li>Les règles de prêt s'appliquent (nombre de livres, retards, réservations) ; en cas de souci, l'enfant est invité à venir vous voir.</li>
        <li>L'écran reste sur ce mode, en plein écran. Pour le fermer : bouton 🔒 en haut à droite, puis le <b>prénom</b> d'un·e enseignant·e ou de l'administrateur.</li>
        <li>Pas encore de cartes ? <a href="#/cartes">Imprimez-les</a> en cochant « Avec code-barres ». Sans carte, l'enfant peut toucher sa classe puis son avatar.</li></ul>
      <div class="actions"><button class="btn btn-primary" id="start">▶️ Ouvrir le libre-service</button></div></div>`;
    $('#start').onclick = () => { setKiosk(true); render(app); };
    return;
  }
  setKiosk(true);
  app.innerHTML = `<div class="kiosk-screen" id="kiosk">
    <div class="kiosk-bar"><span>🏫 ${esc(state.info?.school_name ?? 'BCD')} — libre-service</span>
      <button class="kiosk-lock" id="lock" title="Fermer le libre-service (adulte)">🔒</button></div>
    <div class="kiosk-body" id="kiosk-body"></div></div>`;
  root = $('#kiosk');
  $('#lock').onclick = unlockDialog;
  onScan(handleScan);
  home();
}

/* ---------- Écrans ---------- */

function body(html, cls = '') {
  const b = $('#kiosk-body');
  if (!b) return null;
  b.className = 'kiosk-body ' + cls;
  b.innerHTML = html;
  return b;
}

function home() {
  kid = null;
  clearTimeout(timer);
  const b = body(`<div class="kiosk-big">📇</div>
    <h1 class="kiosk-title">Bonjour !</h1>
    <p class="kiosk-text">Passe ta <b>carte de lecteur</b> devant la douchette</p>
    <p class="kiosk-text small">📖 Tu rapportes un livre ? Montre-le directement à la douchette.</p>
    <div class="kiosk-classes"><span class="muted">Pas de carte ? Touche ta classe :</span>
      ${classes.map((c) => `<button class="btn kiosk-class" data-c="${c.id}">${esc(c.name)}</button>`).join('')}</div>`);
  for (const btn of $$('.kiosk-class', b)) btn.onclick = () => pickKid(classes.find((c) => c.id === Number(btn.dataset.c)));
}

function pickKid(cls) {
  const b = body(`<h1 class="kiosk-title">${esc(cls.name)} : qui es-tu ?</h1>
    <div class="kid-grid kiosk-kids">${cls.students.map((u) => `<button class="kid-btn" data-id="${u.id}">
      <span class="avatar">${esc(u.avatar)}</span>${esc(u.first_name)}</button>`).join('')}</div>
    <div class="actions" style="justify-content:center"><button class="btn btn-back" id="back"><span class="arrow">⬅</span> Retour</button></div>`);
  for (const btn of $$('.kid-btn', b)) btn.onclick = () => identify({ user_id: Number(btn.dataset.id) });
  $('#back', b).onclick = home;
  later(home, 45000);
}

async function identify(payload) {
  try {
    kid = await api.post('/self/identify', payload);
    kidScreen(true);
  } catch (err) { problem(err.message); }
}

function kidScreen(greet = false) {
  const { user, loans } = kid;
  const b = body(`<div class="kiosk-kid"><span class="kiosk-avatar">${esc(user.avatar)}</span>
      <h1 class="kiosk-title">Bonjour ${esc(user.first_name)} !</h1></div>
    <div class="kiosk-big">📖</div>
    <p class="kiosk-text">Montre le <b>code-barres de ton livre</b> à la douchette</p>
    ${loans.length ? `<p class="kiosk-text small">Tu as déjà :</p><div class="kiosk-loans">${loans.map((l) => `<div class="kiosk-loan">
      ${cover(l, 'cover-sm')}<span>${esc(l.title)}</span></div>`).join('')}</div>
      <p class="muted small">Pour rendre un de ces livres, montre-le aussi à la douchette.</p>` : ''}
    <div class="actions" style="justify-content:center"><button class="btn btn-primary kiosk-done" id="done">✅ J'ai fini</button></div>`);
  $('#done', b).onclick = home;
  if (greet) speak(`Bonjour ${user.first_name} ! Montre le code-barres de ton livre.`);
  later(home, 45000);
}

function loanDone(r) {
  const b = body(`<div class="kiosk-ok">${cover(r, 'cover-md')}
      <h1 class="kiosk-title">✅ C'est noté !</h1>
      <p class="kiosk-text">« ${esc(r.title)} »</p>
      <p class="kiosk-text">Tu le rapportes <b>${esc(dayFr(r.due_at))}</b></p></div>`, 'ok');
  speak(`C'est noté ! Tu le rapportes ${dayFr(r.due_at)}.`);
  kid.loans = r.loans;
  b.onclick = () => kidScreen();
  later(() => kidScreen(), 6000);
}

function returnDone(r, firstName) {
  const b = body(`<div class="kiosk-ok">${cover(r, 'cover-md')}
      <h1 class="kiosk-title">Merci${firstName ? ` ${esc(firstName)}` : ''} !</h1>
      <p class="kiosk-text">« ${esc(r.title)} » est rendu.</p>
      ${r.user_id && r.document_id ? `<p class="kiosk-text">Tu as aimé ce livre ?</p>
        <div class="kiosk-faces">${FACES.map(([n, f, label]) => `<button data-r="${n}" title="${label}"><span>${f}</span>${label}</button>`).join('')}</div>` : ''}</div>`, 'ok');
  speak(`Merci${firstName ? ` ${firstName}` : ''} ! ${r.user_id ? 'Tu as aimé ce livre ?' : ''}`);
  const after = () => (kid ? kidScreen() : home());
  for (const btn of $$('[data-r]', b)) {
    btn.onclick = async (e) => {
      e.stopPropagation();
      try { await api.post('/self/review', { user_id: r.user_id, document_id: r.document_id, rating: Number(btn.dataset.r) }); } catch { /* avis facultatif */ }
      body(`<div class="kiosk-big">${FACES.find(([n]) => n === Number(btn.dataset.r))[1]}</div><h1 class="kiosk-title">Merci pour ton avis !</h1>`, 'ok');
      speak('Merci pour ton avis !');
      later(after, 2500);
    };
  }
  later(after, 10000);
}

function problem(message) {
  const b = body(`<div class="kiosk-big">🙋</div><h1 class="kiosk-title">Oups !</h1><p class="kiosk-text">${esc(message)}</p>
    <div class="actions" style="justify-content:center"><button class="btn" id="ok">D'accord</button></div>`, 'warn');
  speak(message);
  const back = () => (kid ? kidScreen() : home());
  $('#ok', b).onclick = back;
  later(back, 8000);
}

/* ---------- Douchette ---------- */

let busy = false;
async function handleScan(raw) {
  if (busy || document.querySelector('dialog[open]')) return;
  const code = normalizeScanned(raw);
  busy = true;
  try {
    if (isCardCode(code)) return await identify({ code });
    if (kid) {
      const r = await api.post('/self/book', { user_id: kid.user.id, barcode: code });
      kid.loans = r.loans;
      if (r.action === 'loan') loanDone(r);
      else returnDone({ ...r, user_id: kid.user.id }, kid.user.first_name);
    } else {
      const r = await api.post('/self/return', { barcode: code });
      returnDone(r, r.first_name);
    }
  } catch (err) {
    problem(err.message);
  } finally {
    busy = false;
  }
}

/* ---------- Fermeture (adulte) ---------- */

function unlockDialog(mode = 'leave') {
  const quit = mode === 'quit';
  const dlg = modal(quit ? '🔒 Fermer BCD' : '🔒 Fermer le libre-service', `<form id="unlock" class="grid">
      <p class="muted" style="margin:0">Réservé aux adultes : tapez votre <b>prénom</b> (enseignant·e ou administrateur).</p>
      <label>Prénom<input name="first_name" autocomplete="off" spellcheck="false" required></label>
      <p class="badge badge-late" id="unlock-err" hidden></p>
      <div class="actions"><button type="button" class="btn" data-close>Annuler</button>
        <button class="btn btn-primary">${quit ? 'Fermer BCD' : 'Fermer le libre-service'}</button></div></form>`);
  const f = $('#unlock', dlg);
  f.first_name.focus();
  f.onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api.post('/self/unlock', { first_name: f.first_name.value });
      clearTimeout(timer);
      setKiosk(false, { quit });
      dlg.close();
      location.hash = '#/';
    } catch (err) {
      const p = $('#unlock-err', dlg);
      p.textContent = err.message;
      p.hidden = false;
      f.first_name.select();
    }
  };
}
