import { api } from '../api.js';
import { esc, toast, formData, confirmBox, fmtDate, fmtSize, modal, restoredCoversText, checkedCoversHtml, avatarPickerHtml, $, $$ } from '../ui.js';
import { state, navigate } from '../state.js';
import { runUpdate } from '../update.js';
import { renderCloudCard } from '../cloud.js';
import { renderDocsTab, renderGuideCard } from '../docs.js';

// Onglets de la page Paramètres (l'onglet choisi est dans l'adresse : #/parametres?t=sauvegardes)
// « Mon compte » est le premier onglet, pour chaque adulte ; les autres sont réservés à l'administrateur.
const TABS = [
  ['compte', '👤', 'Mon compte'],
  ['ecole', '🏫', 'École et prêts'],
  ['catalogue', '📚', 'Catalogue'],
  ['sauvegardes', '💾', 'Sauvegardes'],
  ['version', '🔄', 'Version'],
  ['aide', '📖', 'Aide et documents'],
];
const TAB_KEY = 'bcd-parametres-onglet';

export async function render(app, { path, query = {} }) {
  const u = state.user;
  if (path === '/mon-compte') {
    // Les adultes ont « Mon compte » dans Paramètres ; l'ancienne adresse y mène toujours.
    if (u.role !== 'eleve') { location.replace('#/parametres?t=compte'); return; }
    return renderAccount(app);
  }
  const admin = u.role === 'admin';
  const [s, info] = admin
    ? await Promise.all([api.get('/settings'), api.get('/app/info').catch(() => ({ desktop: false }))])
    : [{}, { desktop: false }];
  // « Version » n'existe que dans l'application Windows ; hors administrateur : Mon compte et Aide seulement
  const tabs = TABS.filter(([k]) => (admin || ['compte', 'aide'].includes(k)) && (k !== 'version' || info.desktop));
  let remembered = null;
  try { remembered = localStorage.getItem(TAB_KEY); } catch { /* sans stockage */ }
  const tab = [query.t, remembered, 'compte'].find((t) => tabs.some(([k]) => k === t));
  try { localStorage.setItem(TAB_KEY, tab); } catch { /* sans stockage */ }
  const num = (k, label) => `<label>${label}<input type="number" min="0" name="${k}" value="${esc(s[k])}"></label>`;
  const sections = {
    ecole: `<form class="card" id="f">
      <h2 style="margin-top:0">École</h2>
      <div class="grid grid-2">
        <label>Nom de l'école<input name="school_name" value="${esc(s.school_name)}"></label></div>
      <h2>Règles de prêt</h2>
      <div class="grid grid-3">
        ${num('loan_days_eleve', 'Durée de prêt élève (jours)')}
        ${num('loan_days_enseignant', 'Durée de prêt enseignant (jours)')}
        ${num('loan_days_admin', 'Durée de prêt administrateur (jours)')}
        ${num('max_loans_eleve', 'Nombre de prêts max. élève')}
        ${num('max_loans_enseignant', 'Nombre de prêts max. enseignant')}
        ${num('max_loans_admin', 'Nombre de prêts max. administrateur')}
        ${num('loan_days_classe', 'Durée de prêt à une classe (jours)')}
        ${num('max_loans_classe', 'Nombre de livres max. prêtés à une classe')}
        ${num('max_renewals', 'Prolongations autorisées')}
        <label class="check span-2" style="align-self:end"><input type="checkbox" name="block_if_overdue" ${s.block_if_overdue === '1' ? 'checked' : ''}>
          Bloquer les nouveaux prêts tant qu'un livre est en retard</label></div>
      <div class="actions"><button class="btn btn-primary">💾 Enregistrer</button></div></form>`,
    catalogue: `<div class="card" id="covers"></div>
    <div class="card"><h2 style="margin-top:0">Entretien du catalogue</h2>
      <p class="muted">Recalcule la cote de tous les documents selon les règles automatiques (préfixe du genre ou indice Dewey + 3 lettres de l'auteur).
        Attention : les cotes saisies à la main seront remplacées.</p>
      <button class="btn" id="recompute">🔁 Recalculer toutes les cotes</button>
      <h3>Accents abîmés</h3>
      <p class="muted">Certaines notices arrivent avec des accents illisibles (« kilomÃ¨tre » au lieu de « kilomètre »).
        Elles sont maintenant corrigées automatiquement ; ce bouton répare celles déjà enregistrées.</p>
      <button class="btn" id="repair">🩹 Chercher les textes à réparer</button>
      <div id="repair-result"></div></div>`,
    sauvegardes: `<div class="card" id="backups"></div>
    <div class="card" id="extra"></div>
    <div class="card" id="cloud"></div>`,
    version: '<div class="card" id="version"></div>',
    aide: admin ? '<div id="docs"></div>' : '<div class="card account-card" id="guide-card"></div>',
    compte: '<div id="account"></div>',
  };
  app.innerHTML = `<div class="page-head"><h1>Paramètres</h1></div>
    <nav class="tabs settings-tabs">${tabs.map(([k, icon, label]) => `<a href="#/parametres?t=${k}" class="${k === tab ? 'active' : ''}"
      ${k === tab ? 'aria-current="page"' : ''}>${icon} ${label}</a>`).join('')}</nav>
    ${sections[tab]}`;
  if (tab === 'catalogue') renderCovers();
  if (tab === 'sauvegardes') {
    renderBackups();
    renderExtra();
    renderCloudCard($('#cloud'));
  }
  if (tab === 'version') renderVersion();
  if (tab === 'aide') admin ? renderDocsTab($('#docs')) : renderGuideCard($('#guide-card'));
  if (tab === 'compte') renderAccount($('#account'), { inTab: true });
  if (tab === 'ecole') bindSchool();
  if (tab === 'catalogue') bindCatalogue();
}

