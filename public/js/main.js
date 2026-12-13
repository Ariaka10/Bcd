import { api } from './api.js';
import { $, esc, toast, printPreview, confirmBox } from './ui.js';
import { initTables } from './tables.js';
import { runUpdate } from './update.js';
import { watchUsb } from './usb.js';
import { setAutoSpeak } from './speech.js';
import { installScanner, setScanFallback, clearScanHandlers } from './scanner.js';

// Tous les boutons « Imprimer » (et Ctrl+P) ouvrent d'abord l'aperçu avant impression.
// Une page affichée par morceaux (« Tous les livres ») a son propre bouton, qui charge tout avant l'aperçu.
window.bcdPrint = () => { const own = document.querySelector('[data-print-all]'); return own ? own.click() : printPreview(); };
// Boutons « Imprimer » des pages (attribut data-print) : pas de onclick=… dans le HTML, que la politique de
// sécurité des pages (CSP) interdit.
document.addEventListener('click', (e) => {
  if (e.target.closest?.('[data-print]')) { e.preventDefault(); window.bcdPrint(); }
  // Boutons « Retour » (attribut data-back) : la CSP interdit aussi les liens javascript:…
  if (e.target.closest?.('[data-back]')) { e.preventDefault(); history.back(); }
});
// Couvertures (attribut data-cover) : retirées si l'image manque ou n'est qu'un pixel (Amazon, Open Library),
// pour laisser voir la couverture dessinée en dessous. Ces évènements ne remontent pas : écoute à la capture.
document.addEventListener('error', (e) => { if (e.target.matches?.('img[data-cover]')) e.target.remove(); }, true);
document.addEventListener('load', (e) => {
  if (e.target.matches?.('img[data-cover]') && e.target.naturalWidth < 2) e.target.remove();
}, true);
window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
    e.preventDefault();
    if (!document.querySelector('dialog.modal-print[open]')) window.bcdPrint();
  }
});
import { state, loadThemes } from './state.js';
import * as login from './pages/login.js';
import * as home from './pages/home.js';
import * as catalogue from './pages/catalogue.js';
import * as documentPage from './pages/document.js';
import * as circulation from './pages/circulation.js';
import * as users from './pages/users.js';
import * as lists from './pages/lists.js';
import * as weeding from './pages/weeding.js';
import * as settings from './pages/settings.js';
import * as rentree from './pages/rentree.js';
import * as eleve from './pages/eleve.js';
import * as libreService from './pages/libre-service.js';
import * as diplome from './pages/diplome.js';
import * as etiquettes from './pages/etiquettes.js';


const NAV = {
  admin: [
    ['#/', '🏠', 'Accueil'], ['#/catalogue', '🔎', 'Catalogue'], ['#/document/nouveau', '➕', 'Ajouter'],
    ['#/prets', '📚', 'Prêts'], ['#/usagers', '👧', 'Usagers'], ['#/listes', '📋', 'Listes'],
    ['#/parametres', '⚙️', 'Paramètres'],
  ],
  enseignant: [
    ['#/', '🏠', 'Accueil'], ['#/catalogue', '🔎', 'Catalogue'], ['#/document/nouveau', '➕', 'Ajouter'],
    ['#/prets', '📚', 'Prêts'], ['#/usagers', '👧', 'Ma classe'], ['#/listes', '📋', 'Listes'],
    ['#/parametres', '⚙️', 'Paramètres'],
  ],
  eleve: [['#/', '🔎', 'Chercher un livre'], ['#/mes-prets', '📚', 'Mes livres']],
  // Compte « Ajout de livres » (bénévole, service civique, stagiaire) : catalogue seulement
  catalogueur: [
    ['#/', '🏠', 'Accueil'], ['#/document/nouveau', '➕', 'Ajouter'], ['#/inventaire', '📚', 'Tous les livres'],
    ['#/catalogue', '🔎', 'Catalogue'], ['#/parametres', '⚙️', 'Paramètres'],
  ],
};

