import { api, qs } from '../api.js';
import { esc, cover, toast, confirmBox, modal, fmtDate, plural, $, $$, debounce } from '../ui.js';
import { state, navigate } from '../state.js';
import { onScan, normalizeScanned, isCardCode, cardUserId } from '../scanner.js';

// Emprunteur en cours au comptoir : { kind: 'user', ...usager } ou { kind: 'class', id, name, loans }
let borrower = null;
// Classe dont on a affiché les avatars : on y revient après chaque prêt pour choisir l'élève suivant.
let pickedClass = null;
const log = [];

export async function render(app, { path, query }) {
  const tab = path === '/retards' ? 'late' : (query.vue ?? 'desk');
  app.innerHTML = `<div class="page-head"><h1>Prêts et retours</h1></div>
    <div class="tabs no-print">
      <a href="#/prets" class="${tab === 'desk' ? 'active' : ''}">🛎️ Comptoir</a>
      <a href="#/prets?vue=current" class="${tab === 'current' ? 'active' : ''}">📖 Prêts en cours</a>
      <a href="#/retards" class="${tab === 'late' ? 'active' : ''}">⏰ Retards</a>
      <a href="#/prets?vue=reservations" class="${tab === 'reservations' ? 'active' : ''}">🔖 Réservations</a>
      <a href="#/prets?vue=fin" class="${tab === 'fin' ? 'active' : ''}">☀️ Fin d'année</a>
      <a href="#/prets?vue=partis" class="${tab === 'partis' ? 'active' : ''}">🎒 Élèves partis</a>
      <a href="#/prets?vue=history" class="${tab === 'history' ? 'active' : ''}">🕓 Historique</a>
      <a href="#/libre-service">🙋 Libre-service</a></div>
    <div id="tab"></div>`;
  const el = $('#tab');
  if (tab === 'desk') return desk(el);
  if (tab === 'late') return overdue(el, query);
  if (tab === 'reservations') return reservations(el);
  if (tab === 'fin') return endOfYear(el, query);
  if (tab === 'partis') return departed(el, query);
  return loanTable(el, query, tab);
}

const roleLabel = (r) => ({ admin: 'Administrateur', enseignant: 'Enseignant', eleve: 'Élève' }[r] ?? r);

/* ---------- Comptoir ---------- */

