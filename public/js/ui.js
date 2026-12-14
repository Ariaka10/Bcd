/** Petits utilitaires d'interface. */
import { speakIfAuto } from './speech.js';

export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function on(root, event, selector, fn) {
  root.addEventListener(event, (e) => {
    const el = e.target.closest(selector);
    if (el && root.contains(el)) fn(e, el);
  });
}

export function toast(msg, type = 'ok') {
  const box = $('#toasts');
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = msg;
  box.append(el);
  speakIfAuto(msg);
  setTimeout(() => el.classList.add('hide'), type === 'error' ? 5000 : 2800);
  setTimeout(() => el.remove(), type === 'error' ? 5600 : 3400);
}

/** Ouvre une fenêtre modale ; renvoie l'élément <dialog>. */
export function modal(title, bodyHtml, { wide } = {}) {
  const dlg = document.createElement('dialog');
  dlg.className = 'modal' + (wide ? ' modal-wide' : '');
  dlg.innerHTML = `<div class="modal-head"><h2>${esc(title)}</h2>
    <button type="button" class="icon-btn" data-close aria-label="Fermer">✕</button></div>
    <div class="modal-body">${bodyHtml}</div>`;
  document.body.append(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg || e.target.closest('[data-close]')) dlg.close();
  });
  dlg.showModal();
  return dlg;
}

export function confirmBox(message, { ok = 'Confirmer', danger = false } = {}) {
  return new Promise((resolve) => {
    const dlg = modal('Confirmation', `<p>${esc(message)}</p>
      <div class="actions"><button class="btn" data-close>Annuler</button>
      <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${esc(ok)}</button></div>`);
    let result = false;
    dlg.querySelector('[data-ok]').onclick = () => { result = true; dlg.close(); };
    dlg.addEventListener('close', () => resolve(result));
  });
}

export function formData(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name || el.disabled) continue;
    if (el.type === 'checkbox') out[el.name] = el.checked;
    else if (el.type === 'radio') { if (el.checked) out[el.name] = el.value; }
    else out[el.name] = el.value;
  }
  return out;
}