// [motif, module, rôles autorisés]
const ROUTES = [
  [/^\/connexion$/, login, null],
  [/^\/$/, null, ['admin', 'enseignant', 'eleve', 'catalogueur']],
  [/^\/catalogue$/, catalogue, ['admin', 'enseignant', 'catalogueur']],
  [/^\/inventaire$/, catalogue, ['admin', 'enseignant', 'catalogueur']],
  [/^\/themes$/, catalogue, ['admin', 'enseignant']],
  [/^\/import-livres$/, catalogue, ['admin']],
  [/^\/document\/nouveau$/, documentPage, ['admin', 'enseignant', 'catalogueur']],
  [/^\/libre-service$/, libreService, ['admin', 'enseignant']],
  [/^\/diplome$/, diplome, ['admin', 'enseignant']],
  [/^\/document\/(\d+)$/, documentPage, ['admin', 'enseignant', 'eleve', 'catalogueur']],
  [/^\/document\/(\d+)\/modifier$/, documentPage, ['admin', 'enseignant', 'catalogueur']],
  [/^\/prets$/, circulation, ['admin', 'enseignant']],
  [/^\/retards$/, circulation, ['admin', 'enseignant']],
  [/^\/usagers$/, users, ['admin', 'enseignant']],
  [/^\/usager\/(\d+)$/, users, ['admin', 'enseignant']],
  [/^\/import$/, users, ['admin']],
  [/^\/classes$/, users, ['admin']],
  [/^\/cartes$/, users, ['admin', 'enseignant']],
  [/^\/listes$/, lists, ['admin', 'enseignant']],
  [/^\/liste\/(\d+)$/, lists, ['admin', 'enseignant']],
  [/^\/etiquettes$/, etiquettes, ['admin', 'enseignant', 'catalogueur']],
  [/^\/desherbage$/, weeding, ['admin']],
  [/^\/parametres$/, settings, ['admin', 'enseignant', 'catalogueur']],
  [/^\/rentree$/, rentree, ['admin']],
  [/^\/classe\/(\d+)$/, users, ['admin', 'enseignant']],
  [/^\/mon-compte$/, settings, ['admin', 'enseignant', 'eleve', 'catalogueur']],
  [/^\/mes-prets$/, eleve, ['eleve']],
];

function renderNav() {
  const nav = $('#nav');
  const u = state.user;
  document.body.dataset.role = u?.role ?? 'anon';
  // Menu à gauche : choix de l'adulte (Paramètres → Mon compte → Personnalisation). Jamais pour les élèves.
  document.body.dataset.layout = u && u.role !== 'eleve' && u.layout === 'side' ? 'side' : 'top';
  $('#school-name').textContent = state.info?.school_name ?? 'BCD';
  $('#school-name').title = $('#school-name').textContent;
  if (!u) { nav.innerHTML = ''; $('#user-box').innerHTML = ''; return; }
  let current = '#' + (location.hash.slice(1).split('?')[0] || '/');
  if (['#/inventaire', '#/themes', '#/desherbage', '#/import-livres'].includes(current)) current = '#/catalogue';
  nav.innerHTML = NAV[u.role].map(([href, icon, label]) =>
    `<a href="${href}" class="${current === href ? 'active' : ''}" title="${label}"><span class="nav-icon">${icon}</span><span class="nav-label">${label}</span></a>`).join('');
  $('#user-box').innerHTML = `<a href="${u.role === 'eleve' ? '#/mon-compte' : '#/parametres?t=compte'}" class="user-chip" title="Mon compte">
      <span class="avatar-sm">${esc(u.avatar ?? '🙂')}</span><span class="user-name">${esc(u.first_name)}</span></a>
    <button class="btn btn-ghost btn-sm" id="logout">Quitter</button>`;
  $('#logout').onclick = async () => {
    await api.post('/logout');
    state.user = null;
    state.settings = null;
    state.rentreeShown = false;
    $('#toasts').innerHTML = '';
    location.hash = '#/connexion';
  };
}

export function parseHash() {
  const raw = location.hash.slice(1) || '/';
  const [path, query = ''] = raw.split('?');
  return { path, query: Object.fromEntries(new URLSearchParams(query)) };
}

