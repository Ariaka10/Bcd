/**
 * Étiquettes des livres : numéros d'exemplaire sur planche A4 (3 × 8, 3 × 7, 2 × 7, 4 × 10, 5 × 13 ou format libre),
 * avec ou sans marge, en commençant où l'on veut sur une planche entamée. Aperçu en direct, impression au millimètre.
 */
import { api, qs } from '../api.js';
import { esc, toast, plural, printSheets, $, $$ } from '../ui.js';
import { state } from '../state.js';
import { code128Svg } from '../barcode.js';
import { PAGE_W, PAGE_H, PRESETS, geometry, overflow, mm } from '../label-sheet.js';

const SHOW = [['num', '<b>Numéro du livre</b> (en grand)'], ['cote', 'Cote'], ['barcode', 'Code-barres <span class="muted small">(pour la douchette)</span>'],
  ['title', 'Titre'], ['school', 'Nom de l\'école']];
const STORE = 'bcd-etiquettes-format';
const DEFAULTS = { preset: '3x8', ...PRESETS['3x8'], bleed: false, show: { num: true, cote: true, barcode: true, title: true, school: true } };

function loadFormat() {
  try {
    const f = JSON.parse(localStorage.getItem(STORE) ?? 'null');
    if (f && f.cols && f.rows) return { ...DEFAULTS, ...f, show: { ...DEFAULTS.show, ...f.show } };
  } catch { /* stockage indisponible */ }
  return structuredClone(DEFAULTS);
}
function saveFormat(f) {
  try { localStorage.setItem(STORE, JSON.stringify(f)); } catch { /* stockage indisponible */ }
}

/** Contenu d'une étiquette (tailles proportionnelles à sa hauteur). */
function labelHtml(c, f, g, school) {
  const inner = g.h - 2 * g.pad;
  const big = Math.min(inner * 0.34, 10);
  const small = Math.max(Math.min(inner * 0.1, 2.6), 1.6);
  const bar = Math.min(inner * 0.3, 9);
  const s = f.show;
  return `<div class="lab-in" style="padding:${g.pad}mm ${g.pad + 0.5}mm">
    ${s.school ? `<div class="lab-school" style="font-size:${small}mm">${esc(school)}</div>` : ''}
    ${s.num || s.cote ? `<div class="lab-row">${s.num ? `<span class="lab-num" style="font-size:${big}mm">${esc(c.barcode)}</span>` : '<span></span>'}
      ${s.cote && c.cote ? `<span class="lab-cote" style="font-size:${Math.min(big * 0.55, 5)}mm">${esc(c.cote)}</span>` : ''}</div>` : ''}
    ${s.barcode ? `<div class="lab-bar" style="height:${bar}mm">${code128Svg(c.barcode, { height: bar, module: 0.3 })}</div>` : ''}
    ${s.title ? `<div class="lab-title" style="font-size:${small}mm">${esc(c.title)}</div>` : ''}</div>`;
}

/** Planches A4 : la première commence à la case `start` (planche entamée). */
export function sheetsHtml(items, f, start = 1) {
  const g = geometry(f);
  const perSheet = g.cols * g.rows;
  const skip = Math.min(Math.max(1, start), perSheet) - 1;
  const cells = [...Array(skip).fill(null), ...items];
  const school = state.info?.school_name ?? '';
  const sheets = [];
  for (let i = 0; i < cells.length; i += perSheet) sheets.push(cells.slice(i, i + perSheet));
  if (!sheets.length) sheets.push(Array(skip).fill(null));
  return sheets.map((cellsOfSheet) => `<div class="lab-sheet">${Array.from({ length: perSheet }, (_, i) => {
    const c = cellsOfSheet[i];
    const col = i % g.cols;
    const row = Math.floor(i / g.cols);
    const pos = `left:${g.left + col * (g.w + g.gapX)}mm;top:${g.top + row * (g.h + g.gapY)}mm;width:${g.w}mm;height:${g.h}mm`;
    if (c === undefined) return `<div class="lab-cell lab-empty" style="${pos}"></div>`;
    if (c === null) return `<div class="lab-cell lab-used" style="${pos}"><span>déjà utilisée</span></div>`;
    return `<div class="lab-cell" style="${pos}">${labelHtml(c, f, g, school)}</div>`;
  }).join('')}</div>`).join('');
}