async function desk(el) {
  const classes = await api.get('/classes');
  el.innerHTML = `<div class="desk">
    <section class="card"><h2 style="margin-top:0">📤 Prêter</h2>
      <label>1. Qui emprunte ?
        <input id="who" placeholder="Nom ou prénom… (ou carte à la douchette)" autocomplete="off"></label>
      <div id="who-suggest"></div>
      ${classes.length ? `<div class="row small" style="margin-top:.4rem"><span class="muted">ou par classe :</span>
        ${classes.map((c) => `<button class="btn btn-sm class-pick" data-id="${c.id}">${esc(c.name)}</button>`).join('')}</div>` : ''}
      <div id="borrower"></div>
      <div id="book-step" hidden>
        <label style="margin-top:.6rem">2. Quel livre ? <span class="muted small">— son numéro, quelques lettres du titre, ou la douchette</span>
          <input id="loan-code" class="scan-input" autocomplete="off" placeholder="Ex. : 12 ou « loup »"></label>
        <div id="book-suggest"></div>
      </div>
    </section>
    <section class="card"><h2 style="margin-top:0">📥 Rendre</h2>
      <label>1. Qui rend ?
        <input id="ret-who" placeholder="Nom ou prénom…" autocomplete="off"></label>
      <div id="ret-who-suggest"></div>
      ${classes.length ? `<div class="row small" style="margin-top:.4rem"><span class="muted">ou par classe :</span>
        ${classes.map((c) => `<button class="btn btn-sm ret-class-pick" data-id="${c.id}">${esc(c.name)}</button>`).join('')}</div>` : ''}
      <div id="returner"></div>
      <label class="ret-direct">ou directement : <span class="muted small">numéro ou titre du livre</span>
        <input id="return-code" class="scan-input" autocomplete="off" placeholder="Ex. : 12 ou « loup »"></label>
      <div id="return-suggest"></div>
      <h3>Opérations de la séance</h3>
      <ul class="log" id="log"></ul>
    </section></div>`;

  // 1. Emprunteur
  const who = $('#who');
  const suggest = $('#who-suggest');
  who.oninput = debounce(async () => {
    const q = who.value.trim();
    if (q.length < 2) { suggest.innerHTML = ''; return; }
    const users = await api.get('/users' + qs({ q, limit: 12 }));
    suggest.innerHTML = users.length ? `<div class="suggest">${users.map((u) => `<button type="button" data-id="${u.id}">
      <span class="avatar-sm">${esc(u.avatar)}</span><span class="grow">${esc(u.first_name)} ${esc(u.last_name)}</span>
      <span class="muted small">${esc(u.class_name ?? roleLabel(u.role))}</span></button>`).join('')}</div>` : '<p class="muted small">Personne trouvé.</p>';
    for (const b of $$('button', suggest)) b.onclick = () => selectUser(b.dataset.id);
  }, 200);
  who.onkeydown = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const v = normalizeScanned(who.value);
    if (isCardCode(v)) selectByCard(v); // carte de lecteur passée à la douchette
    else $('button', suggest)?.click();
  };

  for (const b of $$('.class-pick')) {
    b.onclick = () => showClassKids(classes.find((c) => c.id === Number(b.dataset.id)));
  }
  async function showClassKids(cls) {
    pickedClass = cls;
    {
      const users = await api.get('/users' + qs({ class_id: cls.id, role: 'eleve' }));
      suggest.innerHTML = `<div class="kid-grid" style="grid-template-columns:repeat(auto-fill,minmax(110px,1fr));margin-top:.6rem">
        <button type="button" class="kid-btn class-loan" style="font-size:.95rem;padding:.6rem .3rem;border-style:dashed">
          <span class="avatar" style="font-size:2rem">📦</span>Toute la classe
          ${cls.class_loans ? `<span class="badge">${cls.class_loans} 📖</span>` : ''}</button>
        ${users.map((u) => `<button type="button" class="kid-btn" data-id="${u.id}" style="font-size:.95rem;padding:.6rem .3rem">
          <span class="avatar" style="font-size:2rem">${esc(u.avatar)}</span>${esc(u.first_name)} ${esc(u.last_name[0] ?? '')}.
          ${u.active_loans ? `<span class="badge ${u.overdue_loans ? 'badge-late' : ''}">${u.active_loans} 📖</span>` : ''}</button>`).join('')}</div>`;
      for (const k of $$('.kid-btn[data-id]', suggest)) k.onclick = () => selectUser(k.dataset.id);
      $('.class-loan', suggest).onclick = () => selectClass(cls);
    }
  }
  nextBorrower = async () => {
    clearBorrower();
    if (pickedClass) {
      // Compteurs de prêts à jour sur les avatars
      const fresh = (await api.get('/classes')).find((c) => c.id === pickedClass.id);
      if (fresh && $('#who-suggest')) return showClassKids(fresh);
    }
    $('#who')?.focus();
  };

  // 2. Livre à prêter : numéro exact ou recherche par titre
  const code = $('#loan-code');
  const bookSuggest = $('#book-suggest');
  const searchBooks = debounce(async () => {
    const q = code.value.trim();
    if (!q) { bookSuggest.innerHTML = ''; return; }
    const copies = await api.get('/loans/find-copies' + qs({ q }));
    bookSuggest.innerHTML = copies.length ? `<div class="suggest">${copies.map((c) => `<button type="button" data-copy="${c.copy_id}"
        ${c.on_loan || !['ok', 'abime'].includes(c.state) ? 'disabled' : ''}>
      ${cover(c, 'cover-sm')}<span class="grow"><b>${esc(c.title)}</b><br><span class="muted small">n° ${esc(c.barcode)} · ${esc(c.cote ?? '')}</span></span>
      <span class="small">${c.on_loan ? '<span class="badge badge-late">déjà prêté</span>'
        : !['ok', 'abime'].includes(c.state) ? '<span class="badge">indisponible</span>'
        : c.held_for ? `<span class="badge badge-warn">gardé pour ${esc(c.held_for)}</span>` : '<span class="badge badge-ok">en rayon</span>'}</span></button>`).join('')}</div>`
      : '<p class="muted small">Aucun livre trouvé.</p>';
    for (const b of $$('button[data-copy]', bookSuggest)) b.onclick = () => lend({ copy_id: Number(b.dataset.copy) });
  }, 200);
  code.oninput = searchBooks;
  code.onkeydown = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const first = $('button[data-copy]:not([disabled])', bookSuggest);
    const v = normalizeScanned(code.value);
    if (isCardCode(v)) { code.value = ''; selectByCard(v); return; } // élève suivant, carte à la main
    if (/^\d+X?$/i.test(v)) lend({ barcode: v, toggle: true });
    else first?.click();
  };

  // Retour
  const ret = $('#return-code');
  const retSuggest = $('#return-suggest');
  const searchReturns = debounce(async () => {
    const q = ret.value.trim();
    if (!q) { retSuggest.innerHTML = ''; return; }
    const loans = await api.get('/loans' + qs({ q, limit: 20 }));
    retSuggest.innerHTML = loans.length ? `<div class="suggest">${loans.map((l) => `<button type="button" data-loan="${l.id}">
      ${cover(l, 'cover-sm')}<span class="grow"><b>${esc(l.title)}</b> <span class="muted small">n° ${esc(l.barcode ?? '')}</span><br>
      <span class="small">${esc(l.avatar)} ${esc(l.first_name)} ${esc(l.last_name)}</span></span>
      ${l.overdue ? `<span class="badge badge-late">+${l.days_late} j</span>` : ''}<span class="btn btn-sm">Rendre</span></button>`).join('')}</div>`
      : '<p class="muted small">Aucun prêt en cours ne correspond.</p>';
    for (const b of $$('button[data-loan]', retSuggest)) b.onclick = () => giveBack({ loan_id: Number(b.dataset.loan) });
  }, 200);
  ret.oninput = searchReturns;
  ret.onkeydown = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const v = normalizeScanned(ret.value);
    if (/^\d+X?$/i.test(v)) giveBack({ barcode: v });
    else $('button[data-loan]', retSuggest)?.click();
  };

  // Retour en deux étapes, comme le prêt : l'enfant, puis ses livres.
  const retWho = $('#ret-who');
  const retWhoSuggest = $('#ret-who-suggest');
  retWho.oninput = debounce(async () => {
    const q = retWho.value.trim();
    if (q.length < 2) { retWhoSuggest.innerHTML = ''; return; }
    const users = (await api.get('/users' + qs({ q, limit: 12 }))).filter((u) => u.role !== 'catalogueur');
    retWhoSuggest.innerHTML = users.length ? `<div class="suggest">${users.map((u) => `<button type="button" data-id="${u.id}" ${u.active_loans ? '' : 'disabled'}>
      <span class="avatar-sm">${esc(u.avatar)}</span><span class="grow">${esc(u.first_name)} ${esc(u.last_name)}</span>
      <span class="small">${u.active_loans ? `<span class="badge ${u.overdue_loans ? 'badge-late' : ''}">${u.active_loans} 📖</span>` : '<span class="muted">aucun livre</span>'}</span></button>`).join('')}</div>`
      : '<p class="muted small">Personne trouvé.</p>';
    for (const b of $$('button[data-id]', retWhoSuggest)) b.onclick = () => selectReturner({ kind: 'user', id: Number(b.dataset.id) });
  }, 200);
  retWho.onkeydown = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const v = normalizeScanned(retWho.value);
    if (isCardCode(v)) { retWho.value = ''; selectReturner({ kind: 'user', id: cardUserId(v) }); }
    else $('button[data-id]:not([disabled])', retWhoSuggest)?.click();
  };
  for (const b of $$('.ret-class-pick')) {
    b.onclick = () => showReturnKids(classes.find((c) => c.id === Number(b.dataset.id)));
  }

  /*
   * Douchette, sans case sélectionnée : la carte d'un élève le choisit comme emprunteur ;
   * un livre est prêté à l'emprunteur choisi (ou rendu s'il l'avait déjà), sinon simplement rendu.
   */
  onScan((raw) => {
    const v = normalizeScanned(raw);
    if (isCardCode(v)) return selectByCard(v);
    if (borrower) return lend({ barcode: v, toggle: true });
    return giveBack({ barcode: v });
  });

  drawLog();
  if (borrower?.kind === 'user') selectUser(borrower.id);
  else if (borrower?.kind === 'class') selectClass(borrower);
  else who.focus();
  if (returner) selectReturner(returner);
}