function bindSchool() {
  $('#f').onsubmit = async (e) => {
    e.preventDefault();
    const data = formData(e.target);
    data.block_if_overdue = data.block_if_overdue ? '1' : '0';
    try {
      const saved = await api.put('/settings', data);
      state.settings = saved;
      state.info.school_name = saved.school_name;
      document.title = `${saved.school_name} — BCD`;
      toast('Paramètres enregistrés');
      navigate(location.hash);
    } catch (err) { toast(err.message, 'error'); }
  };
}

function bindCatalogue() {
  $('#repair').onclick = async () => {
    const { items } = await api.get('/admin/text-repair');
    const box = $('#repair-result');
    if (!items.length) { box.innerHTML = '<p class="badge badge-ok">✅ Aucun texte abîmé.</p>'; return; }
    box.innerHTML = `<div class="table-wrap" style="margin-top:.6rem"><table class="dense"><thead><tr><th>Avant</th><th>Après</th></tr></thead>
      <tbody>${items.slice(0, 100).map((i) => `<tr><td class="muted">${esc(i.before.slice(0, 120))}</td><td>${esc(i.after.slice(0, 120))}</td></tr>`).join('')}</tbody></table></div>
      ${items.length > 100 ? `<p class="muted small">… et ${items.length - 100} autres.</p>` : ''}
      <div class="actions"><button class="btn btn-primary" id="repair-go">🩹 Réparer ces ${items.length} textes</button></div>`;
    $('#repair-go').onclick = async () => {
      const r = await api.post('/admin/text-repair');
      box.innerHTML = `<p class="badge badge-ok">✅ ${r.repaired} texte(s) réparé(s).</p>`;
    };
  };
  $('#recompute').onclick = async () => {
    if (!confirm('Recalculer toutes les cotes ?')) return;
    const r = await api.post('/documents/recompute-cotes', {});
    toast(`${r.updated} cotes recalculées`);
  };
}

const ROLE_LABEL = { admin: 'Administrateur·rice', enseignant: 'Enseignant·e', catalogueur: 'Ajout de livres' };