const presetBox = (key, p) => `<button type="button" class="fmt" data-preset="${key}">
  <span class="mini" style="grid-template-columns:repeat(${p.cols},1fr);grid-template-rows:repeat(${p.rows},1fr)">${'<i></i>'.repeat(p.cols * p.rows)}</span>
  <span><b>${p.cols} × ${p.rows} = ${p.cols * p.rows}</b><span class="muted small">${mm(p.w)} × ${mm(p.h)} mm</span></span></button>`;

export async function render(app) {
  const f = loadFormat();
  const selection = state.labelIds?.length ? state.labelIds : null;
  state.labelIds = null; // la sélection ne sert qu'une fois
  let mode = selection ? 'selection' : 'today';
  let start = 1;
  let items = [];
  const todayIso = new Date().toLocaleDateString('sv-SE');

  app.innerHTML = `<div class="page-head no-print"><div><h1>🏷️ Étiquettes des livres</h1>
      <p class="muted" style="margin:0">Numéros d'exemplaire à coller sur les livres, sur planche d'étiquettes A4.</p></div>
      <div class="row"><a href="javascript:history.back()" class="btn btn-back"><span class="arrow">⬅</span> Retour</a>
        <button class="btn btn-primary" id="print">🖨️ Imprimer</button></div></div>
    <div class="labels-page">
      <div>
        <div class="card"><h2 class="lab-h">1. Quels livres ?</h2>
          <label class="check"><input type="radio" name="mode" value="today"> <span>Ajoutés aujourd'hui <span class="muted small" id="today-info"></span></span></label>
          <label class="check"><input type="radio" name="mode" value="since"> <span>Ajoutés depuis le</span>
            <input type="date" id="since" value="${todayIso}" class="inline-input" style="width:auto"></label>
          <label class="check"><input type="radio" name="mode" value="range"> <span>Du n°</span>
            <input type="number" id="from" min="0" class="inline-input" style="width:6rem"> <span>au n°</span>
            <input type="number" id="to" min="0" class="inline-input" style="width:6rem"></label>
          <label class="check"><input type="radio" name="mode" value="selection" ${selection ? '' : 'disabled'}>
            <span>Sélection du catalogue <span class="muted small">— ${selection ? plural(selection.length, 'livre') : 'aucune'}</span></span></label>
          <label class="check" style="margin-top:.5rem"><input type="checkbox" id="unprinted"> <span>Seulement ceux dont l'étiquette n'a jamais été imprimée</span></label></div>
        <div class="card"><h2 class="lab-h">2. Format de la planche (A4)</h2>
          <div class="formats">${Object.entries(PRESETS).map(([k, p]) => presetBox(k, p)).join('')}
            <button type="button" class="fmt" data-preset="custom"><span style="font-size:1.5rem">✏️</span>
              <span><b>Autre format</b><span class="muted small">colonnes, lignes, marges</span></span></button></div>
          <div class="grid grid-4 lab-custom" id="custom" hidden>
            ${[['cols', 'Colonnes', 1], ['rows', 'Lignes', 1], ['w', 'Largeur (mm)', 0.1], ['h', 'Hauteur (mm)', 0.1],
              ['top', 'Marge haut (mm)', 0.05], ['left', 'Marge gauche (mm)', 0.05], ['gapX', 'Espace entre colonnes', 0.05], ['gapY', 'Espace entre lignes', 0.05]]
              .map(([k, l, step]) => `<label class="small">${l}<input type="number" data-k="${k}" min="0" step="${step}"></label>`).join('')}</div>
          <label class="check" style="margin-top:.7rem"><input type="checkbox" id="bleed">
            <span><b>Sans marge</b> : étiquettes jusqu'au bord de la feuille <span class="muted small" id="bleed-info"></span></span></label>
          <label class="check">Commencer à l'étiquette n° <input type="number" id="start" min="1" value="1" class="inline-input" style="width:5rem">
            <span class="muted small">(planche déjà entamée)</span></label>
          <p class="badge badge-late" id="overflow" hidden></p></div>
        <div class="card"><h2 class="lab-h">3. Sur l'étiquette</h2>
          ${SHOW.map(([k, l]) => `<label class="check"><input type="checkbox" data-show="${k}"> <span>${l}</span></label>`).join('')}</div>
      </div>
      <div class="lab-preview"><p id="lab-count" class="lab-count"></p><div id="sheets"></div></div>
    </div>`;

  const sheetsBox = $('#sheets');
  const draw = () => {
    const g = geometry(f);
    const err = overflow(g);
    $('#overflow').hidden = !err;
    $('#overflow').textContent = err ?? '';
    for (const b of $$('[data-preset]')) b.classList.toggle('sel', b.dataset.preset === f.preset);
    $('#custom').hidden = f.preset !== 'custom';
    for (const i of $$('#custom input')) if (document.activeElement !== i) i.value = f[i.dataset.k];
    $('#bleed').checked = f.bleed;
    $('#bleed-info').textContent = `(${mm(PAGE_W / f.cols)} × ${mm(PAGE_H / f.rows)} mm en ${f.cols} × ${f.rows})`;
    for (const c of $$('[data-show]')) c.checked = Boolean(f.show[c.dataset.show]);
    const perSheet = g.cols * g.rows;
    const sheets = Math.max(1, Math.ceil((Math.min(start, perSheet) - 1 + items.length) / perSheet));
    $('#lab-count').innerHTML = items.length
      ? `Aperçu : <b>${plural(items.length, 'étiquette')}</b> sur ${plural(sheets, 'planche')}${f.bleed ? ' · sans marge' : ''}${start > 1 ? ` · ${plural(start - 1, 'case laissée vide', 'cases laissées vides')} au début` : ''}`
      : 'Aucun livre à étiqueter avec ce choix.';
    $('#print').textContent = items.length ? `🖨️ Imprimer (${plural(sheets, 'planche')})` : '🖨️ Imprimer';
    $('#print').disabled = !items.length;
    sheetsBox.innerHTML = sheetsHtml(items, f, start);
  };

  const load = async () => {
    const q = { mode, unprinted: $('#unprinted').checked ? '1' : undefined };
    if (mode === 'since') q.since = $('#since').value;
    if (mode === 'range') { q.from = $('#from').value; q.to = $('#to').value; if (q.from === '' || q.to === '') { items = []; return draw(); } }
    if (mode === 'selection') q.ids = selection.join(',');
    try {
      const r = await api.get('/labels' + qs(q));
      items = r.items;
      $('#today-info').textContent = r.today.n
        ? `— ${plural(r.today.n, 'exemplaire')}${r.today.first !== null ? ` (n° ${r.today.first}${r.today.last !== r.today.first ? ` à ${r.today.last}` : ''})` : ''}`
        : '— aucun pour l\'instant';
      if (r.today.n && $('#from').value === '') { $('#from').value = r.today.first ?? ''; $('#to').value = r.today.last ?? ''; }
    } catch (err) { items = []; toast(err.message, 'error'); }
    draw();
  };

  for (const r of $$('input[name=mode]')) {
    r.checked = r.value === mode;
    r.onchange = () => { mode = r.value; load(); };
  }
  const pick = (m) => { mode = m; $(`input[name=mode][value=${m}]`).checked = true; load(); };
  $('#since').onchange = () => pick('since');
  $('#from').oninput = $('#to').oninput = () => pick('range');
  $('#unprinted').onchange = load;
  for (const b of $$('[data-preset]')) {
    b.onclick = () => {
      if (b.dataset.preset !== 'custom') Object.assign(f, PRESETS[b.dataset.preset]);
      f.preset = b.dataset.preset;
      saveFormat(f);
      draw();
    };
  }
  for (const i of $$('#custom input')) {
    i.oninput = () => {
      const v = Number(i.value);
      if (!Number.isFinite(v) || v < 0) return;
      f[i.dataset.k] = ['cols', 'rows'].includes(i.dataset.k) ? Math.max(1, Math.min(20, Math.round(v))) : v;
      saveFormat(f);
      draw();
    };
  }
  $('#bleed').onchange = (e) => { f.bleed = e.target.checked; saveFormat(f); draw(); };
  $('#start').oninput = (e) => { start = Math.max(1, Number(e.target.value) || 1); draw(); };
  for (const c of $$('[data-show]')) c.onchange = () => { f.show[c.dataset.show] = c.checked; saveFormat(f); draw(); };

  $('#print').onclick = async () => {
    if (!items.length) return;
    const err = overflow(geometry(f));
    if (err) return toast(err, 'error');
    await printSheets(sheetsHtml(items, f, start), { orient: 'portrait', title: 'Étiquettes des livres' });
    try { await api.post('/labels/printed', { copy_ids: items.map((c) => c.copy_id) }); } catch { /* sans importance */ }
  };
  await load();
}