/* ---------- Retour : l'enfant (ou la classe), puis ses livres ---------- */

// Qui rend : { kind: 'user', id } ou { kind: 'class', id, name } ; classe dont on a affiché les avatars.
let returner = null;
let retPickedClass = null;

/** Avatars d'une classe : seuls les enfants qui ont un livre sont actifs. */
async function showReturnKids(cls) {
  retPickedClass = cls;
  const box = $('#ret-who-suggest');
  if (!box) return;
  const [users, fresh] = await Promise.all([api.get('/users' + qs({ class_id: cls.id, role: 'eleve' })), api.get('/classes')]);
  const c = fresh.find((x) => x.id === cls.id) ?? cls;
  const withBooks = users.filter((u) => u.active_loans);
  box.innerHTML = `<div class="kid-grid" style="grid-template-columns:repeat(auto-fill,minmax(110px,1fr));margin-top:.6rem">
      ${c.class_loans ? `<button type="button" class="kid-btn ret-class-loan" style="font-size:.95rem;padding:.6rem .3rem;border-style:dashed">
        <span class="avatar" style="font-size:2rem">📦</span>Toute la classe<span class="badge">${c.class_loans} 📖</span></button>` : ''}
      ${users.map((u) => `<button type="button" class="kid-btn" data-id="${u.id}" ${u.active_loans ? '' : 'disabled'} style="font-size:.95rem;padding:.6rem .3rem">
        <span class="avatar" style="font-size:2rem">${esc(u.avatar)}</span>${esc(u.first_name)} ${esc(u.last_name[0] ?? '')}.
        ${u.active_loans ? `<span class="badge ${u.overdue_loans ? 'badge-late' : ''}">${u.active_loans} 📖</span>` : ''}</button>`).join('')}</div>
    ${!withBooks.length && !c.class_loans ? '<p class="muted small">Aucun livre à rendre dans cette classe.</p>' : ''}`;
  for (const k of $$('.kid-btn[data-id]', box)) k.onclick = () => selectReturner({ kind: 'user', id: Number(k.dataset.id) });
  const cl = $('.ret-class-loan', box);
  if (cl) cl.onclick = () => selectReturner({ kind: 'class', id: c.id, name: c.name });
}

/** Les livres de l'enfant (ou de la classe), en grands boutons : un clic = rendu. */
async function selectReturner(who) {
  const box = $('#returner');
  if (!box) return;
  let info;
  if (who.kind === 'class') {
    const loans = await api.get('/loans' + qs({ loan_class_id: who.id }));
    info = { ...who, avatar: '📦', title: `Classe ${who.name}`, first_name: 'la classe', loans };
  } else {
    const u = await api.get(`/users/${who.id}`);
    info = { ...who, avatar: u.avatar, title: `${u.first_name} ${u.last_name}`, first_name: u.first_name, loans: u.loans };
  }
  returner = info;
  $('#ret-who').value = '';
  $('#ret-who-suggest').innerHTML = '';
  const late = info.loans.filter((l) => l.overdue).length;
  box.innerHTML = `<div class="borrower">
      <span class="avatar-lg">${esc(info.avatar)}</span>
      <div class="grow"><b>${esc(info.title)}</b><br><span class="muted small">${plural(info.loans.length, 'livre à rendre', 'livres à rendre')}</span>
        ${late ? `<br><span class="badge badge-late">⚠️ ${plural(late, 'retard')}</span>` : ''}</div>
      <button class="icon-btn" id="clear-returner" title="Changer">✕</button></div>
    <p class="small" style="margin:.6rem 0 .3rem"><b>2. Quel livre ?</b> <span class="muted">— touchez le livre rendu</span></p>
    ${info.loans.length ? `<div class="suggest return-books">${info.loans.map((l) => `<button type="button" data-loan="${l.id}">
        ${cover(l, 'cover-sm')}<span class="grow"><b>${esc(l.title)}</b><br><span class="muted small">n° ${esc(l.barcode ?? '')}
        — ${l.overdue ? `<span class="badge badge-late">en retard de ${plural(l.days_late, 'jour')}</span>` : `à rendre le ${fmtDate(l.due_at)}`}</span></span>
        <span class="btn btn-sm btn-primary">📥 Rendre</span></button>`).join('')}</div>
      ${info.loans.length > 1 ? `<div class="actions" style="margin-top:.4rem"><button class="btn btn-sm" id="return-all">📥 Tout rendre (${info.loans.length})</button></div>` : ''}`
    : '<p class="muted">Aucun livre à rendre. 👍</p>'}`;
  $('#clear-returner').onclick = () => nextReturner(true);
  for (const b of $$('button[data-loan]', box)) b.onclick = () => returnAndConfirm({ loan_id: Number(b.dataset.loan) });
  const all = $('#return-all', box);
  if (all) all.onclick = async () => {
    if (!(await confirmBox(`Rendre les ${info.loans.length} livres de ${info.title} ?`, { ok: 'Tout rendre' }))) return;
    const results = [];
    for (const l of info.loans) {
      const r = await doReturn({ loan_id: l.id });
      if (r) results.push(r);
    }
    if (results.length) confirmReturn(results[results.length - 1], 0, results);
  };
}