async function renderAccount(app, { inTab = false } = {}) {
  const u = state.user;
  const meta = await api.get('/meta/avatars');
  if (!app.isConnected) return;
  const kid = u.role === 'eleve';
  // Élève : la page entière sert à choisir son avatar. Adulte : onglet « Mon compte » des Paramètres, en cartes côte à côte.
  const avatarCard = kid ? `<div class="card"><h2 style="margin-top:0">Choisis ton avatar</h2>
      ${meta.taken?.length ? '<p class="muted small" style="margin-top:0">Les avatars grisés sont déjà pris par un camarade de ta classe.</p>' : ''}
      <div id="avatars">${avatarPickerHtml(meta, u.avatar, { taken: meta.taken ?? [], lockTaken: true })}</div></div>`
    : `<div class="card account-card account-profile">
      <span class="account-avatar" aria-hidden="true">${esc(u.avatar ?? '🙂')}</span>
      <div><h2>${esc(u.first_name)} ${esc(u.last_name ?? '')}</h2>
        <p class="muted" style="margin:.1rem 0 .6rem">${ROLE_LABEL[u.role] ?? ''}${u.username ? ` · identifiant <b>${esc(u.username)}</b>` : ''}</p>
        <button type="button" class="btn btn-sm" id="pick-avatar">🙂 Changer d'avatar</button></div></div>`;
  const pwdCard = kid ? '' : `<form class="card account-card" id="pwd">
      <h2 style="margin-top:0">${u.has_password ? '🔒 Mot de passe' : '🔓 Pas de mot de passe'}</h2>
      ${u.has_password ? '' : '<p class="muted" style="margin:0 0 .6rem">Votre carte ouvre votre compte d\'un simple clic. Vous pouvez la protéger par un mot de passe.</p>'}
      ${u.has_password ? '<label>Mot de passe actuel<input type="password" name="old_password" autocomplete="current-password" required></label>' : ''}
      <label>${u.has_password ? 'Nouveau mot de passe' : 'Mot de passe (6 caractères minimum)'}<input type="password" name="new_password" autocomplete="new-password" minlength="6" required></label>
      <div class="actions">
        ${u.has_password && u.role !== 'admin' ? '<button type="button" class="btn btn-ghost" id="remove-pwd" style="margin-right:auto">Retirer le mot de passe</button>' : ''}
        <button class="btn btn-primary">${u.has_password ? 'Changer' : '🔒 Définir'}</button></div></form>`;
  const layoutCard = kid ? '' : `<div class="card account-card" id="layout">
      <h2 style="margin-top:0">🎨 Personnalisation</h2>
      <p style="margin:.2rem 0 .7rem">Disposition du menu, pour mon compte seulement :</p>
      <div class="layout-choice">
        <label><input type="radio" name="layout" value="top" ${u.layout !== 'side' ? 'checked' : ''}>
          <span class="layout-thumb top" aria-hidden="true"><span class="t-bar"></span><span class="t-body"><i></i><i></i><i></i><i></i><i></i><i></i></span></span>
          Barre en haut</label>
        <label><input type="radio" name="layout" value="side" ${u.layout === 'side' ? 'checked' : ''}>
          <span class="layout-thumb side" aria-hidden="true"><span class="t-bar"></span><span class="t-body"><i></i><i></i><i></i><i></i><i></i><i></i></span></span>
          Menu à gauche</label>
      </div>
      <p class="muted small" style="margin:.7rem 0 0">Sur un écran moyen, le menu à gauche n'affiche que les icônes (le nom apparaît au survol).
        L'espace des élèves et le libre-service gardent toujours la barre en haut.</p></div>`;
  const prefsCard = ['admin', 'enseignant'].includes(u.role) ? `<div class="card account-card" id="prefs">
      <h2 style="margin-top:0">🧑‍🏫 Pour mes élèves</h2>
      <p style="margin:.2rem 0">Les élèves m'appellent :
        <label class="check inline"><input type="radio" name="sex" value="F" ${u.sex === 'F' ? 'checked' : ''}> la maîtresse</label>
        <label class="check inline"><input type="radio" name="sex" value="M" ${u.sex === 'M' ? 'checked' : ''}> le maître</label></p>
      <p class="muted small" style="margin:0 0 .8rem">Utilisé sur le diplôme du petit lecteur et dans les messages lus aux enfants.</p>
      <label class="check"><input type="checkbox" name="self_service" ${u.self_service ? 'checked' : ''}>
        <span><b>🙋 Libre-service :</b> mes élèves empruntent et rendent seuls, avec leur carte de lecteur et la douchette</span></label>
      <p class="muted small" style="margin:.3rem 0 0">Pour toutes mes classes. Le poste en libre-service s'ouvre depuis
        « Prêts » → « 🙋 Libre-service », et se ferme avec un mot de passe d'adulte.</p>
      ${u.self_service ? '<div class="actions"><a class="btn btn-primary" href="#/libre-service">▶️ Ouvrir le libre-service sur ce poste</a></div>' : ''}</div>` : '';
  app.innerHTML = kid
    ? `<div class="page-head"><h1>Mon compte</h1></div>${avatarCard}`
    : `${inTab ? '' : '<div class="page-head"><h1>Mon compte</h1></div>'}
      <div class="account-grid">${avatarCard}${pwdCard}${layoutCard}${prefsCard}</div>`;
  const pick = $('#pick-avatar');
  if (pick) pick.onclick = () => {
    const dlg = modal('Choisir mon avatar', `<div id="avatars">${avatarPickerHtml(meta, u.avatar)}</div>`, { wide: true });
    bindAvatars(dlg);
  };
  bindAvatars(app);
  function bindAvatars(root) {
    for (const b of $$('#avatars button', root)) {
      b.onclick = async () => {
        await api.put('/me/avatar', { avatar: b.dataset.a });
        state.user.avatar = b.dataset.a;
        toast(kid ? 'Super, ton nouvel avatar est enregistré !' : 'Avatar enregistré');
        b.closest('dialog')?.close();
        navigate(location.hash);
      };
    }
  }
  for (const input of $$('#layout input[name=layout]')) {
    input.onchange = async () => {
      try {
        await api.put('/me/preferences', { layout: input.value });
        state.user = (await api.get('/me')).user;
        toast(input.value === 'side' ? 'Menu à gauche' : 'Barre en haut');
        navigate(location.hash);
      } catch (err) { toast(err.message, 'error'); }
    };
  }
  const prefs = $('#prefs');
  if (prefs) {
    for (const input of $$('input', prefs)) {
      input.onchange = async () => {
        const body = input.name === 'sex' ? { sex: input.value } : { self_service: input.checked };
        try {
          await api.put('/me/preferences', body);
          state.user = (await api.get('/me')).user;
          toast(input.name === 'sex' ? 'Enregistré' : input.checked ? '🙋 Libre-service activé pour vos classes' : 'Libre-service désactivé');
          if (input.name === 'self_service') navigate(location.hash);
        } catch (err) { toast(err.message, 'error'); }
      };
    }
  }
  const pwd = $('#pwd');
  if (pwd) pwd.onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api.put('/me/password', formData(pwd));
      toast(u.has_password ? 'Mot de passe changé' : 'Mot de passe défini 🔒');
      state.user = (await api.get('/me')).user;
      navigate(location.hash);
    } catch (err) { toast(err.message, 'error'); }
  };
  const remove = $('#remove-pwd');
  if (remove) remove.onclick = async () => {
    const old = pwd.old_password.value;
    if (!old) return toast('Tapez d\'abord votre mot de passe actuel', 'error');
    try {
      await api.put('/me/password', { old_password: old, remove: true });
      toast('Mot de passe retiré : votre carte s\'ouvre d\'un clic');
      state.user = (await api.get('/me')).user;
      navigate(location.hash);
    } catch (err) { toast(err.message, 'error'); }
  };
}

/* ---------- Couvertures manquantes ---------- */

const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

