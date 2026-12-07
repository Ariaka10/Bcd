import { api, qs } from '../api.js';
import { esc, cover, toast, modal, confirmBox, formData, fmtDate, plural, $, $$, debounce, resizeImage, pickImage, uploadCover } from '../ui.js';
import { state, navigate, leaveTo, isAdmin, isCataloguer, typeLabel, loadThemes, themeChips } from '../state.js';
import { addToListDialog } from './catalogue.js';
import { speakButton, authorsSpoken } from '../speech.js';
import { hyphenateIsbn } from '../isbn-format.js';
import { navBar } from '../doc-nav.js';
import { attachSuggest } from '../suggest.js';
import { onScan, normalizeScanned } from '../scanner.js';

const STATES = { ok: 'Bon état', abime: 'Abîmé', perdu: 'Perdu', reparation: 'En réparation' };

export async function render(app, { path, params, query = {} }) {
  await loadThemes();
  if (path === '/document/nouveau') return renderForm(app, null, query.isbn);
  const doc = await api.get(`/documents/${params[0]}`);
  if (path.endsWith('/modifier')) return renderForm(app, doc);
  return renderDetail(app, doc);
}

const REVIEWS = { 3: ['😍', 'Adoré'], 2: ['🙂', 'Bien'], 1: ['😐', 'Bof'] };

function reviewSummary(d) {
  const total = d.reviews[1] + d.reviews[2] + d.reviews[3];
  if (!total) return '';
  return `<p class="reviews">${[3, 2, 1].filter((n) => d.reviews[n]).map((n) => `<span title="${REVIEWS[n][1]}">${REVIEWS[n][0]} ${d.reviews[n]}</span>`).join(' ')}</p>`;
}

/**
 * Taper « ; » dans une liste (auteurs, mots-clés, sujets) écrit « ; » entouré d'espaces :
 * « Dahl, Roald ; Blake, Quentin ». Les espaces déjà tapés ne sont pas doublés.
 */
function autoSeparator(input) {
  input.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    // Espace tapé par habitude juste après « ; » : il y est déjà.
    if (e.key === ' ' && /; $/.test(input.value.slice(0, input.selectionStart))) { e.preventDefault(); return; }
    if (e.key !== ';') return;
    e.preventDefault();
    const { value, selectionStart: a, selectionEnd: b } = input;
    const before = value.slice(0, a).replace(/\s+$/, '');
    const after = value.slice(b).replace(/^\s+/, '');
    input.value = before ? `${before} ; ${after}` : `; ${after}`;
    const pos = before ? before.length + 3 : 2;
    input.setSelectionRange(pos, pos);
    input.dispatchEvent(new Event('input', { bubbles: true })); // cote recalculée
  });
}

/** « Beigel, Christine ; Destours, Christine » → liens « Christine Beigel, Christine Destours » (leurs autres livres). */
function authorLinks(authors) {
  return String(authors).split(';').map((a) => a.trim()).filter(Boolean).map((a) => {
    const name = a.split(',').map((x) => x.trim()).reverse().join(' ');
    return `<a href="#/catalogue${qs({ author: a })}" title="Les autres livres de ${esc(name)}">${esc(name)}</a>`;
  }).join(', ');
}

/** Mots-clés ou sujets séparés par « ; » → liens vers les autres livres sur le même sujet. */
function keywordLinks(list) {
  return String(list).split(';').map((k) => k.trim()).filter(Boolean)
    .map((k) => `<a class="kw-link" href="#/catalogue${qs({ keyword: k })}" title="Les autres livres : ${esc(k)}">${esc(k)}</a>`).join('');
}

/** ISBN avec tirets (comme imprimé dans le livre) et code-barres EAN. */
function isbnHtml(isbn) {
  const h = hyphenateIsbn(isbn);
  return h ? `${esc(h)} <span class="muted small" style="margin-left:.5rem">EAN ${esc(isbn)}</span>` : esc(isbn);
}