/** Remet la colonne « Rendre » à zéro et réaffiche les avatars de la classe. */
function nextReturner(focusOnly = false) {
  returner = null;
  const box = $('#returner');
  if (!box) return;
  box.innerHTML = '';
  if (retPickedClass && !focusOnly) return showReturnKids(retPickedClass);
  $('#ret-who').focus();
}

/** Rend un livre (journal, livre réservé à mettre de côté). Résultat, ou null en cas d'erreur. */
async function doReturn(target) {
  try {
    const r = await api.post('/loans/return', target);
    addLog(r.days_late ? 'warn' : 'ok', `📥 « ${r.title} » (n° ${r.barcode ?? '?'}) rendu par ${r.first_name ? `${r.first_name} ${r.last_name}` : 'la classe'}${r.days_late ? ` — ${plural(r.days_late, 'jour')} de retard` : ''}`);
    if (r.reserved_for) addLog('warn', `🔖 Mettez « ${r.title} » de côté : il est réservé pour ${r.reserved_for}`);
    return r;
  } catch (err) {
    addLog('err', err.message);
    toast(err.message, 'error');
    return null;
  }
}

async function returnAndConfirm(target) {
  const r = await doReturn(target);
  if (!r) return;
  const left = returner ? returner.loans.filter((l) => l.id !== r.id).length : 0;
  confirmReturn(r, left);
  if (borrower) refreshBorrower();
}

/**
 * Fenêtre de confirmation du retour. « Élève suivant » (ou Entrée, ou 5 secondes) remet la colonne à zéro ;
 * un livre réservé par quelqu'un d'autre garde la fenêtre ouverte : il faut le mettre de côté.
 */
function confirmReturn(r, left, all = null) {
  const who = r.first_name ? `${r.first_name} ${r.last_name}` : 'la classe';
  const reserved = (all ?? [r]).filter((x) => x.reserved_for);
  const dlg = modal(all && all.length > 1 ? `📥 ${all.length} livres rendus` : '📥 Livre rendu', `<div class="loan-ok">
      ${cover(r, 'cover-md')}
      <div><p class="loan-ok-title">${all && all.length > 1 ? all.map((x) => esc(x.title)).join('<br>') : esc(r.title)}</p>
        ${all && all.length > 1 ? '' : `<p class="muted">n° ${esc(r.barcode ?? '')}</p>`}
        <p class="loan-ok-who"><span class="avatar-lg">${esc(r.avatar ?? '📦')}</span><b>${esc(who)}</b></p>
        ${r.days_late ? `<p><span class="badge badge-late">Rendu avec ${plural(r.days_late, 'jour')} de retard</span></p>` : '<p>Merci ! 👍</p>'}
        ${reserved.map((x) => `<p class="reserved-alert">🔖 Mettez « ${esc(x.title)} » de côté : réservé pour <b>${esc(x.reserved_for)}</b></p>`).join('')}</div></div>
    <div class="actions">
      ${left ? `<button class="btn" data-same>📥 Un autre livre ${r.first_name ? `de ${esc(r.first_name)}` : 'de la classe'} (${left})</button>` : ''}
      <button class="btn btn-primary" data-next autofocus>👍 Élève suivant</button></div>
    ${reserved.length ? '' : '<p class="small muted" data-countdown style="text-align:right;margin:.4rem 0 0">Se ferme tout seul dans <span data-count>5</span> s</p>'}`);
  let choice = 'next';
  let timer = null;
  if (!reserved.length) {
    let n = 5;
    timer = setInterval(() => {
      n--;
      const c = dlg.querySelector('[data-count]');
      if (c) c.textContent = n;
      if (n <= 0) dlg.close();
    }, 1000);
    dlg.addEventListener('pointerdown', () => { clearInterval(timer); dlg.querySelector('[data-countdown]')?.remove(); }, { once: true });
  }
  dlg.querySelector('[data-same]')?.addEventListener('click', () => { choice = 'same'; dlg.close(); });
  dlg.querySelector('[data-next]').onclick = () => dlg.close();
  dlg.addEventListener('close', () => {
    clearInterval(timer);
    if (!$('#returner')) return; // page quittée
    if (choice === 'same' && returner) selectReturner(returner);
    else nextReturner();
  });
}

let nextBorrower = () => {};

function clearBorrower() {
  borrower = null;
  if (!$('#borrower')) return;
  $('#borrower').innerHTML = '';
  $('#loan-code').value = '';
  $('#book-suggest').innerHTML = '';
  $('#book-step').hidden = true;
}

/** Fenêtre de confirmation du prêt ; « Élève suivant » (ou Entrée, ou 5 secondes) remet le comptoir à zéro. */
function confirmLoan(r) {
  const forClass = borrower.kind === 'class';
  const name = forClass ? `Classe ${borrower.name}` : `${borrower.first_name} ${borrower.last_name}`;
  const firstName = forClass ? 'la classe' : borrower.first_name;
  const dlg = modal('✅ Livre prêté', `<div class="loan-ok">
      ${cover(r, 'cover-md')}
      <div><p class="loan-ok-title">${esc(r.title)}</p>
        <p class="muted">n° ${esc(r.barcode)}</p>
        <p class="loan-ok-who"><span class="avatar-lg">${esc(forClass ? '📦' : borrower.avatar)}</span><b>${esc(name)}</b></p>
        <p>À rendre le <b>${fmtDate(r.due_at)}</b></p></div></div>
    <div class="actions">
      <button class="btn" data-same>📖 Un autre livre pour ${esc(firstName)}</button>
      <button class="btn btn-primary" data-next autofocus>👍 ${forClass ? 'Terminé' : 'Élève suivant'}</button></div>
    <p class="small muted" data-countdown style="text-align:right;margin:.4rem 0 0">Se ferme tout seul dans <span data-count>5</span> s</p>`);
  let choice = 'next';
  let left = 5;
  const timer = setInterval(() => {
    left--;
    const c = dlg.querySelector('[data-count]');
    if (c) c.textContent = left;
    if (left <= 0) dlg.close();
  }, 1000);
  // Un geste dans la fenêtre arrête le compte à rebours.
  const stop = () => { clearInterval(timer); dlg.querySelector('[data-countdown]')?.remove(); };
  dlg.addEventListener('pointerdown', stop, { once: true });
  dlg.querySelector('[data-same]').onclick = () => { choice = 'same'; dlg.close(); };
  dlg.querySelector('[data-next]').onclick = () => dlg.close();
  dlg.addEventListener('close', async () => {
    clearInterval(timer);
    if (!$('#borrower') || !borrower) return; // page quittée
    if (choice === 'same' || forClass) {
      $('#loan-code').value = '';
      $('#book-suggest').innerHTML = '';
      await refreshBorrower();
      $('#loan-code').focus();
    } else {
      nextBorrower();
    }
  });
}