async function renderCovers() {
  const box = $('#covers');
  if (!box) return; // page quittée entre-temps
  const st = await api.get('/admin/covers');
  const job = st.job;
  const running = job?.running;
  const pct = job?.total ? Math.round((job.done / job.total) * 100) : 0;
  box.innerHTML = `<h2 style="margin-top:0">🖼️ Couvertures des livres</h2>
    <p class="muted">À chaque livre enregistré, l'application cherche sa couverture sur Internet (BnF, Open Library, Google Books${st.amazon ? ', Amazon' : ''})
      et la garde sur l'ordinateur : elle s'affiche ensuite même sans connexion. Seul l'ISBN du livre est envoyé.</p>
    <p>${plural(st.with_cover, 'livre a sa couverture', 'livres ont leur couverture')} sur ${st.total}.
      ${st.to_search ? `<b>${plural(st.to_search, 'livre à chercher', 'livres à chercher')}</b>.` : ''}
      ${st.not_found ? `<span class="muted">${plural(st.not_found, 'introuvable', 'introuvables')} lors d'une recherche précédente.</span>` : ''}
      ${st.no_isbn ? `<span class="muted">${plural(st.no_isbn, 'livre sans ISBN', 'livres sans ISBN')} (photo ou image à ajouter à la main).</span>` : ''}</p>
    ${running ? `<div class="progress"><span style="width:${pct}%"></span></div>
      <p class="small">Recherche en cours : ${job.done} / ${job.total} — ${plural(job.found, 'trouvée', 'trouvées')}.
        Vous pouvez continuer à utiliser l'application.</p>
      <div class="row"><button class="btn" id="covers-stop">⏹️ Arrêter</button></div>`
    : `${job?.finished_at ? `<p class="${job.error ? 'badge badge-late' : 'badge badge-ok'}" style="display:inline-block">
        ${job.error ? esc(job.error) : `${job.stopped ? 'Recherche arrêtée' : 'Recherche terminée'} :
        ${plural(job.found, 'couverture trouvée', 'couvertures trouvées')}, ${plural(job.missing, 'introuvable', 'introuvables')}${job.errors ? `, ${plural(job.errors, 'erreur de connexion', 'erreurs de connexion')}` : ''}.`}</p>` : ''}
      <label class="check" style="margin:.2rem 0 .6rem"><input type="checkbox" id="covers-amazon" ${st.amazon ? 'checked' : ''}>
        Chercher aussi sur <b>Amazon</b> en dernier recours</label>
      <p class="small muted" style="margin-top:-.4rem">Amazon a beaucoup de couvertures d'albums, mais ce n'est pas un service prévu
        pour les logiciels : il peut bloquer si on lui demande trop d'images (la recherche ralentit alors un peu pour l'éviter).
        Un livre manqué à cause d'un blocage peut être retenté plus tard.</p>
      <div class="row">
        <button class="btn btn-primary" id="covers-start" ${st.to_search || st.not_found ? '' : 'disabled'}>🔎 Chercher les couvertures manquantes</button>
        ${st.not_found ? `<label class="check"><input type="checkbox" id="covers-retry" ${st.to_search ? '' : 'checked'}> Réessayer aussi ${st.not_found > 1 ? `les ${st.not_found} introuvables` : 'le livre introuvable'}</label>` : ''}</div>
      <p class="small muted">Un livre à la fois, avec une petite pause (1 à 2 secondes par livre). On peut arrêter et reprendre plus tard.</p>`}`;

  const start = $('#covers-start', box);
  if (start) start.onclick = async () => {
    const retry = $('#covers-retry', box)?.checked ?? false;
    if (!st.to_search && !retry) return toast('Cochez « Réessayer aussi les introuvables »', 'error');
    await api.post('/admin/covers/start', { retry });
    renderCovers();
  };
  const amazon = $('#covers-amazon', box);
  if (amazon) amazon.onchange = async () => {
    try {
      state.settings = await api.put('/settings', { covers_amazon: amazon.checked ? '1' : '0' });
      toast(amazon.checked ? 'Amazon sera utilisé en dernier recours' : 'Amazon ne sera plus utilisé');
    } catch (err) { toast(err.message, 'error'); amazon.checked = !amazon.checked; }
  };
  const stop = $('#covers-stop', box);
  if (stop) stop.onclick = async () => { await api.post('/admin/covers/stop'); renderCovers(); };
  // Suivi de l'avancement tant que la page est affichée.
  if (running) setTimeout(() => { if (box.isConnected) renderCovers(); }, 1500);
}

/* ---------- Sauvegardes ---------- */

const WARN = 'Toutes les données actuelles seront remplacées par celles de la sauvegarde. Une copie de sécurité de l\'état actuel est faite avant.';

/** Résultat de la vérification d'une sauvegarde : lisible, intacte, et ce qu'elle contient (comparé à aujourd'hui). */
function showCheck(r, where) {
  const when = `${fmtDate(r.date)} à ${new Date(r.date).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
  if (!r.ok) {
    modal('❌ Sauvegarde inutilisable', `<p>La sauvegarde du <b>${when}</b> ${esc(where)} ne peut pas être relue :
      <b>${esc(r.error)}</b>.</p><p>Faites une nouvelle sauvegarde${where.includes('clé') ? ' sur cette clé, ou essayez une autre clé' : ''}.</p>
      <div class="actions"><button class="btn btn-primary" data-close>Fermer</button></div>`);
    return;
  }
  const rows = [['📚 Livres', 'documents'], ['🏷️ Exemplaires', 'copies'], ['🧒 Élèves', 'students'], ['🏫 Classes', 'classes'],
    ['📖 Prêts en cours', 'active_loans'], ['🗂️ Prêts (historique)', 'loans'], ['🖼️ Couvertures', 'covers']];
  modal('✅ Sauvegarde vérifiée', `<p>La sauvegarde du <b>${when}</b> ${esc(where)} est <b>lisible et intacte</b> :
      elle pourrait être restaurée sans problème.</p>
    <div class="table-wrap"><table data-no-tools><thead><tr><th></th><th class="num">Dans la sauvegarde</th><th class="num">Aujourd'hui</th></tr></thead>
      <tbody>${rows.map(([label, k]) => `<tr><td>${label}</td><td class="num"><b>${r.contents[k] ?? '—'}</b></td>
        <td class="num muted">${r.current?.[k] ?? '—'}</td></tr>`).join('')}</tbody></table></div>
    ${checkedCoversHtml(r.covers)}
    <p class="small muted">Les écarts sont normaux s'il y a eu des changements depuis cette sauvegarde. Rien n'a été modifié.</p>
    <div class="actions"><button class="btn btn-primary" data-close>OK</button></div>`);
}

function askPassphrase() {
  return new Promise((resolve) => {
    const dlg = modal('🔐 Copie chiffrée', `<form id="ap" class="grid"><p>Tapez la phrase secrète de la fiche de secours.</p>
      <input name="p" autocomplete="off" class="mono" required>
      <div class="actions"><button type="button" class="btn" data-close>Annuler</button><button class="btn btn-primary">Restaurer</button></div></form>`);
    let value = null;
    $('#ap', dlg).onsubmit = (e) => { e.preventDefault(); value = e.target.p.value; dlg.close(); };
    dlg.addEventListener('close', () => resolve(value));
  });
}

function restored(r) {
  alert(`Restauration terminée : ${r.documents} documents, ${r.users} usagers.${restoredCoversText(r.covers)}\nVeuillez vous reconnecter.`);
  location.hash = '#/connexion';
  location.reload();
}

// Tableau des sauvegardes locales : seulement la plus récente, sauf si on demande à tout voir.
let backupsExpanded = false;

/** « Aujourd'hui 18:44 », « Hier 16:30 », sinon « 02/12/2026 16:30 ». */
function backupWhen(d) {
  const t = new Date(d);
  const hm = t.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(new Date()) - day(t)) / 86400000);
  return diff === 0 ? `Aujourd'hui ${hm}` : diff === 1 ? `Hier ${hm}` : `${fmtDate(d)} ${hm}`;
}
const daysText = (n) => (n <= 0 ? 'aujourd\'hui' : n === 1 ? 'hier' : `il y a ${n} jours`);
const KIND_LABEL = { manuelle: 'à la demande' };
const lower = (str) => str.charAt(0).toLowerCase() + str.slice(1);