export function fmtDate(s) {
  if (!s) return '';
  const d = new Date(s.length === 10 ? s + 'T00:00:00' : s);
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** Taille lisible : « 85 Ko » sous 1 Mo (jamais « 0,0 Mo »), sinon « 4,2 Mo » ou « 59 Mo ». */
export function fmtSize(n) {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} Ko`;
  const m = n / 1024 / 1024;
  return `${m.toFixed(m < 10 ? 1 : 0).replace('.', ',')} Mo`;
}

/**
 * Choix d'un avatar, rangé par familles. `taken` : avatars déjà pris dans la classe ({ avatar, name? }), grisés ;
 * `lockTaken` : impossible de les choisir (élève), sinon simple avertissement au survol (adulte).
 */
export function avatarPickerHtml({ groups, avatars }, selected, { taken = [], lockTaken = false } = {}) {
  const byAvatar = new Map(taken.map((t) => [t.avatar, t.name]));
  const list = groups?.length ? groups : [{ name: '', list: avatars }];
  return list.map((g) => `${g.name ? `<p class="avatar-group">${esc(g.name)}</p>` : ''}<div class="avatar-grid">${g.list.map((a) => {
    const isTaken = byAvatar.has(a) && a !== selected;
    const title = isTaken ? (byAvatar.get(a) ? `Déjà pris par ${byAvatar.get(a)}` : 'Déjà pris par un camarade') : '';
    return `<button type="button" data-a="${esc(a)}" class="${a === selected ? 'selected' : ''}${isTaken ? ' taken' : ''}"
      ${title ? `title="${esc(title)}"` : ''}${isTaken && lockTaken ? ' disabled' : ''}>${a}</button>`;
  }).join('')}</div>`).join('');
}

export function plural(n, one, many = one + 's') {
  return `${n} ${n > 1 ? many : one}`;
}

const TITLE_ARTICLES = new Set(['le', 'la', 'les', 'l', 'un', 'une', 'des', 'du', 'de', 'd']);

/** Lettre affichée sur la vignette : celle du premier mot significatif (« Le loup… » → « L » de loup). */
function coverLetter(title) {
  const words = String(title ?? '').trim().split(/[\s'’]+/).filter(Boolean);
  const word = words.find((w) => !TITLE_ARTICLES.has(w.toLowerCase())) ?? words[0] ?? '?';
  return (word.match(/[\p{L}\p{N}]/u)?.[0] ?? '?').toUpperCase();
}

/* ---------- Couverture de remplacement (livre sans image) ---------- */

let coverThemes = [];
/** Thèmes connus (dans l'ordre choisi par l'école) : le premier thème du livre donne la couleur et l'emoji. */
export function setCoverThemes(list) { coverThemes = Array.isArray(list) ? list : []; }

// Sans thème : une couleur sobre, toujours la même pour un titre donné.
const COVER_PALETTE = ['#2f6f5e', '#3c5a99', '#8a4f7d', '#b5552e', '#4f7a2a', '#6b5b95', '#2b7a8c', '#9a6b1f'];

function coverTheme(doc) {
  const ids = Array.isArray(doc.themes) ? doc.themes.map((t) => String(t.id ?? t))
    : String(doc.theme_ids ?? '').split(',').filter(Boolean);
  return ids.length ? coverThemes.find((t) => ids.includes(String(t.id))) ?? null : null;
}

function hashOf(text) {
  let h = 0;
  for (const c of String(text ?? '')) h = (h * 31 + c.codePointAt(0)) >>> 0;
  return h;
}

/** Texte foncé sur une couleur claire (jaune…), blanc sur une couleur foncée. */
function inkFor(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex ?? '').trim());
  if (!m) return '#fff';
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? '#1f2a27' : '#fff';
}

/** « Donaldson, Julia ; Scheffler, Axel » → « Julia Donaldson » (premier auteur, prénom d'abord). */
export function firstAuthor(authors) {
  const first = String(authors ?? '').split(/\s*;\s*/)[0].trim();
  const [last, given] = first.split(/\s*,\s*/);
  return (given ? `${given} ${last}` : first).replace(/\s*\(.*?\)\s*/g, ' ').trim();
}

/** Coupe le titre en lignes d'au plus `width` caractères ; « … » si tout ne tient pas. */
function wrapLines(text, width, max) {
  const lines = [];
  let line = '';
  for (let word of String(text ?? '').trim().split(/\s+/).filter(Boolean)) {
    // Mot trop long (« Anticonstitutionnellement ») : coupé avec un tiret, la suite passe à la ligne.
    while (word.length > width) {
      if (line) { lines.push(line); line = ''; }
      lines.push(word.slice(0, width - 1) + '-');
      word = word.slice(width - 1);
    }
    if (!line) line = word;
    else if (line.length + 1 + word.length <= width) line += ' ' + word;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  if (lines.length > max) {
    lines.length = max;
    const last = lines[max - 1];
    // On retire le dernier mot pour placer « … », sauf s'il est seul sur la ligne.
    const cut = last.includes(' ') ? last.replace(/\s*\S*$/, '') : last.replace(/-$/, '').slice(0, width - 2);
    lines[max - 1] = cut.trimEnd() + ' …';
  }
  return lines;
}

/**
 * Vignette sans image : couleur et emoji du thème, titre en entier et premier auteur.
 * En petit (listes, comptoir), seuls la couleur, l'emoji et l'initiale restent : le texte serait illisible.
 */
function coverFallback(doc) {
  const theme = coverTheme(doc);
  const bg = /^#[0-9a-f]{6}$/i.test(theme?.color ?? '') ? theme.color : COVER_PALETTE[hashOf(doc.title) % COVER_PALETTE.length];
  const ink = inkFor(bg);
  const emoji = theme?.emoji || '📖';
  const title = String(doc.title ?? '').trim() || '?';
  const long = title.length > 26;
  const size = long ? 20 : 25;
  const lines = wrapLines(title, long ? 15 : 12, long ? 6 : 5);
  const lineH = size * 1.18;
  const top = 128 + Math.max(0, (5 - lines.length) * lineH) / 3;
  const author = firstAuthor(doc.authors);
  const font = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
  return `<div class="cover-fallback" style="background:${bg}"><svg viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <rect width="200" height="300" fill="${bg}"/>
    <rect x="0" y="0" width="10" height="300" fill="#000" opacity=".14"/>
    <circle cx="100" cy="68" r="40" fill="#fff" opacity=".22"/>
    <text x="100" y="84" text-anchor="middle" font-size="44">${esc(emoji)}</text>
    <g class="cf-text" fill="${ink}" font-family="${font}">
      <text text-anchor="middle" font-size="${size}" font-weight="800">${lines.map((l, i) =>
        `<tspan x="105" y="${(top + i * lineH).toFixed(1)}">${esc(l)}</tspan>`).join('')}</text>
      ${author ? `<text x="105" y="282" text-anchor="middle" font-size="15" opacity=".88">${esc(wrapLines(author, 22, 1)[0])}</text>` : ''}
    </g>
    <text class="cf-letter" x="105" y="250" text-anchor="middle" font-size="120" font-weight="800" fill="${ink}"
      font-family="${font}">${esc(coverLetter(title))}</text></svg></div>`;
}

export function cover(doc, cls = '') {
  const fallback = coverFallback(doc);
  if (!doc.cover_url) return `<div class="cover ${cls}">${fallback}</div>`;
  return `<div class="cover ${cls}">${fallback}<img src="${esc(doc.cover_url)}" alt="" loading="lazy" data-cover></div>`;
}

/** Lit un fichier texte en devinant l'encodage (ONDE exporte souvent en Windows-1252). */
export async function readTextFile(file) {
  const buf = await file.arrayBuffer();
  const utf8 = new TextDecoder('utf-8').decode(buf);
  if (!utf8.includes('�')) return utf8;
  return new TextDecoder('windows-1252').decode(buf);
}

export function download(url) {
  const a = document.createElement('a');
  a.href = url;
  a.download = '';
  document.body.append(a);
  a.click();
  a.remove();
}

export function debounce(fn, ms = 250) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

/** Réduit une image (photo de téléphone…) à `max` pixels de côté, en JPEG : quelques dizaines de Ko. */
export async function resizeImage(file, max = 800) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Image illisible'));
      i.src = url;
    });
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Ouvre le sélecteur de fichier (ou l'appareil photo sur tablette / téléphone) pour une image. */
export function pickImage() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = () => resolve(input.files[0] ?? null);
    input.click();
  });
}

/** Envoie une couverture pour un document. */
export async function uploadCover(docId, blob) {
  const res = await fetch(`/api/documents/${docId}/cover`, {
    method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: blob,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? 'Envoi impossible');
  return data;
}

/** Dans un cadre d'impression : retire les couvertures absentes (la CSP interdit onerror=… dans le HTML). */
function dropBrokenCovers(doc) {
  for (const img of doc?.querySelectorAll('img[data-cover]') ?? []) if (img.complete && img.naturalWidth < 2) img.remove();
}

/**
 * Aperçu avant impression : la page telle qu'elle sortira sur papier (format A4), avec le choix
 * portrait / paysage, puis « Imprimer » ouvre la fenêtre d'impression de Windows.
 */
let printCss = null;

/**
 * Impression au millimètre (étiquettes, diplômes) : feuilles A4 déjà mises en page, sans marge ajoutée.
 * La fenêtre d'impression de Windows s'ouvre directement ; choisir « Marges : aucune » et « Échelle : 100 % » si elle le demande.
 */
export async function printSheets(html, { orient = 'portrait', title = document.title } = {}) {
  printCss ??= (await (await fetch('/style.css')).text()).replace(/@media print/g, '@media all');
  await new Promise((resolve) => {
    const frame = document.createElement('iframe');
    frame.title = title;
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    frame.srcdoc = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${esc(title)}</title>
      <style>${printCss}</style>
      <style>@page { size: A4 ${orient}; margin: 0; } html, body { margin: 0; padding: 0; background: #fff; }</style></head>
      <body>${html}</body></html>`;
    frame.onload = () => setTimeout(() => {
      dropBrokenCovers(frame.contentDocument);
      frame.contentWindow.focus();
      frame.contentWindow.print();
      setTimeout(() => { frame.remove(); resolve(); }, 500);
    }, 200);
    document.body.append(frame);
  });
}