let renderId = 0;
async function route() {
  const id = ++renderId;
  const { path, query } = parseHash();
  const app = $('#app');
  for (const dlg of document.querySelectorAll('dialog[open]')) dlg.close();

  if (state.info?.needs_setup) {
    renderNav();
    return login.renderSetup(app);
  }
  // Poste en libre-service : il y reste jusqu'à ce qu'un adulte le ferme avec son mot de passe.
  if (libreService.kioskActive() && state.user && path !== '/libre-service') { location.hash = '#/libre-service'; return; }
  document.body.classList.toggle('kiosk', libreService.kioskActive() && path === '/libre-service');
  const found = ROUTES.find(([re]) => re.test(path));
  if (!found) { location.hash = '#/'; return; }
  const [re, mod, roles] = found;
  if (roles && !state.user) { location.hash = '#/connexion'; return; }
  if (roles && !roles.includes(state.user.role)) { location.hash = '#/'; return; }
  if (!roles && state.user && mod === login) { location.hash = '#/'; return; }

  renderNav();
  clearScanHandlers();
  // Thèmes de la personne connectée (couleur et emoji des couvertures de remplacement) : une fois par connexion.
  if (state.user && state.themesFor !== state.user.id) {
    state.themesFor = state.user.id;
    await loadThemes(true).catch(() => {});
    if (id !== renderId) return;
  }
  setAutoSpeak(state.user?.role === 'eleve');
  checkUpdate();
  watchUsb();
  // Première ouverture de l'année scolaire : l'administrateur est conduit une fois vers l'assistant de rentrée.
  if (path === '/' && state.user.role === 'admin' && !state.rentreeShown) {
    state.rentreeShown = true;
    const rem = await api.get('/admin/reminders').catch(() => ({}));
    if (rem.rentree) { location.hash = '#/rentree'; return; }
  }
  const params = path.match(re).slice(1);
  let page = mod;
  if (path === '/') page = state.user.role === 'eleve' ? eleve : home;
  // Chaque page s'affiche dans son propre cadre : si l'on change de page pendant un chargement,
  // l'ancien cadre est retiré et la page en retard ne peut plus recouvrir la nouvelle.
  const view = document.createElement('div');
  view.innerHTML = '<div class="loading">Chargement…</div>';
  app.replaceChildren(view);
  try {
    await page.render(view, { path, params, query, isCurrent: () => id === renderId });
    if (id === renderId) window.scrollTo(0, 0);
    // Enseignant·e sans mot de passe : proposition (une fois) une fois la page affichée.
    if (id === renderId && state.user?.ask_password) login.offerPassword();
  } catch (e) {
    if (id !== renderId) return; // page abandonnée : erreur sans importance
    console.error(e);
    view.innerHTML = `<div class="empty">⚠️ ${esc(e.message)}</div>`;
  }
}

/** Bandeau « nouvelle version disponible » (application Windows, administrateur). */
async function checkUpdate() {
  if (state.user?.role !== 'admin' || document.getElementById('update-banner')) return;
  let info;
  try { info = await api.get('/app/info'); } catch { return; }
  const u = info.update;
  if (!info.desktop || !u?.version) return;
  const bar = document.createElement('div');
  bar.id = 'update-banner';
  bar.className = 'update-banner no-print';
  bar.innerHTML = `🎉 Nouvelle version <b>${esc(u.version)}</b> disponible (vous avez la ${esc(info.version)}).
    ${u.can_install ? `<button class="btn btn-sm btn-primary" id="upd-install">Installer et redémarrer${u.download_size
      ? ` (${(u.download_size / 1024 / 1024).toFixed(u.download_size < 10485760 ? 1 : 0).replace('.', ',')} Mo)` : ''}</button>` : ''}
    <a class="btn btn-sm" href="${esc(u.url)}" target="_blank" rel="noopener">Télécharger depuis GitHub</a>
    <button class="icon-btn" id="upd-close" aria-label="Fermer">✕</button>`;
  document.querySelector('.topbar').after(bar);
  bar.querySelector('#upd-close').onclick = () => bar.remove();
  const inst = bar.querySelector('#upd-install');
  if (inst) inst.onclick = () => runUpdate(u);
}

/**
 * BCD ouverte dans le navigateur : fermer l'onglet ne ferme pas BCD. Ce bouton fait ce que fait la fermeture de
 * la fenêtre habituelle (sauvegarde, copie sur la clé USB, copie en ligne si elle est réglée), puis arrête BCD.
 */
function browserQuitButton() {
  const b = document.createElement('button');
  b.className = 'btn browser-quit no-print';
  b.innerHTML = '⏻ Fermer BCD';
  b.title = 'Sauvegarder et arrêter BCD (fermer l\'onglet ne suffit pas)';
  b.onclick = async () => {
    if (!await confirmBox('Fermer BCD ? Une sauvegarde est faite, puis BCD s\'arrête. Pour la rouvrir : raccourci « BCD dans le navigateur ».', { ok: 'Fermer BCD' })) return;
    let r = {};
    try { r = await api.post('/app/quit', {}); } catch (e) { toast(e.message, 'error'); return; }
    document.body.innerHTML = `<div class="closed-screen"><div class="card"><div style="font-size:2.5rem">${r.cloud ? '☁️' : '👋'}</div>
      <h2>${r.cloud ? 'Sauvegarde en ligne, puis fermeture…' : 'BCD est fermée'}</h2>
      <p class="muted">Les données sont sauvegardées. Vous pouvez fermer cet onglet.</p></div></div>`;
  };
  document.body.append(b);
}