/**
 * État des trois endroits où la BCD est copiée : cet ordinateur, la clé USB, le Nuage.
 * `ok` (vert), `warn` (orange : une chose à faire, avec le lien pour la faire), `off` (pas activé, sans reproche).
 */
function backupStatus({ dir, items }, x, usb, c) {
  const local = !dir ? { level: 'warn', text: 'Pas de sauvegarde automatique ici', hint: 'Exportez une copie de temps en temps.' }
    : items.length ? { level: 'ok', text: `Dernière : ${lower(backupWhen(items[0].date))}`, hint: 'Automatique, rien à faire.' }
      : { level: 'warn', text: 'Aucune pour le moment', hint: '<a href="#" data-act="now">Sauvegarder maintenant</a>' };
  const usbSet = Boolean(x.dir) || Boolean(usb.keys?.length);
  const key = !usbSet ? { level: 'warn', text: 'Aucune clé choisie', hint: '<a href="#" data-act="extra">Choisir une clé</a>' }
    : x.days_since == null ? { level: 'warn', text: 'Aucune copie pour le moment', hint: 'Branchez la clé avant de fermer BCD.' }
      : x.days_since >= 7 ? { level: 'warn', text: `Dernière copie ${daysText(x.days_since)}`, hint: 'Branchez la clé avant de fermer BCD.' }
        : { level: 'ok', text: `Dernière copie ${daysText(x.days_since)}`, hint: 'Faite à la fermeture, clé branchée.' };
  const cloud = !c?.enabled ? { level: 'off', text: 'Désactivé', hint: '<a href="#" data-act="cloud">Activer</a> (copie chiffrée chaque jour)' }
    : !c.key_ok ? { level: 'warn', text: 'Envois arrêtés', hint: '<a href="#" data-act="cloud">Retapez la phrase secrète</a>' }
      : c.days_since == null || c.days_since >= 7
        ? { level: 'warn', text: c.days_since == null ? 'Aucune copie envoyée' : `Dernière copie ${daysText(c.days_since)}`, hint: '<a href="#" data-act="cloud">Voir ce qui bloque</a>' }
        : { level: 'ok', text: `Dernière copie ${daysText(c.days_since)}`, hint: 'Chiffrée, envoyée chaque jour.' };
  return [
    { icon: '💻', name: 'Cet ordinateur', short: 'cet ordinateur', ...local },
    { icon: '🔑', name: 'Clé USB', short: 'la clé USB', ...key },
    { icon: '☁️', name: 'Nuage', short: 'le Nuage', ...cloud },
  ];
}