/** Carte de lecteur lue : l'élève devient l'emprunteur (s'il existe toujours et n'est pas archivé). */
async function selectByCard(code) {
  try {
    const r = await api.get('/scan' + qs({ code }));
    if (r.kind !== 'user') return;
    if (!r.user.active) { toast(`${r.user.first_name} ${r.user.last_name} : compte archivé`, 'error'); return; }
    await selectUser(r.user.id);
    addLog('ok', `📇 Carte de ${r.user.first_name} ${r.user.last_name}`);
  } catch (err) { toast(err.message, 'error'); }
}

async function lend(target, ignore_reservation = false) {
  if (!borrower) return;
  const who = borrower.kind === 'class' ? { class_id: borrower.id } : { user_id: borrower.id };
  try {
    const r = await api.post('/loans', { ...who, ...target, ignore_reservation });
    if (r.returned) {
      // Livre déjà chez cet emprunteur : la douchette l'a rendu.
      const x = r.returned;
      addLog(x.days_late ? 'warn' : 'ok', `📥 « ${x.title} » (n° ${x.barcode ?? '?'}) rendu par ${borrowerName()}${x.days_late ? ` — ${plural(x.days_late, 'jour')} de retard` : ''}`);
      if (x.reserved_for) addLog('warn', `🔖 Mettez « ${x.title} » de côté : il est réservé pour ${x.reserved_for}`);
      toast(x.reserved_for ? `📥 Rendu. Mettez-le de côté pour ${x.reserved_for}` : `📥 « ${x.title} » rendu`);
      $('#loan-code').value = '';
      $('#book-suggest').innerHTML = '';
      await refreshBorrower();
      if (returner) await selectReturner(returner);
      $('#loan-code').focus();
      return;
    }
    addLog('ok', `📤 « ${r.title} » (n° ${r.barcode}) prêté à ${borrowerName()} — retour le ${fmtDate(r.due_at)}`);
    confirmLoan(r);
    return;
  } catch (err) {
    if (err.code === 'reserved' && await confirmBox(`${err.message}. Le prêter quand même ?`, { ok: 'Prêter quand même' })) {
      return lend(target, true);
    }
    addLog('err', err.message);
    toast(err.message, 'error');
  }
  $('#loan-code').focus();
}

/** Retour depuis la saisie directe (numéro, titre) ou depuis la fiche de l'emprunteur côté prêt. */
async function giveBack(target) {
  const r = await doReturn(target);
  if (!r) { $('#return-code')?.focus(); return; }
  $('#return-code').value = '';
  $('#return-suggest').innerHTML = '';
  if (borrower) await refreshBorrower();
  if (returner) await selectReturner(returner);
  if (r.reserved_for) toast(`Réservé ! Mettez ce livre de côté pour ${r.reserved_for}`);
  else toast(`📥 « ${r.title} » rendu`);
  $('#return-code').focus();
}

const borrowerName = () => (borrower.kind === 'class' ? `la classe ${borrower.name}` : borrower.first_name);
const refreshBorrower = () => (borrower.kind === 'class' ? selectClass(borrower) : selectUser(borrower.id));

async function selectUser(id) {
  const u = await api.get(`/users/${id}`);
  borrower = { kind: 'user', ...u };
  const settings = state.settings ?? (state.settings = await api.get('/settings'));
  const max = Number(settings[`max_loans_${u.role}`] ?? 2);
  showBorrower({
    avatar: u.avatar,
    title: `${u.first_name} ${u.last_name}`,
    sub: `${u.class_name ?? roleLabel(u.role)} · ${u.loans.length}/${max} prêt(s)`,
    loans: u.loans,
    reservations: u.reservations,
  });
}

async function selectClass(cls) {
  const loans = await api.get('/loans' + qs({ loan_class_id: cls.id }));
  borrower = { kind: 'class', id: cls.id, name: cls.name };
  showBorrower({ avatar: '📦', title: `Classe ${cls.name}`, sub: `Prêt pour toute la classe · ${plural(loans.length, 'livre')}`, loans, reservations: [] });
}

function showBorrower({ avatar, title, sub, loans, reservations }) {
  const late = loans.filter((l) => l.overdue);
  $('#who-suggest').innerHTML = '';
  $('#who').value = '';
  $('#borrower').innerHTML = `<div class="borrower">
      <span class="avatar-lg">${esc(avatar)}</span>
      <div class="grow"><b>${esc(title)}</b><br><span class="muted small">${esc(sub)}</span>
        ${late.length ? `<br><span class="badge badge-late">⚠️ ${plural(late.length, 'retard')}</span>` : ''}</div>
      <button class="icon-btn" id="clear-borrower" title="Changer d'emprunteur">✕</button></div>
    ${reservations.length ? `<ul class="log">${reservations.map((r) => `<li class="warn">🔖 ${esc(r.title)} —
      ${r.status === 'prete' ? '<b>mis de côté, à remettre</b>' : 'réservé, en attente du retour'}</li>`).join('')}</ul>` : ''}
    ${loans.length ? `<ul class="log">${loans.map((l) => `<li class="${l.overdue ? 'err' : ''}">📖 ${esc(l.title)} <span class="muted small">n° ${esc(l.barcode ?? '')}
      — ${l.overdue ? `en retard de ${plural(l.days_late, 'jour')}` : `à rendre le ${fmtDate(l.due_at)}`}</span>
      <button class="btn btn-sm give-back" data-loan="${l.id}" style="float:right">Rendre</button></li>`).join('')}</ul>` : ''}`;
  $('#clear-borrower').onclick = () => {
    clearBorrower();
    $('#who').focus();
  };
  for (const b of $$('.give-back')) b.onclick = () => giveBack({ loan_id: Number(b.dataset.loan) });
  $('#book-step').hidden = false;
  if (document.activeElement !== $('#return-code')) $('#loan-code').focus();
}