async function start() {
  try {
    [state.info, state.meta] = await Promise.all([api.get('/public/info'), api.get('/meta')]);
    document.title = `${state.info.school_name} — BCD`;
    if (!state.info.needs_setup) state.user = (await api.get('/me')).user;
    if (state.info.browser_mode) browserQuitButton();
  } catch (e) {
    toast('Serveur injoignable', 'error');
  }
  window.addEventListener('hashchange', route);
  route();
}

start();

/*
 * Douchette : un code lu hors d'une case de saisie ouvre la fiche correspondante
 * (livre, élève), ou l'ajout du livre s'il n'est pas encore au catalogue.
 * Les pages qui ont leur propre usage (comptoir, ajout de livre, libre-service) le remplacent.
 */
installScanner();
setScanFallback(async (code) => {
  const role = state.user?.role;
  if (!role || role === 'eleve') return;
  const isbnLike = /^(97[89]\d{10}|\d{9}[\dX])$/i.test(code);
  if (role === 'catalogueur') {
    if (isbnLike) location.hash = '#/document/nouveau?isbn=' + encodeURIComponent(code);
    return;
  }
  try {
    const r = await api.get('/scan?code=' + encodeURIComponent(code));
    if (r.kind === 'user') location.hash = `#/usager/${r.user.id}`;
    else if (r.kind === 'isbn') location.hash = '#/document/nouveau?isbn=' + encodeURIComponent(r.isbn);
    else location.hash = `#/document/${r.document_id}`;
  } catch (e) { toast(e.message, 'error'); }
});

/*
 * Champs numériques : les lettres sont refusées à la frappe comme au collage.
 * - type="number" (année, pages, nombre d'exemplaires, réglages) : chiffres seulement ;
 * - data-allow="…" : caractères permis, par ex. ISBN (chiffres, X, tiret, espace) ou indice Dewey (chiffres et point).
 */
document.addEventListener('keydown', (e) => {
  const t = e.target;
  if (!(t instanceof HTMLInputElement) || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
  // Clavier français : la rangée du haut tape « & é " ' ( - è _ ç à » sans Maj. Dans un champ numérique,
  // c'est la touche qui compte : elle écrit son chiffre (sans verrouillage des majuscules, douchettes comprises).
  const digit = (String(e.code).match(/^Digit(\d)$/) || [])[1];
  if (digit && e.key !== digit && (t.type === 'number' || (t.dataset.allow ?? '').includes('0-9'))) {
    e.preventDefault();
    if (!document.execCommand('insertText', false, digit)) {
      t.value += digit;
      t.dispatchEvent(new Event('input', { bubbles: true }));
    }
    return;
  }
  if (t.type === 'number') { if (!/[0-9]/.test(e.key)) e.preventDefault(); return; }
  if (t.dataset.allow && !new RegExp(`[${t.dataset.allow}]`).test(e.key)) e.preventDefault();
}, true);
document.addEventListener('input', (e) => {
  const t = e.target;
  if (!(t instanceof HTMLInputElement) || !t.dataset.allow) return;
  const clean = t.value.replace(new RegExp(`[^${t.dataset.allow}]`, 'g'), '').replace(/^\s+/, '');
  if (clean !== t.value) {
    const pos = Math.max(0, (t.selectionStart ?? clean.length) - (t.value.length - clean.length));
    t.value = clean;
    t.setSelectionRange(pos, pos);
  }
}, true);

// Tri et recherche dans tous les tableaux.
initTables();

// Bouton « Contraste » (en bas à gauche) : réglage propre à cet ordinateur, gardé d'une ouverture à l'autre.
(function contrastToggle() {
  const btn = document.getElementById('contrast-toggle');
  const apply = (on) => {
    document.documentElement.classList.toggle('high-contrast', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  };
  let on = false;
  try { on = localStorage.getItem('bcd-contrast') === '1'; } catch { /* stockage indisponible */ }
  apply(on);
  btn.onclick = () => {
    on = !on;
    apply(on);
    try { localStorage.setItem('bcd-contrast', on ? '1' : ''); } catch { /* stockage indisponible */ }
    toast(on ? 'Contraste élevé activé' : 'Contraste normal');
  };
})();