/** Phrase du haut : tout est à l'abri, ou ce qu'il reste à faire. */
function backupHeadline(tiles) {
  const todo = tiles.filter((t) => t.level === 'warn');
  if (!todo.length) return '✅ Les données de la BCD sont à l\'abri.';
  const okLocal = tiles[0].level === 'ok';
  return `${okLocal ? '✅ À l\'abri sur cet ordinateur · ' : ''}⚠️ ${todo.length > 1 ? `${todo.length} choses à faire` : 'une chose à faire'} : ${todo.map((t) => t.short).join(', ')}`;
}

async function renderBackups() {
  const box = $('#backups');
  if (!box) return; // page quittée entre-temps
  const [list, x, usb, c] = await Promise.all([api.get('/admin/backups'), api.get('/admin/extra-backup').catch(() => ({})),
    api.get('/app/usb').catch(() => ({ supported: false, keys: [] })), api.get('/admin/cloud').catch(() => null)]);
  if (!$('#backups')) return;
  const { dir, items } = list;
  const tiles = backupStatus(list, x, usb, c);
  const shown = items.slice(0, backupsExpanded ? items.length : 2);
  box.innerHTML = `<div class="row"><h2 class="grow" style="margin:0">💾 Sauvegardes</h2>
      ${dir ? '<button class="btn btn-primary btn-lg" id="backup-now">💾 Sauvegarder maintenant</button>'
        : '<a class="btn btn-primary btn-lg" href="/api/admin/backup" download>📤 Exporter une copie (fichier)…</a>'}</div>
    <p class="backup-headline">${backupHeadline(tiles)}</p>
    <div class="backup-status">${tiles.map((t) => `<div class="backup-tile ${t.level}"><b>${t.icon} ${t.name}</b>
      <span>${esc(t.text)}</span><span class="small">${t.hint}</span></div>`).join('')}</div>
    ${dir ? `<h3 style="margin-bottom:.4rem">Sauvegardes sur cet ordinateur</h3>
      ${items.length ? `<div class="table-wrap"><table ${backupsExpanded ? '' : 'data-no-tools'}><thead><tr><th>Date</th><th>Faite</th><th class="num">Taille</th><th></th></tr></thead>
        <tbody>${shown.map((b) => `<tr><td>${backupWhen(b.date)}</td>
          <td>${esc(KIND_LABEL[b.kind] ?? b.kind)}</td><td class="num">${fmtSize(b.size)}</td>
          <td class="num"><div class="row-actions"><button class="btn btn-sm check" data-name="${esc(b.name)}">🔍 Vérifier</button>
            <button class="btn btn-sm restore" data-name="${esc(b.name)}" data-when="${esc(lower(backupWhen(b.date)))}">↩️ Revenir à cette sauvegarde</button></div></td></tr>`).join('')}</tbody></table></div>`
        : '<p class="muted">Aucune pour le moment.</p>'}` : ''}
    <div class="row backup-more-row">
      <span class="grow">${items.length > 2 ? `<button class="btn btn-sm btn-ghost" id="backups-more">${backupsExpanded ? '▲ Voir moins'
        : items.length === 3 ? '▼ Voir l\'autre' : `▼ Voir les ${items.length - 2} autres`}</button>` : ''}</span>
      ${dir ? '<a class="btn btn-sm" href="/api/admin/backup" download>📤 Exporter une copie (fichier)…</a>' : ''}
      <label class="btn btn-sm" style="font-weight:500">📂 Restaurer depuis un fichier…
        <input type="file" id="restore-file" accept=".bcdl,.bcdx,.sqlite,.db" hidden></label></div>
    <details class="backup-help"><summary>ℹ️ Comment ça marche ?</summary>
      <p>Toutes les données de la BCD (catalogue, élèves, prêts, listes) tiennent dans un seul fichier de sauvegarde.</p>
      ${dir ? `<ul>
        <li><b>Automatiquement</b> : toutes les 30 minutes pendant l'utilisation s'il y a eu des changements (les 12 dernières),
          et à chaque fermeture (les 15 dernières).</li>
        <li><b>Sur la clé USB</b> mémorisée, si elle est branchée : à chaque fermeture (les 10 dernières), et toutes les
          30 minutes une copie « (en cours) », remplacée à chaque fois. Même si le disque du PC lâche, on ne perd jamais
          plus d'une demi-heure de travail.</li>
        <li><b>À chaque modification</b>, en plus : une coupure de courant ne fait pas perdre le travail de la journée.</li>
        <li>Les couvertures sont rangées une seule fois, chiffrées, dans le dossier <code>Couvertures</code> : les sauvegardes restent légères.</li>
        <li>Elles sont rangées par type dans des sous-dossiers ; un fichier LISEZ-MOI explique lequel choisir.</li></ul>
        <p>Dossier : <code>${esc(dir)}</code></p>` : ''}
      <p><b>Exporter une copie</b> enregistre un fichier complet où vous voulez (pour l'emporter ou l'archiver).
        <b>Revenir à une sauvegarde</b> remplace les données actuelles ; une copie de sécurité de l'état actuel est faite avant.</p></details>`;
  for (const a of $$('[data-act]', box)) {
    a.onclick = (e) => {
      e.preventDefault();
      if (a.dataset.act === 'now') return $('#backup-now')?.click();
      $(`#${a.dataset.act}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
  }
  const more = $('#backups-more', box);
  if (more) more.onclick = () => { backupsExpanded = !backupsExpanded; renderBackups(); };

  $('#restore-file', box).onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file || !(await confirmBox(`Restaurer « ${file.name} » ? ${WARN}`, { danger: true, ok: 'Restaurer' }))) return;
    // Copie en ligne chiffrée (.bcdx) : la phrase secrète est demandée seulement si ce n'est pas celle de cet ordinateur.
    const enc = file.name.toLowerCase().endsWith('.bcdx');
    const send = (passphrase = '') => fetch(enc ? '/api/admin/cloud/restore-file' : '/api/admin/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream', ...(enc ? { 'X-Bcd-Passphrase': encodeURIComponent(passphrase) } : {}) },
      body: file,
    });
    try {
      let res = await send();
      if (enc && !res.ok) {
        const passphrase = await askPassphrase();
        if (!passphrase) return;
        res = await send(passphrase);
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      restored(data);
    } catch (err) { toast(err.message, 'error'); }
  };
  const now = $('#backup-now', box);
  if (now) now.onclick = async () => {
    try { await api.post('/admin/backups'); toast('Sauvegarde enregistrée'); renderBackups(); } catch (err) { toast(err.message, 'error'); }
  };
  for (const b of $$('.check', box)) {
    b.onclick = async () => {
      try { showCheck(await api.post(`/admin/backups/${encodeURIComponent(b.dataset.name)}/check`), 'sur cet ordinateur'); }
      catch (err) { toast(err.message, 'error'); }
    };
  }
  for (const b of $$('.restore', box)) {
    b.onclick = async () => {
      if (!(await confirmBox(`Revenir à la sauvegarde « ${b.dataset.when} » ? ${WARN}`, { danger: true, ok: 'Revenir à cette sauvegarde' }))) return;
      try { restored(await api.post(`/admin/backups/${encodeURIComponent(b.dataset.name)}/restore`)); } catch (err) { toast(err.message, 'error'); }
    };
  }
}

/* ---------- Version et mises à jour ---------- */

async function renderVersion() {
  const box = $('#version');
  if (!box) return; // page quittée entre-temps
  const info = await api.get('/app/info').catch(() => ({ desktop: false }));
  if (!info.desktop) { box.remove(); return; }
  const u = info.update;
  box.innerHTML = `<h2 style="margin-top:0">🔄 Version et mises à jour</h2>
    <p>Version installée : <b>${esc(info.version)}</b>${info.portable ? ' (version sans installation)' : ''}${info.bits32 ? ' — <b>version de secours 32 bits</b>' : ''}</p>
    ${u?.version ? `<p>🎉 La version <b>${esc(u.version)}</b> est disponible.</p>`
      : info.update_error ? `<p class="muted">Impossible de vérifier les mises à jour : ${esc(info.update_error)}</p>`
      : '<p class="muted">Vous avez la dernière version.</p>'}
    <div class="row">
      ${u?.can_install ? `<button class="btn btn-primary" id="install">⬇️ Installer la mise à jour${u.download_size ? ` <span class="muted small">(${(u.download_size / 1024 / 1024).toFixed(u.download_size < 10485760 ? 1 : 0).replace('.', ',')} Mo)</span>` : ''}</button>` : ''}
      <a class="btn" href="${esc(u?.url ?? info.releases_url)}" target="_blank" rel="noopener">🌐 Page de téléchargement (GitHub)</a>
      <button class="btn" id="check">🔁 Vérifier maintenant</button></div>
    <p class="small muted">L'application vérifie seule les nouvelles versions au démarrage.
      ${info.portable ? 'Version sans installation : seule la partie modifiée est téléchargée quand c\'est possible ; sinon, téléchargez le nouveau zip depuis la page GitHub.'
        : 'Si l\'ordinateur bloque l\'installation automatique, téléchargez la nouvelle version depuis la page GitHub.'}</p>`;
  const install = $('#install', box);
  if (install) install.onclick = () => runUpdate(u);
  $('#check', box).onclick = async () => {
    await api.post('/app/check-update').catch(() => {});
    renderVersion();
  };
}

/* ---------- Copie sur clé USB ---------- */

// Réponse à « Clé USB détectée » : la carte se met à jour si la page Paramètres est ouverte.
window.addEventListener('bcd-usb-changed', () => { renderExtra(); renderBackups(); });

async function renderExtra() {
  const box = $('#extra');
  if (!box) return; // page quittée entre-temps
  const [x, info, usb] = await Promise.all([api.get('/admin/extra-backup'), api.get('/app/info').catch(() => ({})),
    api.get('/app/usb').catch(() => ({ supported: false }))]);
  if (!$('#extra')) return;
  const lastOf = (d) => (d ? `${fmtDate(d)} à ${new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : 'jamais');
  const when = lastOf(x.last);
  box.innerHTML = `<h2 style="margin-top:0">🔑 Copie sur une clé USB</h2>
    <p class="muted">Si l'ordinateur tombe en panne, les sauvegardes qu'il contient sont perdues avec lui.
      ${usb.supported ? `<b>Branchez simplement une clé USB</b> : BCD propose d'y faire une sauvegarde. Une clé mémorisée
      (« Toujours sur cette clé ») reçoit une sauvegarde dès qu'elle est branchée et à chaque fermeture, quelle que soit sa lettre (E:, F:…).`
      : 'Choisissez un dossier sur une clé USB : à chaque fermeture de l\'application, si la clé est branchée, une sauvegarde y est copiée.'}
      Les 10 dernières sont gardées. Un rappel s'affiche si aucune copie n'a été faite depuis 7 jours.</p>
    ${usb.supported ? `<h3>Clés mémorisées</h3>
      ${usb.keys.length ? `<ul class="usb-keys">${usb.keys.map((k) => `<li>
          <span>🔑 <b>${esc(k.label || 'Clé sans nom')}</b>
            ${k.plugged ? '<span class="badge badge-ok">branchée</span>' : '<span class="badge">non branchée</span>'}
            <span class="muted small">— dernière copie : ${lastOf(k.last)}</span></span>
          <span class="row-actions">${k.plugged ? `<button class="btn btn-sm check-key" data-serial="${esc(k.serial)}" data-label="${esc(k.label || '')}">🔍 Vérifier la dernière sauvegarde</button>` : ''}
            <button class="btn btn-sm btn-ghost forget-key" data-serial="${esc(k.serial)}">Oublier</button></span></li>`).join('')}</ul>`
        : '<p class="muted">Aucune pour l\'instant : branchez une clé et choisissez « Toujours sur cette clé ».</p>'}
      ${usb.ignored ? `<p class="small muted">${usb.ignored} clé${usb.ignored > 1 ? 's' : ''} à ne jamais proposer.
        <button class="btn btn-sm btn-ghost" id="reset-ignored">Proposer à nouveau</button></p>` : ''}
      <details${x.dir ? ' open' : ''}><summary>Autre dossier de sauvegarde (disque externe, dossier réseau…)</summary>` : ''}
    ${x.dir ? `<p>Dossier : <code>${esc(x.dir)}</code>
        ${x.available ? `<span class="badge badge-ok">✅ branchée${x.resolved !== x.dir ? ` (en ${esc(x.resolved.slice(0, 2))})` : ''}</span>`
          : '<span class="badge badge-late">clé non branchée</span>'}<br>
        Dernière copie : <b>${when}</b>${x.days_since >= 7 ? ' <span class="badge badge-late">⚠️ pensez à brancher la clé</span>' : ''}</p>`
      : '<p><span class="badge">Aucun dossier choisi</span></p>'}
    <div class="row">
      ${info.desktop ? '<button class="btn btn-primary" id="choose">📁 Choisir le dossier…</button>'
        : '<input id="dir-input" placeholder="Chemin du dossier, ex. E:\\BCD-sauvegardes" style="max-width:22rem"><button class="btn btn-primary" id="save-dir">Enregistrer</button>'}
      ${x.dir ? `<button class="btn" id="run" ${x.available ? '' : 'disabled'}>💾 Copier maintenant</button>
        <button class="btn btn-ghost" id="stop">Ne plus copier</button>` : ''}</div>
    ${usb.supported ? '</details>' : ''}`;

  for (const b of box.querySelectorAll('.check-key')) {
    b.onclick = async () => {
      b.disabled = true;
      try { showCheck(await api.post(`/app/usb/keys/${encodeURIComponent(b.dataset.serial)}/check`), `sur la clé « ${b.dataset.label || 'sans nom'} »`); }
      catch (err) { toast(err.message, 'error'); }
      b.disabled = false;
    };
  }
  for (const b of box.querySelectorAll('.forget-key')) {
    b.onclick = async () => {
      if (!(await confirmBox('Oublier cette clé ? BCD n\'y copiera plus de sauvegarde automatiquement (celles déjà copiées restent sur la clé).'))) return;
      await api.del(`/app/usb/keys/${encodeURIComponent(b.dataset.serial)}`);
      toast('Clé oubliée');
      renderExtra();
    };
  }
  const reset = $('#reset-ignored', box);
  if (reset) reset.onclick = async () => { await api.post('/app/usb/reset-ignored'); toast('Ces clés seront de nouveau proposées'); renderExtra(); };

  const save = async (dir) => {
    try {
      const r = await api.put('/admin/extra-backup', { dir });
      toast(dir ? (r.available ? 'Dossier enregistré — première copie faite ✅' : 'Dossier enregistré') : 'Copie sur clé désactivée');
      renderExtra();
    } catch (e) { toast(e.message, 'error'); }
  };
  const choose = $('#choose', box);
  if (choose) choose.onclick = async () => {
    const { dir } = await api.post('/app/choose-folder');
    if (dir) save(dir);
  };
  const saveDir = $('#save-dir', box);
  if (saveDir) saveDir.onclick = () => save($('#dir-input', box).value.trim());
  const run = $('#run', box);
  if (run) run.onclick = async () => {
    try { await api.post('/admin/extra-backup/run'); toast('Copie faite sur la clé ✅'); renderExtra(); } catch (e) { toast(e.message, 'error'); }
  };
  const stop = $('#stop', box);
  if (stop) stop.onclick = () => save('');
}