function addLog(cls, text) {
  log.unshift({ cls, text, at: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) });
  log.length = Math.min(log.length, 40);
  drawLog();
}

function drawLog() {
  const el = $('#log');
  if (el) el.innerHTML = log.map((l) => `<li class="${l.cls}"><span class="muted small">${l.at}</span> ${esc(l.text)}</li>`).join('')
    || '<li class="muted">Rien pour le moment.</li>';
}

/* ---------- Tableaux de prêts ---------- */

/**
 * Classes qu'on peut choisir : toutes pour l'admin, les siennes pour un·e enseignant·e.
 * Renvoie aussi le menu (vide s'il n'y a qu'une classe) et la phrase qui rappelle le périmètre.
 */
async function classScope(query, what) {
  const admin = state.user.role === 'admin';
  const classes = (await api.get('/classes')).filter((c) => admin || c.teacher_ids.includes(state.user.id));
  const classId = classes.some((c) => String(c.id) === String(query.class_id)) ? String(query.class_id) : '';
  const select = (id) => (admin || classes.length > 1 ? `<select id="${id}" style="width:auto" aria-label="Classe">
      <option value="">${admin ? 'Toutes les classes' : 'Toutes mes classes'}</option>
      ${classes.map((c) => `<option value="${c.id}" ${String(c.id) === classId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>` : '');
  const note = admin ? '' : !classes.length
    ? `<p class="muted small no-print">Aucune classe ne vous est attribuée : seuls vos propres emprunts apparaissent ici. L'administrateur peut vous rattacher à une classe dans Paramètres → Classes.</p>`
    : `<p class="muted small no-print">${what} de ${classes.length > 1 ? 'vos classes' : 'votre classe'} uniquement.</p>`;
  return { admin, classes, classId, picked: classes.find((c) => String(c.id) === classId), select, note };
}

async function loanTable(el, query, tab) {
  // Prêts en cours : limités aux classes de l'enseignant·e ; l'historique reste celui de l'école.
  const current = tab !== 'history';
  const sc = current ? await classScope(query, 'Prêts') : null;
  const classes = current ? sc.classes : await api.get('/classes');
  const classId = current ? sc.classId : query.class_id;
  const loans = await api.get('/loans' + qs({ status: current ? 'current' : 'history', class_id: classId || undefined, limit: current ? 2000 : 300 }));
  el.innerHTML = `<div class="row no-print" style="margin-bottom:.8rem">
      ${current ? sc.select('class-filter') : `<select id="class-filter" style="width:auto"><option value="">Toutes les classes</option>
        ${classes.map((c) => `<option value="${c.id}" ${String(query.class_id) === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>`}
      <span class="muted">${plural(loans.length, 'prêt')}</span><span class="grow"></span>
      <button class="btn" data-print>🖨️ Imprimer</button></div>
    ${current ? sc.note : ''}
    ${loans.length ? `<div class="table-wrap"><table><thead><tr><th>Emprunteur</th><th>Classe</th><th>Document</th><th>N°</th>
      <th>Prêté le</th><th>${tab === 'history' ? 'Rendu le' : 'À rendre le'}</th>${tab === 'history' ? '' : '<th class="no-print"></th>'}</tr></thead>
      <tbody>${loans.map((l) => `<tr>
        <td>${l.user_id ? `<a href="#/usager/${l.user_id}">${esc(l.avatar)} ${esc(l.first_name)} ${esc(l.last_name)}</a>${l.user_active ? '' : ' <span class="badge badge-warn">parti</span>'}` : `📦 <b>Toute la classe</b>`}</td>
        <td>${esc(l.class_name ?? '')}</td>
        <td>${l.document_id ? `<a href="#/document/${l.document_id}">${esc(l.title)}</a>` : esc(l.title)} <span class="cote small">${esc(l.cote ?? '')}</span></td>
        <td class="small">${esc(l.barcode ?? '')}</td>
        <td class="nowrap">${fmtDate(l.loaned_at)}</td>
        <td class="nowrap">${tab === 'history' ? `${fmtDate(l.returned_at)}${l.lost ? ' <span class="badge badge-late">perdu</span>' : ''}`
          : `${fmtDate(l.due_at)} ${l.overdue ? `<span class="badge badge-late">+${l.days_late} j</span>` : ''}`}</td>
        ${tab === 'history' ? '' : `<td class="no-print nowrap">
          <button class="btn btn-sm act" data-act="return" data-id="${l.id}">Retour</button>
          <button class="btn btn-sm act" data-act="renew" data-id="${l.id}" title="Prolonger">⏩</button>
          <button class="btn btn-sm act" data-act="lost" data-id="${l.id}" title="Déclarer perdu">❓</button></td>`}
      </tr>`).join('')}</tbody></table></div>` : '<div class="empty">Aucun prêt.</div>'}`;

  const filter = $('#class-filter', el);
  if (filter) filter.onchange = (e) => navigate('#/prets' + qs({ vue: tab, class_id: e.target.value }));
  bindLoanActions(el);
}

function bindLoanActions(el) {
  for (const b of $$('.act', el)) {
    b.onclick = async () => {
      const id = Number(b.dataset.id);
      try {
        if (b.dataset.act === 'return') {
          const r = await api.post('/loans/return', { loan_id: id });
          toast(r.reserved_for ? `Retour enregistré — à mettre de côté pour ${r.reserved_for}` : 'Retour enregistré');
        }
        if (b.dataset.act === 'renew') { const r = await api.post(`/loans/${id}/renew`); toast(`Prolongé jusqu'au ${fmtDate(r.due_at)}`); }
        if (b.dataset.act === 'lost') {
          if (!(await confirmBox('Déclarer ce livre perdu ? Le prêt sera clôturé et l\'exemplaire marqué « perdu ».', { danger: true, ok: 'Déclarer perdu' }))) return;
          await api.post('/loans/return', { loan_id: id, lost: true }); toast('Exemplaire déclaré perdu');
        }
        navigate(location.hash);
      } catch (e) { toast(e.message, 'error'); }
    };
  }
}