async function renderDetail(app, d) {
  if (state.user.role === 'eleve') return kidDetail(app, d);
  const periodical = d.doc_type === 'periodique';
  const nav = await navBar(d.id);
  const meta = [
    ['Auteur(s)', d.authors && { html: authorLinks(d.authors) }], ['Éditeur', d.publisher], ['Année', d.pub_year], ['Pages', d.pages],
    ['Collection', d.series ? d.series + (d.series_number ? ' n° ' + d.series_number : '') : ''],
    ['Type', typeLabel(d.doc_type)],
    // ISBN toujours affiché : s'il manque, on le dit (et on propose de l'ajouter).
    [periodical ? 'ISSN / EAN' : 'ISBN', d.isbn ? { html: isbnHtml(d.isbn) } : { html: `<span class="muted">Non renseigné</span>
      <a class="small" href="#/document/${d.id}/modifier" style="margin-left:.4rem">+ Ajouter</a>` }],
    ['Mots-clés', d.keywords && { html: keywordLinks(d.keywords) }], ['Sujets', d.subjects && { html: keywordLinks(d.subjects) }], ['Public', d.audience], ['Dewey', d.dewey],
    ['Périodicité', d.periodicity], ['Abonnement jusqu\'au', d.subscription_end ? fmtDate(d.subscription_end) : ''],
    ['Emplacement', d.location], ['Notes', d.notes], ['Prêts au total', d.loan_count],
  ].filter(([, v]) => v !== null && v !== undefined && v !== '');

  app.innerHTML = `
    <div class="page-head no-print"><div class="row"><a href="javascript:history.back()" class="btn btn-back"><span class="arrow">⬅</span> Retour</a>${nav}</div>
      <div class="row">
        ${isCataloguer() ? '' : `<button class="btn" id="reserve">🔖 Réserver pour…</button>
        <button class="btn" id="to-list">📋 Ajouter à une liste</button>`}
        <a class="btn" href="#/document/${d.id}/modifier">✏️ Modifier</a></div></div>
    <div class="card doc-detail">
      <div>${cover(d, 'cover-lg')}
        ${coverCredit(d)}
        <details class="cover-menu no-print">
          <summary class="btn btn-sm">🖼️ Couverture ▾</summary>
          <div class="cover-menu-list" role="menu">
            <button type="button" role="menuitem" id="set-cover">📷 ${d.cover_url ? 'Changer : photo ou image du PC' : 'Photo ou image du PC'}</button>
            <button type="button" role="menuitem" id="search-cover">🔎 Chercher par titre et auteur</button>
            ${d.cover_url ? '<button type="button" role="menuitem" id="rm-cover">🗑️ Retirer l\'image</button>' : ''}</div></details></div>
      <div>
        <h1>${esc(d.title)}</h1>
        ${d.subtitle ? `<p class="muted" style="margin:0">${esc(d.subtitle)}</p>` : ''}
        <p><span class="cote" style="font-size:1.2rem">${esc(d.cote ?? '')}</span>
          <span class="badge ${d.available_count ? 'badge-ok' : 'badge-late'}" style="margin-left:.5rem">
          ${d.available_count ? `${plural(d.available_count, 'exemplaire disponible', 'exemplaires disponibles')}` : 'Tous les exemplaires sont empruntés'}</span></p>
        ${d.themes.length ? `<p>${themeChips(d.themes)}</p>` : ''}
        ${reviewSummary(d)}
        ${d.summary ? `<p>${esc(d.summary)}</p>` : ''}
        <dl class="meta-list">${meta.map(([k, v]) => `<dt>${k}</dt><dd>${v?.html ?? esc(v)}</dd>`).join('')}</dl>
        ${d.source_url ? `<p class="small"><a href="${esc(d.source_url)}" target="_blank" rel="noopener">Voir la notice d'origine (${esc(d.source)})</a></p>` : ''}
        ${d.lists?.length ? `<p class="small">Listes : ${d.lists.map((l) => `<a href="#/liste/${l.id}">${esc(l.name)}</a>`).join(', ')}</p>` : ''}
      </div>
    </div>
    ${d.reservations.length ? `<div class="card"><h2 style="margin-top:0">🔖 Réservations</h2><ul class="log">
      ${d.reservations.map((r) => `<li class="${r.status === 'prete' ? 'warn' : ''}">${esc(r.avatar)} <b>${esc(r.first_name)} ${esc(r.last_name)}</b>
        <span class="muted small">${esc(r.class_name ?? '')} · le ${fmtDate(r.created_at)}</span> —
        ${r.status === 'prete' ? '<b>mis de côté, à lui remettre</b>' : 'en attente du retour'}
        <button class="btn btn-sm cancel-res" data-id="${r.id}" style="float:right">Annuler</button></li>`).join('')}</ul></div>` : ''}
    <div class="card"><div class="row"><h2 class="grow" style="margin:0">${periodical ? 'Numéros du magazine' : 'Exemplaires'}</h2>
        ${periodical && isAdmin() && d.copies.some((c) => c.issue_date) ? '<button class="btn btn-sm" id="purge-issues">🧹 Retirer les anciens numéros</button>' : ''}
        <button class="btn btn-sm" id="add-copy">➕ ${periodical ? 'Ajouter un numéro' : 'Ajouter un exemplaire'}</button></div>
      <div class="table-wrap" style="margin-top:.8rem"><table><thead><tr>${periodical ? '<th>Numéro</th><th>Parution</th>' : ''}
        <th>N°</th><th>État</th><th>Acquis le</th><th>Situation</th><th></th></tr></thead>
      <tbody>${d.copies.map((c) => `<tr>
        ${periodical ? `<td><b>${esc(c.issue_label ?? '—')}</b></td><td>${c.issue_date ? esc(monthLabel(c.issue_date)) : ''}</td>` : ''}
        <td><b class="copy-number">${esc(c.barcode)}</b></td>
        <td><select class="copy-state" data-id="${c.id}" style="width:auto">${Object.entries(STATES).map(([k, l]) =>
          `<option value="${k}" ${c.state === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
        <td>${fmtDate(c.acquired_at)}</td>
        <td>${c.loan_id ? `${c.user_id ? `<a href="#/usager/${c.user_id}">${esc(c.borrower)}</a>` : esc(c.borrower)}
          <span class="muted small">${c.user_id ? esc(c.borrower_class ?? '') : ''}</span><br>
          <span class="small ${c.due_at < today() ? 'badge badge-late' : 'muted'}">à rendre le ${fmtDate(c.due_at)}</span>`
          : '<span class="badge badge-ok">En rayon</span>'}</td>
        <td class="num">${isAdmin() && !c.loan_id ? `<button class="icon-btn del-copy" data-id="${c.id}" title="Supprimer l'exemplaire">🗑️</button>` : ''}</td>
      </tr>`).join('') || `<tr><td colspan="7" class="muted">${periodical ? 'Aucun numéro : ajoutez le dernier reçu.' : 'Aucun exemplaire'}</td></tr>`}</tbody></table></div></div>
    ${isAdmin() ? `<div class="danger-zone no-print"><button class="btn btn-sm btn-danger-soft" id="del">🗑️ Supprimer ${periodical ? 'ce magazine' : 'ce livre'} du catalogue</button></div>` : ''}`;

  if ($('#to-list')) $('#to-list').onclick = () => addToListDialog([d.id]);
  if ($('#reserve')) $('#reserve').onclick = () => reserveDialog(d);
  $('#set-cover').onclick = async () => {
    const file = await pickImage();
    if (!file) return;
    try {
      await uploadCover(d.id, await resizeImage(file));
      toast('Couverture enregistrée');
      navigate(location.hash);
    } catch (e) { toast(e.message, 'error'); }
  };
  $('#search-cover').onclick = () => searchCoverDialog(d);
  // Menu « Couverture » : se referme après un choix, un clic ailleurs ou la touche Échap.
  const menu = $('.cover-menu');
  menu.addEventListener('click', (e) => { if (e.target.closest('[role=menuitem]')) menu.open = false; });
  const closeMenu = (e) => {
    if (!document.body.contains(menu)) return document.removeEventListener('click', closeMenu);
    if (!menu.contains(e.target)) menu.open = false;
  };
  document.addEventListener('click', closeMenu);
  menu.addEventListener('keydown', (e) => { if (e.key === 'Escape') { menu.open = false; $('summary', menu).focus(); } });
  if ($('#rm-cover')) $('#rm-cover').onclick = async () => {
    if (!(await confirmBox('Retirer l\'image de couverture de ce livre ?'))) return;
    await api.del(`/documents/${d.id}/cover`);
    if (d.cover_url && !d.cover_url.startsWith('/api/')) await api.put(`/documents/${d.id}`, { cover_url: '' });
    navigate(location.hash);
  };
  for (const b of $$('.cancel-res')) {
    b.onclick = async () => {
      const r = await api.del(`/reservations/${b.dataset.id}`);
      toast(r.reserved_for ? `Réservation annulée — le livre est maintenant mis de côté pour ${r.reserved_for}` : 'Réservation annulée');
      navigate(location.hash);
    };
  }
  if ($('#del')) $('#del').onclick = async () => {
    if (!(await confirmBox(`Supprimer « ${d.title} » et ses ${d.copies.length} exemplaire(s) ?`, { ok: 'Supprimer', danger: true }))) return;
    try { await api.del(`/documents/${d.id}`); toast('Document supprimé'); navigate('#/catalogue'); } catch (e) { toast(e.message, 'error'); }
  };
  if ($('#purge-issues')) $('#purge-issues').onclick = () => purgeIssues(d);
  $('#add-copy').onclick = () => {
    if (periodical) return addIssue(d);
    const dlg = modal('Ajouter des exemplaires', `<form class="grid" id="f">
      <label>Nombre d'exemplaires<input name="count" type="number" min="1" max="50" value="1" autofocus></label>
      <p class="muted small" style="margin:0">Chaque exemplaire reçoit automatiquement le numéro suivant (à écrire sur le livre).</p>
      <details><summary class="small">Choisir le numéro moi-même</summary>
        <label style="margin-top:.4rem">Numéro<input name="barcode"></label></details>
      <div class="actions"><button type="button" class="btn" data-close>Annuler</button><button class="btn btn-primary">Ajouter</button></div></form>`);
    $('#f', dlg).onsubmit = async (e) => {
      e.preventDefault();
      const f = formData(e.target);
      try {
        const r = await api.post(`/documents/${d.id}/copies`, f.barcode ? { barcode: f.barcode } : { count: Number(f.count) });
        dlg.close(); toast(`Ajouté : n° ${r.barcodes.join(', ')}`); navigate(location.hash);
      } catch (err) { toast(err.message, 'error'); }
    };
  };
  for (const sel of $$('.copy-state')) {
    sel.onchange = async () => {
      try { await api.put(`/copies/${sel.dataset.id}`, { state: sel.value }); toast('État mis à jour'); } catch (e) { toast(e.message, 'error'); }
    };
  }
  for (const b of $$('.del-copy')) {
    b.onclick = async () => {
      if (!(await confirmBox('Supprimer cet exemplaire ?', { ok: 'Supprimer', danger: true }))) return;
      try { await api.del(`/copies/${b.dataset.id}`); navigate(location.hash); } catch (e) { toast(e.message, 'error'); }
    };
  }
}

async function reserveDialog(d) {
  const dlg = modal(`Réserver « ${d.title} »`, `<form class="grid" id="f">
    <label>Pour qui ?<input id="who" placeholder="Nom ou prénom…" autocomplete="off" autofocus></label>
    <div id="who-list"></div>
    <p class="muted small" style="margin:0">${d.available_count ? 'Un exemplaire est en rayon : il sera mis de côté tout de suite.'
      : 'Le livre sera mis de côté dès son retour.'}</p></form>`);
  const input = $('#who', dlg);
  const list = $('#who-list', dlg);
  input.oninput = debounce(async () => {
    const q = input.value.trim();
    if (q.length < 2) { list.innerHTML = ''; return; }
    const users = await api.get(`/users?q=${encodeURIComponent(q)}&limit=10`);
    list.innerHTML = `<div class="suggest">${users.map((u) => `<button type="button" data-id="${u.id}">
      <span class="avatar-sm">${esc(u.avatar)}</span><span class="grow">${esc(u.first_name)} ${esc(u.last_name)}</span>
      <span class="muted small">${esc(u.class_name ?? '')}</span></button>`).join('') || '<p class="muted small">Personne trouvé.</p>'}</div>`;
    for (const b of $$('button', list)) {
      b.onclick = async () => {
        try {
          const r = await api.post('/reservations', { document_id: d.id, user_id: Number(b.dataset.id) });
          dlg.close();
          toast(r.status === 'prete' ? 'Réservé — mettez un exemplaire de côté' : 'Réservé — il sera mis de côté au retour');
          navigate(location.hash);
        } catch (err) { toast(err.message, 'error'); }
      };
    }
  }, 200);
  $('#f', dlg).onsubmit = (e) => e.preventDefault();
}

/**
 * Recherche de la couverture avec le titre et l'auteur seulement : plusieurs propositions,
 * l'utilisateur valide celle qui correspond au livre (ou aucune). Rien n'est enregistré sans validation.
 */
async function searchCoverDialog(d) {
  const dlg = modal('Chercher la couverture', `<p class="muted">Recherche de « ${esc(d.title)} »${d.authors ? ` — ${esc(d.authors)}` : ''}
    sur Internet (BnF, Open Library, Google Books)…</p><div class="progress"><span style="width:100%" class="progress-busy"></span></div>`, { wide: true });
  let r;
  try {
    r = await api.post(`/documents/${d.id}/cover/search`, {});
  } catch (e) {
    if (dlg.open) $('.modal-body', dlg).innerHTML = `<p>${esc(e.message)}</p><div class="actions"><button class="btn" data-close>Fermer</button></div>`;
    return;
  }
  if (!dlg.open) return;
  const body = $('.modal-body', dlg);
  if (!r.proposals.length) {
    body.innerHTML = `<p>Aucune couverture trouvée avec ce titre et cet auteur.</p>
      <p class="muted small">Vérifiez l'orthographe du titre (bouton « Modifier »), ou prenez la couverture en photo.</p>
      <div class="actions"><button class="btn" data-close>Fermer</button></div>`;
    return;
  }
  body.innerHTML = `<p>Cliquez sur la couverture qui correspond <b>exactement</b> à votre livre (même édition), puis validez.</p>
    <div class="cover-choices">${r.proposals.map((p) => `
      <button type="button" class="cover-choice" data-i="${p.index}" aria-pressed="false">
        <img src="${p.image}" alt="">
        <span class="small"><b>${esc(p.title ?? '')}</b>${p.authors ? `<br>${esc(p.authors)}` : ''}
          ${p.publisher || p.year ? `<br><span class="muted">${esc([p.publisher, p.year].filter(Boolean).join(', '))}</span>` : ''}
          <br><span class="muted">${esc(ORIGINS[p.origin] ?? 'Internet')}</span></span></button>`).join('')}</div>
    <div class="actions"><button class="btn" data-close>Aucune ne correspond</button>
      <button class="btn btn-primary" id="choose-ok" disabled>✓ Valider cette couverture</button></div>`;
  let chosen = null;
  for (const b of $$('.cover-choice', dlg)) {
    b.onclick = () => {
      for (const o of $$('.cover-choice', dlg)) o.setAttribute('aria-pressed', o === b ? 'true' : 'false');
      chosen = Number(b.dataset.i);
      $('#choose-ok', dlg).disabled = false;
    };
    b.ondblclick = () => $('#choose-ok', dlg).click();
  }
  $('#choose-ok', dlg).onclick = async () => {
    try {
      await api.post(`/documents/${d.id}/cover/choose`, { index: chosen });
      dlg.close();
      toast('Couverture enregistrée');
      navigate(location.hash);
    } catch (e) { toast(e.message, 'error'); }
  };
}

const ORIGINS = { bnf: 'BnF', openlibrary: 'Open Library', google: 'Google Books', amazon: 'Amazon' };

/** Source de la couverture (la licence de la BnF demande de la citer, avec la date de récupération). */
function coverCredit(d) {
  const name = ORIGINS[d.cover_origin];
  if (!name) return '';
  const date = d.cover_date ? ` (${fmtDate(d.cover_date.slice(0, 10))})` : '';
  return `<p class="cover-credit">Couverture : ${d.cover_origin === 'bnf' ? 'Bibliothèque nationale de France' : name}${date}</p>`;
}

/** Fiche simplifiée pour les élèves (maternelle) : grande image, avis en émojis, « Je le veux ! ». */
function kidDetail(app, d) {
  const myRes = d.reservations[0];
  const spoken = [
    `${d.title}.`, d.authors ? `Un livre de ${authorsSpoken(d.authors)}.` : '',
    d.available_count ? 'Il est dans la bibliothèque.' : 'Quelqu\'un l\'a emprunté.',
    d.on_loan_to_me ? 'C\'est toi qui l\'as !' : myRes ? (myRes.status === 'prete' ? 'Il t\'attend : demande-le à la maîtresse !' : 'Tu l\'as réservé.') : '',
  ].filter(Boolean).join(' ');
  app.innerHTML = `<div class="page-head"><a href="javascript:history.back()" class="btn btn-back btn-lg"><span class="arrow">⬅</span> Retour</a></div>
    <div class="card kid-detail">
      ${cover(d, 'cover-xl')}
      <div class="grow">
        <h1>${esc(d.title)}</h1>
        ${speakButton(spoken, { big: true })}
        ${d.themes.length ? `<p>${themeChips(d.themes)}</p>` : ''}
        <p class="dispo big ${d.available_count ? 'yes' : 'no'}">${d.available_count ? '✅ Il est dans la bibliothèque' : '⏳ Quelqu\'un l\'a emprunté'}</p>
        ${d.on_loan_to_me ? '<p class="big">📖 C\'est toi qui l\'as !</p>'
          : myRes ? `<p class="big">🔖 ${myRes.status === 'prete' ? 'Il t\'attend : demande-le à la maîtresse !' : 'Tu l\'as réservé. On te le garde quand il revient.'}</p>
            <button class="btn" id="unreserve">Je ne le veux plus</button>`
          : '<button class="btn btn-primary btn-xl" id="want">🙋 Je le veux !</button>'}
        <h2>Tu as aimé ce livre ?</h2>
        <div class="review-buttons">${[3, 2, 1].map((n) => `<button class="${d.my_review === n ? 'selected' : ''}" data-r="${n}">
          <span>${REVIEWS[n][0]}</span>${REVIEWS[n][1]}</button>`).join('')}</div>
      </div></div>`;
  for (const b of $$('.review-buttons button')) {
    b.onclick = async () => {
      const r = Number(b.dataset.r);
      await api.post(`/documents/${d.id}/review`, { rating: d.my_review === r ? 0 : r });
      d.my_review = d.my_review === r ? null : r;
      for (const x of $$('.review-buttons button')) x.classList.toggle('selected', Number(x.dataset.r) === d.my_review);
      if (d.my_review) toast('Merci ! 🎉');
    };
  }
  const want = $('#want');
  if (want) want.onclick = async () => {
    try { await api.post('/me/reservations', { document_id: d.id }); toast('C\'est noté ! 🔖'); navigate(location.hash); } catch (e) { toast(e.message, 'error'); }
  };
  const un = $('#unreserve');
  if (un) un.onclick = async () => { await api.del(`/reservations/${myRes.id}`); navigate(location.hash); };
}

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function renderForm(app, doc, presetIsbn = null) {
  const d = doc ?? { doc_type: 'album' };
  const types = Object.entries(state.meta.doc_types);
  const field = (name, label, attrs = '', cls = '') => `<label class="${cls}">${label}<input name="${name}" value="${esc(d[name] ?? '')}" ${attrs}></label>`;
  app.innerHTML = `
    <div class="page-head"><h1>${doc ? 'Modifier la notice' : 'Ajouter un document'}</h1>
      <div class="row">${doc ? '' : '<a class="btn" href="#/etiquettes" title="Numéros des livres ajoutés aujourd\'hui, sur planche A4">🏷️ Étiquettes</a>'}
        <button type="button" class="btn btn-ghost" id="cancel-form">Annuler</button></div></div>
    ${doc ? '' : `<form class="isbn-box" id="isbn-form">
      <label>ISBN du livre <span class="muted small">— le numéro écrit sous le code-barres, au dos (978…)</span>
        <input name="isbn" id="isbn-input" inputmode="numeric" data-allow="0-9Xx \\-" placeholder="978…" autofocus></label>
      <button class="btn btn-primary">🔎 Chercher la notice</button></form>
      <p class="title-search-link"><button type="button" class="btn btn-sm btn-ghost" id="title-search">📖 Pas d'ISBN, ou livre introuvable ? Chercher par le titre</button></p>
      <div id="isbn-result"></div>`}
    <form class="card" id="doc-form">
      <div class="grid grid-4">
        <label class="span-2">Titre *<input name="title" value="${esc(d.title ?? '')}" required></label>
        ${field('subtitle', 'Sous-titre', '', 'span-2')}
        <label class="span-2">Auteur(s) <span class="muted small">— « Nom, Prénom » séparés par « ; »</span>
          <input name="authors" value="${esc(d.authors ?? '')}" placeholder="Dahl, Roald ; Blake, Quentin"></label>
        ${field('publisher', '<span>Éditeur<span class="guess-tag small" hidden> — ✨ d\'après l\'ISBN</span></span>')}
        ${field('pub_year', 'Année', 'type="number" min="1500" max="2100"')}
        <label>Type de document<select name="doc_type">${types.map(([k, t]) =>
          `<option value="${k}" ${d.doc_type === k ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}</select></label>
        <label class="span-2">Mots-clés <span class="muted small">— séparés par « ; » (ex. : loup ; peur ; nuit)</span>
          <input name="keywords" value="${esc(d.keywords ?? '')}"></label>
        <div class="span-all"><b>Thèmes</b> ${state.themes.length ? '' : `<span class="muted small">— aucun thème : ${isAdmin()
          ? '<a href="#/themes">créez-en dans Catalogue → Thèmes</a>' : "l'administrateur peut en créer"}</span>`}
          <div class="theme-bar" style="margin-top:.4rem">${state.themes.map((t) => `<label class="chip chip-lg chip-check" style="${t.color ? `--chip:${t.color}` : ''}">
            <input type="checkbox" class="theme-cb" value="${t.id}" ${(d.themes ?? []).some((x) => x.id === t.id) ? 'checked' : ''}>
            ${esc(t.emoji ?? '')} ${esc(t.name)}</label>`).join('')}</div></div>
        ${field('series', 'Collection / série')}
        ${field('series_number', 'N° dans la série')}
        ${field('pages', 'Pages', 'type="number" min="0"')}
        <label class="span-2">Sujets <span class="muted small">— séparés par « ; »</span><input name="subjects" value="${esc(d.subjects ?? '')}"></label>
        ${field('dewey', 'Indice Dewey', 'placeholder="590" data-allow="0-9." inputmode="decimal"')}
        ${field('audience', 'Public / niveau', 'placeholder="Cycle 2, dès 6 ans…"')}
        <div class="cote-field span-2"><label>Cote <input name="cote" id="cote" value="${esc(d.cote ?? '')}" placeholder="Calculée automatiquement"></label>
          <button type="button" class="btn" id="calc-cote" title="Recalculer la cote">🔁 Calculer</button></div>
        ${field('location', 'Emplacement', 'placeholder="Bac albums, étagère 3…"')}
        <label class="periodical-only">Périodicité<select name="periodicity">${['', 'hebdomadaire', 'bimensuel', 'mensuel', 'bimestriel', 'trimestriel']
          .map((p) => `<option value="${p}" ${d.periodicity === p ? 'selected' : ''}>${p || '—'}</option>`).join('')}</select></label>
        ${field('subscription_end', 'Abonnement jusqu\'au', 'type="date"', 'periodical-only')}
        ${field('isbn', 'ISBN / EAN', 'data-allow="0-9Xx \\-" inputmode="numeric"')}
        <label class="span-all">Résumé<textarea name="summary" rows="3">${esc(d.summary ?? '')}</textarea></label>
        <div class="span-2 cover-box"><div id="cover-preview">${cover(d, 'cover-md')}</div>
          <div><b>Couverture</b>
            <div class="row" style="margin:.4rem 0"><button type="button" class="btn btn-sm" id="pick-cover">📷 Choisir une image ou une photo</button>
              <button type="button" class="btn btn-sm btn-ghost" id="clear-cover">✕ Aucune</button></div>
            <p class="muted small" style="margin:0">Astuce : une image copiée (clic droit → « Copier l'image ») se colle ici avec Ctrl+V.</p>
            <details style="margin-top:.4rem"><summary class="small">Adresse web de l'image</summary>
              <input name="cover_url" value="${esc(d.cover_url ?? '')}" style="margin-top:.3rem"></details></div></div>
        <label class="span-2">Notes internes<input name="notes" value="${esc(d.notes ?? '')}"></label>
        ${doc ? '' : `<label class="not-periodical">Nombre d'exemplaires<input name="copies" type="number" min="0" max="50" value="1"></label>
        <p class="span-2 muted small not-periodical" style="align-self:end">Chaque exemplaire reçoit un numéro (1, 2, 3…) à écrire sur le livre.</p>
        <p class="span-all muted small periodical-only">Après l'enregistrement, ajoutez les numéros du magazine depuis sa fiche (« ➕ Ajouter un numéro »).</p>`}
        <input type="hidden" name="source" value="${esc(d.source ?? '')}">
        <input type="hidden" name="source_url" value="${esc(d.source_url ?? '')}">
      </div>
      <div class="actions">
        ${doc ? '' : '<label class="check" style="margin-right:auto"><input type="checkbox" id="again" checked> Enchaîner avec un autre document</label>'}
        <button class="btn btn-primary btn-lg">💾 Enregistrer</button></div>
    </form>`;

  const form = $('#doc-form');
  // Auteurs, éditeurs et collections déjà saisis : proposés pendant la frappe.
  attachSuggest(form.authors, 'authors', { multi: true });
  attachSuggest(form.publisher, 'publisher');
  attachSuggest(form.series, 'series');
  for (const n of ['authors', 'keywords', 'subjects']) autoSeparator(form[n]);
  $('#cancel-form').onclick = () => leaveTo(doc ? `#/document/${doc.id}` : '#/catalogue');
  // Périodique : périodicité et abonnement ; les numéros s'ajoutent ensuite depuis sa fiche.
  const syncType = () => {
    const per = form.doc_type.value === 'periodique';
    for (const el of $$('.periodical-only', form)) el.style.display = per ? '' : 'none';
    for (const el of $$('.not-periodical', form)) el.style.display = per ? 'none' : '';
  };
  form.doc_type.addEventListener('change', syncType);
  syncType();

  // Couverture choisie dans le formulaire : envoyée juste après l'enregistrement du livre.
  let pendingCover = null;
  const showCover = (url) => { $('#cover-preview').innerHTML = cover({ title: form.title.value || '?', cover_url: url }, 'cover-md'); };
  const setPending = async (file) => {
    try {
      pendingCover = await resizeImage(file);
      showCover(URL.createObjectURL(pendingCover));
    } catch (e) { toast(e.message, 'error'); }
  };
  $('#pick-cover').onclick = async () => { const f = await pickImage(); if (f) setPending(f); };
  $('#clear-cover').onclick = () => { pendingCover = null; form.cover_url.value = ''; showCover(null); };
  form.cover_url.addEventListener('change', () => { pendingCover = null; showCover(form.cover_url.value); });
  form.addEventListener('paste', (e) => {
    const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
    if (file) { e.preventDefault(); setPending(file); }
  });
  let coteTouched = Boolean(doc?.cote);
  const recompute = async (force) => {
    if (coteTouched && !force) return;
    try {
      const { cote } = await api.post('/cote', formData(form));
      form.cote.value = cote;
    } catch { /* ignore */ }
  };
  const auto = debounce(() => recompute(false), 300);
  for (const n of ['title', 'authors', 'doc_type', 'series', 'dewey', 'subjects']) form[n].addEventListener('input', auto);
  form.doc_type.addEventListener('change', auto);
  form.cote.addEventListener('input', () => { coteTouched = form.cote.value.trim() !== ''; });
  $('#calc-cote').onclick = () => { coteTouched = false; recompute(true); };

  const fill = (n) => {
    for (const [k, v] of Object.entries(n)) {
      if (form[k] && v !== null && v !== undefined && form[k].type !== 'checkbox') form[k].value = v;
    }
    if (!pendingCover) showCover(form.cover_url.value);
    coteTouched = false;
  };

  // Éditeur deviné d'après le début de l'ISBN (978-2-211 → L'École des loisirs), seulement si la case est vide.
  const guessTag = $('.guess-tag', form);
  const clearGuess = () => { form.publisher.classList.remove('guessed'); guessTag.hidden = true; };
  const maybeGuess = async (isbn) => {
    if (!isbn || form.publisher.value.trim()) return;
    try {
      const { guess } = await api.get('/documents/publisher-guess' + qs({ isbn }));
      if (!guess || form.publisher.value.trim()) return;
      form.publisher.value = guess.publisher;
      form.publisher.classList.add('guessed');
      guessTag.hidden = false;
    } catch { /* sans importance : on tape l'éditeur */ }
  };
  form.publisher.addEventListener('input', clearGuess);
  form.addEventListener('reset', clearGuess);
  form.isbn.addEventListener('change', () => maybeGuess(form.isbn.value));

  const isbnForm = $('#isbn-form');
  // ISBN tapé ou scanné mais introuvable : c'est celui du livre en main, il est gardé si l'on choisit une notice par titre.
  let scannedIsbn = null;

  /** Recherche par titre (et auteur) : liste des livres trouvés, on choisit le bon ; le formulaire est rempli. */
  function titleSearchDialog() {
    const dlg = modal('📖 Chercher un livre par son titre', `
      <form class="row" id="ts-form" style="align-items:flex-end">
        <label style="flex:2">Titre<input name="title" value="${esc(form.title.value)}" required></label>
        <label style="flex:1">Auteur <span class="muted small">(facultatif)</span><input name="author" value="${esc(form.authors.value.split(';')[0].split(',')[0].trim())}"></label>
        <button class="btn btn-primary">🔎 Chercher</button></form>
      <div id="ts-results"></div>`, { wide: true });
    const f = $('#ts-form', dlg);
    const out = $('#ts-results', dlg);
    f.title.focus();
    f.onsubmit = async (e) => {
      e.preventDefault();
      out.innerHTML = '<p class="muted">Recherche à la BnF et sur Open Library…</p>';
      let r;
      try { r = await api.get('/notices' + qs({ title: f.title.value.trim(), author: f.author.value.trim() })); }
      catch (err) { out.innerHTML = `<p class="badge badge-late">${esc(err.message)}</p>`; return; }
      if (!r.items.length) {
        out.innerHTML = `<p>Aucun livre trouvé${r.errors.length ? ` (${esc(r.errors.join(' ; '))})` : ''}.
          Essayez avec moins de mots, sans l'auteur, ou saisissez la notice à la main.</p>`;
        return;
      }
      out.innerHTML = `<p class="muted small">${r.items.length} résultat${r.items.length > 1 ? 's' : ''} — choisissez l'édition qui correspond à votre livre (éditeur, année).</p>
        <div class="ts-list">${r.items.map((n, i) => `<div class="ts-item">
          <div class="ts-cover">${n.cover_url ? `<img src="${esc(n.cover_url)}" alt="" loading="lazy" onerror="this.remove()">` : ''}<span>📖</span></div>
          <div class="grow"><b>${esc(n.title)}</b>${n.subtitle ? ` <span class="muted">— ${esc(n.subtitle)}</span>` : ''}<br>
            ${esc(n.authors || 'Auteur inconnu')}<br>
            <span class="muted small">${esc([n.publisher, n.pub_year, n.pages ? `${n.pages} p.` : ''].filter(Boolean).join(' · '))}
              · ${n.isbn ? `ISBN ${esc(hyphenateIsbn(n.isbn) ?? n.isbn)}` : 'sans ISBN'} · ${n.source === 'bnf' ? 'BnF' : 'Open Library'}</span>
            ${n.local ? `<br><span class="badge badge-late">Déjà au catalogue : <a href="#/document/${n.local.id}">${esc(n.local.title)}</a></span>` : ''}</div>
          <button type="button" class="btn btn-primary btn-sm" data-i="${i}">Choisir</button></div>`).join('')}</div>`;
      for (const b of $$('[data-i]', out)) {
        b.onclick = () => {
          const n = { ...r.items[Number(b.dataset.i)] };
          delete n.local;
          form.reset();
          fill(n);
          if (scannedIsbn) form.isbn.value = scannedIsbn; // le livre en main, même si la notice vient d'une autre édition
          maybeGuess(form.isbn.value);
          dlg.close();
          $('#isbn-result').innerHTML = `<p class="notice-source">✅ Notice choisie (${n.source === 'bnf' ? 'BnF' : 'Open Library'}).
            Vérifiez le type de document et la cote, puis enregistrez.</p>`;
          form.title.focus();
        };
      }
    };
    if (f.title.value.trim().length >= 2) f.requestSubmit();
  }
  if ($('#title-search')) $('#title-search').onclick = () => titleSearchDialog();

  if (isbnForm) {
    isbnForm.onsubmit = async (e) => {
      e.preventDefault();
      scannedIsbn = null;
      const isbn = normalizeScanned(isbnForm.isbn.value);
      if (!isbn) return;
      const box = $('#isbn-result');
      box.innerHTML = '<p class="muted">Recherche de la notice (BnF, Open Library, Google Books)…</p>';
      try {
        const r = await api.get(`/isbn/${encodeURIComponent(isbn)}`);
        if (r.error) { box.innerHTML = `<p class="badge badge-late">${esc(r.error)}</p>`; return; }
        if (r.periodical) { showPeriodical(r, box); return; }
        let html = '';
        if (r.local) {
          html += `<div class="card" style="background:var(--warn-soft)">⚠️ Ce document est déjà au catalogue :
            <a href="#/document/${r.local.id}">${esc(r.local.title)}</a> <span class="cote">${esc(r.local.cote ?? '')}</span>
            <button class="btn btn-sm" id="add-copy-existing" style="margin-left:.5rem">➕ Ajouter un exemplaire</button></div>`;
        }
        if (r.found) {
          form.reset();
          fill(r.notice);
          maybeGuess(form.isbn.value || r.isbn);
          html += `<p class="notice-source">✅ Notice trouvée (${esc({ bnf: 'BnF', openlibrary: 'Open Library', google: 'Google Books' }[r.notice.source] ?? r.notice.source)}).
            Vérifiez le type de document et la cote, puis enregistrez.</p>`;
        } else {
          form.reset();
          form.isbn.value = r.isbn;
          scannedIsbn = r.isbn;
          maybeGuess(r.isbn);
          html += `<p class="notice-source">Aucune notice trouvée pour ${esc(r.isbn)}${r.errors?.length ? ` (${esc(r.errors.join(' ; '))})` : ''}.
            <button type="button" class="btn btn-sm btn-primary" id="title-search-2">📖 Chercher par le titre</button>
            ou saisissez-la à la main.</p>`;
        }
        box.innerHTML = html;
        if ($('#title-search-2')) $('#title-search-2').onclick = () => titleSearchDialog();
        const addBtn = $('#add-copy-existing');
        if (addBtn) addBtn.onclick = async () => {
          const res = await api.post(`/documents/${r.local.id}/copies`, { count: 1 });
          toast(`Exemplaire ${res.barcodes[0]} ajouté`);
          isbnForm.reset(); box.innerHTML = ''; isbnForm.isbn.focus();
        };
        if (r.found && !r.local) form.title.focus();
      } catch (err) { box.innerHTML = `<p class="badge badge-late">${esc(err.message)}</p>`; }
    };
  }

  /**
   * Code-barres d'un magazine (977…) : ce code désigne le titre, pas un numéro. Déjà au catalogue : on ajoute le nouveau
   * numéro ; sinon la fiche du magazine est préparée (notice de la BnF par son ISSN quand elle existe).
   */
  function showPeriodical(r, box) {
    const hint = r.addon ? ` Le petit code à droite du code-barres indique peut-être le numéro : <b>${esc(String(Number(r.addon)))}</b>.` : '';
    if (r.local) {
      box.innerHTML = `<div class="card" style="background:var(--primary-soft)">📰 <b>Magazine déjà au catalogue :</b>
        <a href="#/document/${r.local.id}">${esc(r.local.title)}</a> <span class="cote">${esc(r.local.cote ?? '')}</span>
        <span class="muted small">(ISSN ${esc(r.issn)})</span>
        <p style="margin:.5rem 0 0">Ce code-barres est celui du titre : ajoutez le numéro que vous avez en main.${hint}</p>
        <div class="row" style="margin-top:.5rem"><button class="btn btn-primary" id="add-issue-existing">➕ Ajouter un numéro</button>
          <a class="btn" href="#/document/${r.local.id}">Voir la fiche du magazine</a></div></div>`;
      $('#add-issue-existing').onclick = async () => {
        const full = await api.get(`/documents/${r.local.id}`);
        addIssue(full, { label: r.addon ? `n° ${Number(r.addon)}` : null, then: `#/document/${r.local.id}` });
      };
      return;
    }
    form.reset();
    if (r.found) fill(r.notice);
    form.doc_type.value = 'periodique';
    form.isbn.value = r.isbn;
    form.doc_type.dispatchEvent(new Event('change'));
    box.innerHTML = `<p class="notice-source">📰 <b>Magazine</b> (ISSN ${esc(r.issn)}) ${r.found
      ? `: notice trouvée à la BnF. Vérifiez le titre, la périodicité et l'abonnement, puis enregistrez.`
      : `: notice introuvable${r.errors?.length ? ` (${esc(r.errors.join(' ; '))})` : ''}. Tapez son titre, puis enregistrez.`}
      Les numéros s'ajoutent ensuite depuis la fiche du magazine (bouton « Ajouter un numéro »).${hint}</p>`;
    form.title.focus();
  }

  if (isbnForm) {
    // Douchette : le code-barres du livre, lu n'importe où sur la page, lance la recherche de la notice.
    onScan((code) => {
      isbnForm.isbn.value = code;
      isbnForm.requestSubmit();
    });
    if (presetIsbn) {
      isbnForm.isbn.value = presetIsbn;
      isbnForm.requestSubmit();
    }
  }

  form.onsubmit = async (e) => {
    e.preventDefault();
    const data = formData(form);
    data.theme_ids = $$('.theme-cb', form).filter((cb) => cb.checked).map((cb) => Number(cb.value));
    const again = $('#again')?.checked;
    if (data.copies !== undefined) data.copies = data.doc_type === 'periodique' ? 0 : Number(data.copies);
    try {
      if (doc) {
        await api.put(`/documents/${doc.id}`, data);
        if (pendingCover) await uploadCover(doc.id, pendingCover);
        toast('Notice enregistrée');
        leaveTo(`#/document/${doc.id}`);
      } else {
        const r = await api.post('/documents', data);
        if (pendingCover) await uploadCover(r.id, pendingCover).catch((e) => toast(e.message, 'error'));
        const next = again ? '#/document/nouveau' : `#/document/${r.id}`;
        if (!r.barcodes.length) {
          toast(`Ajouté — cote ${r.cote}`);
          return again ? navigate(next) : leaveTo(next);
        }
        // Le numéro à écrire sur le livre, bien visible.
        const dlg = modal('Livre enregistré ✅', `<div class="number-box">
            <p>Écrivez ${r.barcodes.length > 1 ? 'ces numéros sur les exemplaires' : 'ce numéro sur le livre'} :</p>
            <div class="big-numbers">${r.barcodes.map((b) => `<span>n° ${esc(b)}</span>`).join('')}</div>
            <p class="muted">Cote à coller sur le dos : <span class="cote">${esc(r.cote)}</span></p></div>
          <div class="actions"><button class="btn btn-primary btn-lg" data-close autofocus>${again ? '➕ Livre suivant' : 'OK'}</button></div>`);
        const here = location.hash;
        // Seulement si l'on est resté sur cette page (fermeture différée par le navigateur).
        dlg.addEventListener('close', () => { if (location.hash === here) (again ? navigate(next) : leaveTo(next)); });
      }
    } catch (err) { toast(err.message, 'error'); }
  };
}

/* ---------- Périodiques ---------- */

function monthLabel(ym) {
  const [y, m] = String(ym).split('-').map(Number);
  if (!y || !m) return ym;
  return new Date(y, m - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
}

function addIssue(d, { label = null, then = null } = {}) {
  const now = new Date();
  const last = d.copies.find((c) => c.issue_label);
  // Mois proposé : celui qui suit le dernier numéro reçu (sinon le mois en cours).
  const [ly, lm] = String(last?.issue_date ?? '').split('-').map(Number);
  const next = ly && lm ? new Date(ly, lm, 1) : now;
  const ym = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`;
  const guess = label ?? (last?.issue_label?.match(/(\d+)/) ? last.issue_label.replace(/(\d+)/, (n) => String(Number(n) + 1)) : '');
  const dlg = modal(`Nouveau numéro — ${d.title}`, `<form class="grid" id="f">
    <label>Numéro du magazine<input name="issue_label" value="${esc(guess)}" placeholder="n° 412" required autofocus></label>
    <label>Mois de parution<input name="issue_date" type="month" value="${ym}"></label>
    <label>Nombre d'exemplaires de ce numéro<input name="count" type="number" min="1" max="20" value="1"></label>
    <p class="muted small" style="margin:0">Chaque exemplaire reçoit un numéro BCD (1, 2, 3…) à écrire dessus, comme pour un livre.</p>
    <div class="actions"><button type="button" class="btn" data-close>Annuler</button><button class="btn btn-primary">Ajouter</button></div></form>`);
  $('#f', dlg).onsubmit = async (e) => {
    e.preventDefault();
    const f = formData(e.target);
    try {
      const r = await api.post(`/documents/${d.id}/copies`, { issue_label: f.issue_label, issue_date: f.issue_date, count: Number(f.count) });
      dlg.close();
      toast(`${f.issue_label} ajouté — n° BCD ${r.barcodes.join(', ')}`);
      navigate(then ?? location.hash);
    } catch (err) { toast(err.message, 'error'); }
  };
}

function purgeIssues(d) {
  const now = new Date();
  const lastYear = `${now.getFullYear() - 1}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const dlg = modal('Retirer les anciens numéros', `<form class="grid" id="f">
    <label>Retirer les numéros parus avant<input name="before" type="month" value="${lastYear}" required></label>
    <p class="muted small" style="margin:0">Les numéros encore en prêt sont gardés.</p>
    <div class="actions"><button type="button" class="btn" data-close>Annuler</button><button class="btn btn-danger">🧹 Retirer</button></div></form>`);
  $('#f', dlg).onsubmit = async (e) => {
    e.preventDefault();
    try {
      const r = await api.post(`/documents/${d.id}/issues/purge`, { before: e.target.before.value });
      dlg.close();
      toast(`${plural(r.deleted, 'numéro retiré', 'numéros retirés')}`);
      navigate(location.hash);
    } catch (err) { toast(err.message, 'error'); }
  };
}