export async function printPreview() {
  const view = document.querySelector('#app > div') ?? document.querySelector('#app');
  // Les styles « impression » sont appliqués à l'aperçu (@media print → toujours).
  printCss ??= (await (await fetch('/style.css')).text()).replace(/@media print/g, '@media all');
  const title = document.querySelector('#app h1')?.textContent?.trim() || document.title;
  const dlg = modal(`Aperçu avant impression — ${title}`, `
    <div class="print-toolbar">
      <label class="check"><input type="radio" name="orient" value="portrait" checked> Portrait</label>
      <label class="check"><input type="radio" name="orient" value="landscape"> Paysage</label>
      <span class="grow"></span>
      <button type="button" class="btn" data-close>Annuler</button>
      <button type="button" class="btn btn-primary" id="do-print">🖨️ Imprimer</button></div>
    <div class="print-stage"><iframe class="print-sheet" title="Aperçu"></iframe></div>
    <div class="actions"><button type="button" class="btn" data-close>Annuler</button>
      <button type="button" class="btn btn-primary btn-lg" id="do-print-2">🖨️ Imprimer</button></div>`, { wide: true });
  dlg.classList.add('modal-print');
  const frame = dlg.querySelector('iframe');
  const write = (orient) => {
    const landscape = orient === 'landscape';
    frame.style.width = landscape ? '297mm' : '210mm';
    frame.style.minHeight = landscape ? '210mm' : '297mm';
    frame.srcdoc = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${esc(title)}</title>
      <style>${printCss}</style>
      <style>@page { size: A4 ${orient}; margin: 12mm; }
        html, body { background: #fff; } body { margin: 0; padding: 12mm; font-size: 12px; }
        @media print { body { padding: 0; } }</style></head>
      <body data-role="${esc(document.body.dataset.role ?? '')}"><main class="app">${view.innerHTML}</main></body></html>`;
  };
  write('portrait');
  // Ajuste la hauteur de la feuille au contenu (plusieurs pages à la suite).
  frame.onload = () => {
    const doc = frame.contentDocument;
    dropBrokenCovers(doc);
    if (doc?.body) frame.style.height = `${Math.max(doc.documentElement.scrollHeight, frame.offsetWidth * 1.41)}px`;
  };
  for (const r of dlg.querySelectorAll('input[name=orient]')) r.onchange = () => write(r.value);
  const go = () => frame.contentWindow.print();
  dlg.querySelector('#do-print').onclick = go;
  dlg.querySelector('#do-print-2').onclick = go;
  return dlg;
}

/**
 * Couvertures après une restauration (sauvegarde 1.10, images rangées à part) : phrase à ajouter au message, ou ''.
 * c = { light, restored, refetch, lost }
 */
export function restoredCoversText(c) {
  if (!c?.light) return '';
  let s = `\nCouvertures : ${plural(c.restored, 'image reprise', 'images reprises')} dans la réserve « Couvertures ».`;
  if (c.refetch) s += `\n${plural(c.refetch, 'couverture introuvable', 'couvertures introuvables')} : BCD les retéléchargera depuis Internet.`;
  if (c.lost) s += `\n${plural(c.lost, 'photo de couverture perdue', 'photos de couverture perdues')} (réserve indisponible : branchez la clé USB de sauvegarde avant de restaurer).`;
  return s;
}

/** Couvertures d'une sauvegarde vérifiée (c = { total, light, missing }) : paragraphe HTML, ou ''. */
export function checkedCoversHtml(c) {
  if (!c?.light) return '';
  if (!c.missing) return `<p class="small">🖼️ Les images des couvertures sont bien dans la réserve « Couvertures ».</p>`;
  return `<p class="small">⚠️ ${plural(c.missing, 'image', 'images')} de couverture sur ${c.light} ne ${c.missing > 1 ? 'sont' : 'est'} pas dans les réserves
    disponibles (dossier des sauvegardes, clé USB). À la restauration, BCD les cherchera dans le Nuage s'il est configuré,
    sinon les retéléchargera depuis Internet ; les photos faites à la main seraient perdues.</p>`;
}