/* ---------- Retards ---------- */

function groupByClass(loans) {
  const byClass = new Map();
  for (const l of loans) {
    const k = l.class_name ?? (l.role === 'eleve' ? 'Sans classe' : 'Adultes');
    if (!byClass.has(k)) byClass.set(k, []);
    byClass.get(k).push(l);
  }
  return byClass;
}

const who = (l) => (l.user_id
  ? `${esc(l.avatar)} ${esc(l.first_name)} ${esc(l.last_name)}${l.user_active ? '' : ' <span class="badge badge-warn">parti</span>'}`
  : '📦 <b>Toute la classe</b>');

async function overdue(el, query) {
  // L'admin choisit parmi toutes les classes ; un·e enseignant·e seulement parmi les siennes.
  const { classId, picked, select, note: scopeNote } = await classScope(query, 'Retards');
  const mode = query.mode === 'slips' ? 'slips' : 'table';
  const loans = await api.get('/loans' + qs({ status: 'overdue', class_id: classId || undefined }));
  const link = (o) => '#/retards' + qs({ class_id: classId || undefined, mode: mode === 'slips' ? 'slips' : undefined, ...o });
  el.innerHTML = `<div class="row no-print" style="margin-bottom:.8rem">
      ${select('late-class')}
      <span class="muted">${plural(loans.length, 'livre')} en retard${picked ? ` en ${esc(picked.name)}` : ''}</span><span class="grow"></span>
      <a class="btn" href="${link({ mode: mode === 'slips' ? undefined : 'slips' })}">${mode === 'slips' ? '📋 Vue tableau' : '✉️ Mots pour les familles'}</a>
      <a class="btn" href="/api/loans/overdue.csv${qs({ class_id: classId || undefined })}" download>⬇️ CSV</a>
      <button class="btn btn-primary" data-print>🖨️ Imprimer</button></div>
    ${scopeNote}
    ${!loans.length ? `<div class="empty">🎉 Aucun retard${picked ? ` en ${esc(picked.name)}` : ''} !</div>` : mode === 'slips' ? slips(loans.filter((l) => l.user_id)) : [...groupByClass(loans)].map(([cls, list]) => `
      <div class="card" style="break-inside:avoid"><h2 style="margin-top:0">${esc(cls)} <span class="muted small">(${list.length})</span></h2>
      <div class="table-wrap"><table><thead><tr><th>Emprunteur</th><th>Document</th><th>N°</th><th>À rendre le</th><th class="num">Retard</th><th class="no-print"></th></tr></thead>
      <tbody>${list.map((l) => `<tr><td>${who(l)}</td><td>${esc(l.title)}</td>
        <td class="small">${esc(l.barcode ?? '')}</td><td>${fmtDate(l.due_at)}</td>
        <td class="num"><span class="badge badge-late">${plural(l.days_late, 'jour')}</span></td>
        <td class="no-print nowrap"><button class="btn btn-sm act" data-act="return" data-id="${l.id}">Retour</button>
          <button class="btn btn-sm act" data-act="renew" data-id="${l.id}">⏩</button></td></tr>`).join('')}</tbody></table></div></div>`).join('')}`;
  const sel = $('#late-class', el);
  if (sel) sel.onchange = () => navigate(link({ class_id: sel.value || undefined }));
  bindLoanActions(el);
}

function slips(loans) {
  const byUser = new Map();
  for (const l of loans) {
    if (!byUser.has(l.user_id)) byUser.set(l.user_id, []);
    byUser.get(l.user_id).push(l);
  }
  // Signé par la personne connectée (l'enseignant·e qui imprime) ; prénom de l'enfant seulement.
  const me = state.user;
  const signature = `${me.first_name} ${me.last_name}`;
  const today = new Date().toLocaleDateString('fr-FR');
  return `<div class="slips">${[...byUser.values()].map((list) => {
    const u = list[0];
    const many = list.length > 1;
    return `<div class="slip">
      <p class="slip-head"><b>${esc(state.info.school_name)} — Bibliothèque</b><span class="muted small">${today}</span></p>
      <p>Bonjour,<br><b>${esc(u.first_name)}</b>${u.class_name ? ` <span class="muted">(${esc(u.class_name)})</span>` : ''}
        n'a pas encore rendu ${many ? 'les livres suivants' : 'le livre suivant'} :</p>
      <ul>${list.map((l) => `<li><b>${esc(l.title)}</b> — à rendre le ${fmtDate(l.due_at)}</li>`).join('')}</ul>
      <p class="small">Merci de bien vouloir ${many ? 'les' : 'le'} rapporter à l'école.
        Si ${many ? 'un livre est perdu ou abîmé' : 'le livre est perdu ou abîmé'}, n'hésitez pas à nous en parler.</p>
      <p class="slip-sign">${esc(signature)}</p>
    </div>`;
  }).join('<div class="cut-line" aria-hidden="true"><span>✂</span></div>')}</div>`;
}

/* ---------- Réservations ---------- */

async function reservations(el) {
  const list = await api.get('/reservations');
  el.innerHTML = `<p class="muted no-print">Pour réserver un livre : ouvrez sa fiche puis « Réserver pour… ». Les élèves peuvent aussi appuyer sur « Je le veux ! ».
      Quand un livre réservé est rendu, l'application vous prévient de le mettre de côté.</p>
    ${list.length ? `<div class="table-wrap"><table><thead><tr><th>Livre</th><th>Pour</th><th>Classe</th><th>Depuis le</th><th>Situation</th><th></th></tr></thead>
      <tbody>${list.map((r) => `<tr class="${r.status === 'prete' ? 'row-warn' : ''}">
        <td><a href="#/document/${r.document_id}">${esc(r.title)}</a> <span class="cote small">${esc(r.cote ?? '')}</span></td>
        <td>${esc(r.avatar)} ${esc(r.first_name)} ${esc(r.last_name)}</td><td>${esc(r.class_name ?? '')}</td>
        <td>${fmtDate(r.created_at)}</td>
        <td>${r.status === 'prete' ? '<span class="badge badge-warn">📚 Mis de côté — à lui remettre</span>' : '<span class="badge">⏳ Attend le retour</span>'}</td>
        <td class="num"><button class="btn btn-sm cancel" data-id="${r.id}">Annuler</button></td></tr>`).join('')}</tbody></table></div>`
    : '<div class="empty">Aucune réservation en cours.</div>'}`;
  for (const b of $$('.cancel', el)) {
    b.onclick = async () => {
      const r = await api.del(`/reservations/${b.dataset.id}`);
      toast(r.reserved_for ? `Annulée — le livre est maintenant pour ${r.reserved_for}` : 'Réservation annulée');
      navigate(location.hash);
    };
  }
}

/* ---------- Fin d'année ---------- */

async function endOfYear(el, query) {
  const classes = await api.get('/classes');
  const loans = await api.get('/loans' + qs({ class_id: query.class_id, limit: 5000 }));
  const y = new Date().getMonth() >= 7 ? new Date().getFullYear() + 1 : new Date().getFullYear();
  const deadline = query.date ?? `${y}-06-26`;
  el.innerHTML = `<div class="card no-print">
      <p style="margin-top:0">Avant les grandes vacances, tous les livres doivent revenir à la bibliothèque.</p>
      <form class="row" id="f">
        <label>Date limite <input type="date" name="date" value="${esc(deadline)}" style="width:auto"></label>
        <label>Classe <select name="class_id" style="width:auto"><option value="">Toutes</option>
          ${classes.map((c) => `<option value="${c.id}" ${String(query.class_id) === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
        <button type="button" class="btn" id="apply">📅 Fixer cette date de retour pour ces ${loans.length} prêts</button>
        <button type="button" class="btn btn-primary" data-print>🖨️ Imprimer les listes par classe</button></form></div>
    ${!loans.length ? '<div class="empty">🎉 Tous les livres sont rentrés !</div>' : [...groupByClass(loans)].map(([cls, list]) => `
      <div class="card print-page"><h2 style="margin-top:0">${esc(cls)} — livres à rendre avant le ${fmtDate(deadline)}</h2>
        <p class="muted small">${esc(state.info.school_name)} · ${plural(list.length, 'livre')}</p>
        <table class="dense"><thead><tr><th>Emprunteur</th><th>Livre</th><th>N°</th><th>Rendu ✓</th></tr></thead>
        <tbody>${list.map((l) => `<tr><td>${who(l)}</td><td>${esc(l.title)}</td><td>${esc(l.barcode ?? '')}</td><td>☐</td></tr>`).join('')}</tbody></table></div>`).join('')}`;
  const f = $('#f');
  f.onchange = () => navigate('#/prets' + qs({ vue: 'fin', date: f.date.value, class_id: f.class_id.value }));
  $('#apply').onclick = async () => {
    if (!(await confirmBox(`Tous ces prêts devront être rendus le ${fmtDate(f.date.value)} au plus tard. Continuer ?`))) return;
    const r = await api.post('/loans/due-date', { due_at: f.date.value, class_id: f.class_id.value || undefined });
    toast(`${plural(r.updated, 'prêt')} mis à jour`);
    navigate(location.hash);
  };
}

/* ---------- Élèves partis avec un livre ---------- */

async function departed(el, query) {
  const loans = await api.get('/loans' + qs({ departed: '1' }));
  const mode = query.mode ?? 'table';
  el.innerHTML = `<p class="muted no-print">Élèves archivés (partis de l'école, par exemple après l'import ONDE de la rentrée)
      qui ont encore un livre. Ils pourront être supprimés dans l'assistant de rentrée une fois le livre rendu ou déclaré perdu.</p>
    <div class="row no-print" style="margin-bottom:.8rem">
      <span class="muted">${plural(loans.length, 'livre')} à récupérer</span><span class="grow"></span>
      ${loans.length ? `<a class="btn" href="#/prets?vue=partis${mode === 'slips' ? '' : '&mode=slips'}">${mode === 'slips' ? '📋 Vue tableau' : '✉️ Mots pour les familles'}</a>
      <button class="btn btn-primary" data-print>🖨️ Imprimer</button>` : ''}</div>
    ${!loans.length ? '<div class="empty">🎉 Aucun livre chez un élève parti.</div>' : mode === 'slips' ? slips(loans)
      : `<div class="table-wrap"><table><thead><tr><th>Élève</th><th>Ancienne classe</th><th>Livre</th><th>N°</th><th>À rendre le</th><th class="no-print"></th></tr></thead>
        <tbody>${loans.map((l) => `<tr><td><a href="#/usager/${l.user_id}">${esc(l.avatar)} ${esc(l.first_name)} ${esc(l.last_name)}</a></td>
          <td>${esc(l.class_name ?? '')}</td><td>${esc(l.title)}</td><td>${esc(l.barcode ?? '')}</td>
          <td class="nowrap">${fmtDate(l.due_at)}${l.overdue ? ` <span class="badge badge-late">+${l.days_late} j</span>` : ''}</td>
          <td class="no-print nowrap"><button class="btn btn-sm act" data-act="return" data-id="${l.id}">✅ Rendu</button>
            <button class="btn btn-sm act" data-act="lost" data-id="${l.id}">❓ Perdu</button></td></tr>`).join('')}</tbody></table></div>`}`;
  bindLoanActions(el);
}
