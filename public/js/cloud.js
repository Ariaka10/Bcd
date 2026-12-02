/**
 * Sauvegarde en ligne chiffrée : carte des Paramètres, fiche de secours à imprimer, et assistant de restauration
 * (y compris sur un ordinateur neuf, depuis l'écran de bienvenue).
 */
import { api } from './api.js';
import { esc, toast, fmtDate, modal, confirmBox, printSheets, $, $$ } from './ui.js';
import { state } from './state.js';

const when = (d) => (d ? `${fmtDate(d)} à ${new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : 'jamais');
const host = (url) => { try { return new URL(url).host; } catch { return url; } };
const mo = (n) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} Ko` : `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`);
const WARN = 'Toutes les données actuelles seront remplacées par celles de la sauvegarde. Une copie de sécurité de l\'état actuel est faite avant.';

const HELP = `<details class="cloud-help"><summary>Où trouver ces informations dans le Nuage ?</summary>
  <ol>
    <li>Connectez-vous à <b>apps.education.fr</b> puis ouvrez le <b>Nuage</b>.</li>
    <li><b>Adresse</b> : dans <i>Fichiers</i>, en bas à gauche, <i>Paramètres de fichiers</i> → <i>WebDAV</i> : copiez l'adresse
      (elle ressemble à <code>https://nuage03.apps.education.fr/remote.php/dav/files/…</code>).</li>
    <li><b>Identifiant et mot de passe d'application</b> : cliquez sur votre avatar (en haut à droite) → <i>Paramètres personnels</i>
      → <i>Sécurité</i> → en bas, <i>Créer un nouveau mot de passe d'application</i> (nom : « BCD »). Copiez l'identifiant
      et le mot de passe affichés : ils ne seront plus montrés ensuite.</li>
  </ol>
  <p class="small muted">Le mot de passe d'application ne donne accès qu'aux fichiers, pas à la messagerie ni au reste de votre compte,
    et peut être supprimé à tout moment depuis la même page. Fonctionne aussi avec un autre Nextcloud (mairie, circonscription…).</p></details>`;

/* ---------- Fiche de secours ---------- */

export function printRescueSheet({ passphrase, webdav, folder, keep = 10 }) {
  const school = state.info?.school_name ?? state.settings?.school_name ?? '';
  const today = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/^1 /, '1er ');
  const html = `<section class="rescue">
    <p class="rescue-top">${esc(school)} · ${esc(today)}</p>
    <h1>🔐 Fiche de secours — sauvegarde en ligne de la BCD</h1>
    <p>Les sauvegardes en ligne de la bibliothèque sont <b>chiffrées</b> : sans la phrase ci-dessous, elles sont illisibles,
      pour tout le monde. <b>Personne ne peut la retrouver</b> si elle est perdue.</p>
    <div class="rescue-phrase"><span>Phrase secrète</span><code>${esc(passphrase)}</code></div>
    <h2>Où sont les copies</h2>
    <ul>
      ${webdav ? `<li>Nuage : <b>${esc(host(webdav.url))}</b>, identifiant <b>${esc(webdav.user)}</b>,
        dossier <b>BCD-sauvegardes</b> (le mot de passe d'application n'est pas noté ici : on peut en créer un nouveau).</li>` : ''}
      ${folder ? `<li>Dossier : <b>${esc(folder)}</b></li>` : ''}
      ${!webdav && !folder ? '<li>(destination à choisir dans Paramètres → Sauvegarde en ligne)</li>' : ''}
      <li>Une copie par jour d'utilisation, celles des ${keep} derniers jours d'utilisation sont gardées.</li>
    </ul>
    <h2>Récupérer la BCD sur un nouvel ordinateur</h2>
    <ol>
      <li>Installer BCD (github.com/Ariaka10/Bcd, onglet Releases).</li>
      <li>Sur l'écran « Bienvenue », cliquer sur <b>« Récupérer une BCD sauvegardée »</b>.</li>
      <li>Choisir le Nuage (adresse, identifiant, mot de passe d'application) ou le dossier, puis la copie la plus récente.</li>
      <li>Taper la phrase secrète. Les comptes, les livres et les prêts reviennent tels qu'ils étaient.</li>
    </ol>
    <p class="rescue-keep">📁 À ranger avec les papiers importants de l'école (pas à côté de l'ordinateur de la BCD).</p>
  </section>`;
  return printSheets(html, { title: 'Fiche de secours BCD' });
}

/** Demande la phrase, la vérifie sur ce PC (si une clé est gardée), puis imprime la fiche. */
function reprintDialog(st) {
  const dlg = modal('🖨️ Réimprimer la fiche de secours', `<form id="rp" class="grid">
      <p class="muted">Par sécurité, BCD ne garde pas la phrase en clair : tapez-la pour l'imprimer.</p>
      <label>Phrase secrète <input name="p" autocomplete="off" required class="mono"></label>
      <div class="actions"><button type="button" class="btn" data-close>Annuler</button>
        <button class="btn btn-primary">🖨️ Imprimer</button></div></form>`);
  $('#rp', dlg).onsubmit = async (e) => {
    e.preventDefault();
    const p = e.target.p.value;
    try {
      await api.post('/admin/cloud/unlock', { passphrase: p });
      dlg.close();
      printRescueSheet({ passphrase: p.trim(), webdav: st.webdav, folder: st.folder?.dir, keep: st.keep_days });
    } catch (err) { toast(err.message, 'error'); }
  };
}

/* ---------- Carte des Paramètres ---------- */

export async function renderCloudCard(box) {
  if (!box) return;
  const [st, info] = await Promise.all([api.get('/admin/cloud'), api.get('/app/info').catch(() => ({}))]);
  if (!box.isConnected) return;
  // Interrupteur : désactivée, rien ne part (les réglages sont gardés pour la réactiver plus tard)
  const head = `<div class="cloud-head"><h2>☁️ Sauvegarde en ligne <span class="exp-tag">Expérimental</span></h2>
    <label class="switch"><input type="checkbox" id="cloud-on" role="switch" ${st.active ? 'checked' : ''}>
      <span class="slider" aria-hidden="true"></span><span class="switch-text">${st.active ? 'Activée' : 'Désactivée'}</span></label></div>`;
  box.onchange = async (e) => {
    if (e.target.id !== 'cloud-on') return;
    try {
      await api.put('/admin/cloud/active', { active: e.target.checked });
      toast(e.target.checked ? 'Sauvegarde en ligne activée ☁️' : 'Sauvegarde en ligne désactivée : plus rien n\'est envoyé');
    } catch (err) { toast(err.message, 'error'); }
    renderCloudCard(box);
  };
  if (!st.active) {
    const kept = [st.webdav && `Nuage (${esc(host(st.webdav.url))})`, st.folder && `dossier <code>${esc(st.folder.dir)}</code>`].filter(Boolean);
    box.innerHTML = `${head}
      <p class="muted">Désactivée : la BCD reste uniquement sur cet ordinateur (et sur la clé USB). Activez-la pour envoyer
        chaque jour une copie <b>chiffrée</b> vers le Nuage d'apps.education.fr ou un dossier OneDrive / Google Drive.</p>
      ${kept.length ? `<p class="small muted">Réglages gardés : ${kept.join(', ')}${st.last_ok ? ` · dernière copie le ${when(st.last_ok)}` : ''}.
        Les copies déjà en ligne n'ont pas été supprimées.</p>` : ''}`;
    return;
  }
  const intro = `${head}
    <p class="muted">Pour ne rien perdre si l'ordinateur est volé ou tombe en panne : une copie de la BCD part chaque jour
      d'utilisation (et à la fermeture) vers le <b>Nuage d'apps.education.fr</b> et/ou un <b>dossier synchronisé</b>
      (OneDrive, Google Drive…). Elle est <b>chiffrée avant de quitter l'ordinateur</b> : sans la phrase secrète de l'école,
      personne ne peut la lire, pas même l'hébergeur.</p>`;

  // Étape 1 : la phrase secrète
  if (!st.key_set) {
    const { passphrase } = await api.get('/admin/cloud/suggest');
    box.innerHTML = `${intro}
      <h3>1. Phrase secrète de l'école</h3>
      <form id="pp" class="grid">
        <label>Phrase secrète <span class="muted small">(12 caractères au moins : gardez celle proposée, ou tapez la vôtre)</span>
          <span class="row"><input name="p" value="${esc(passphrase)}" autocomplete="off" class="mono" style="flex:1;min-width:14rem">
          <button type="button" class="btn" id="another">🎲 Une autre</button></span></label>
        <p class="badge badge-warn">⚠️ Si cette phrase est perdue, les copies en ligne sont perdues aussi. BCD imprime une
          fiche de secours à ranger avec les papiers importants de l'école.</p>
        <div class="actions"><button class="btn btn-primary">🖨️ Imprimer la fiche de secours et continuer</button></div></form>`;
    $('#another', box).onclick = async () => { $('#pp input', box).value = (await api.get('/admin/cloud/suggest')).passphrase; };
    $('#pp', box).onsubmit = async (e) => {
      e.preventDefault();
      const p = e.target.p.value.trim();
      try {
        await api.put('/admin/cloud/passphrase', { passphrase: p });
        await printRescueSheet({ passphrase: p });
        toast('Phrase secrète enregistrée 🔐');
        renderCloudCard(box);
      } catch (err) { toast(err.message, 'error'); }
    };
    return;
  }

  // Phrase choisie ailleurs (sauvegarde restaurée, autre ordinateur) : à ressaisir ici
  if (!st.key_ok) {
    box.innerHTML = `${intro}
      <p class="badge badge-late">🔐 La phrase secrète doit être tapée sur cet ordinateur pour que les envois reprennent.</p>
      <form id="unlock" class="row"><input name="p" placeholder="Phrase secrète (fiche de secours)" autocomplete="off" class="mono" style="flex:1;min-width:14rem">
        <button class="btn btn-primary">Valider</button></form>
      <p class="small muted">Phrase perdue ? <button class="btn btn-sm btn-ghost" id="newkey">Choisir une nouvelle phrase</button>
        (les copies déjà en ligne resteront illisibles).</p>`;
    $('#unlock', box).onsubmit = async (e) => {
      e.preventDefault();
      try { await api.post('/admin/cloud/unlock', { passphrase: e.target.p.value }); toast('Phrase reconnue ✅'); renderCloudCard(box); }
      catch (err) { toast(err.message, 'error'); }
    };
    $('#newkey', box).onclick = () => newPassphrase(box);
    return;
  }

  const d = st.webdav;
  const f = st.folder;
  const badge = (x) => (x?.last_error ? `<span class="badge badge-late">⚠️ ${esc(x.last_error)}</span>`
    : x?.last_ok ? '<span class="badge badge-ok">✅ à jour</span>' : '<span class="badge">pas encore d\'envoi</span>');
  box.innerHTML = `${intro}
    ${st.enabled ? `<p>Dernière copie en ligne : <b>${when(st.last_ok)}</b>
      ${st.days_since >= 7 ? '<span class="badge badge-late">⚠️ plus de 7 jours</span>' : ''}</p>` : ''}
    <p class="cloud-keep"><label for="cloud-keep">Garder en ligne les copies des</label>
      <select id="cloud-keep">${[5, 10, 20, 30].map((n) => `<option value="${n}" ${n === st.keep_days ? 'selected' : ''}>${n}</option>`).join('')}</select>
      <span>derniers jours d'utilisation</span>
      <span class="small muted">(une copie par jour, la dernière de la journée), et en plus une copie toutes les deux semaines
        sur 6 mois, au cas où.</span></p>
    <div class="cloud-keep"><span>Copies plus anciennes :</span>
      <label class="check inline"><input type="radio" name="prune-mode" value="ask" ${st.auto_prune ? '' : 'checked'}><span>me demander avant de les supprimer</span></label>
      <label class="check inline"><input type="radio" name="prune-mode" value="auto" ${st.auto_prune ? 'checked' : ''}><span>les supprimer automatiquement</span></label>
      ${st.prune_pending ? `<button class="btn btn-sm" id="prune-now">🧹 ${st.prune_pending} ancienne${st.prune_pending > 1 ? 's' : ''} copie${st.prune_pending > 1 ? 's' : ''} à supprimer…</button>` : ''}</div>
    <div class="cloud-dest">
      <h3>☁️ Nuage d'apps.education.fr ${d ? badge(d) : ''}</h3>
      ${d ? `<p>${esc(host(d.url))} · identifiant <b>${esc(d.user)}</b> · dossier <b>BCD-sauvegardes</b><br>
          <span class="small muted">Dernier envoi réussi : ${when(d.last_ok)}</span></p>
        <div class="row"><button class="btn btn-sm" id="dav-edit">✏️ Modifier</button>
          <button class="btn btn-sm btn-ghost" id="dav-off">Ne plus envoyer au Nuage</button></div>`
        : `<button class="btn" id="dav-edit">➕ Connecter le Nuage</button>`}
      <form id="dav" class="grid" hidden>
        <label>Adresse WebDAV du Nuage <input name="url" value="${esc(d?.url ?? '')}" placeholder="https://nuage03.apps.education.fr/remote.php/dav/files/…"></label>
        <div class="grid grid-2">
          <label>Identifiant <input name="user" value="${esc(d?.user ?? '')}" autocomplete="off"></label>
          <label>Mot de passe d'application <input name="password" type="password" autocomplete="new-password"
            placeholder="${d ? '(inchangé)' : 'xxxxx-xxxxx-xxxxx-xxxxx-xxxxx'}"></label></div>
        ${HELP}
        <div class="actions"><button type="button" class="btn btn-ghost" id="dav-cancel">Annuler</button>
          <button class="btn btn-primary">🔌 Tester et enregistrer</button></div></form>
    </div>
    <div class="cloud-dest">
      <h3>📁 Dossier synchronisé ${f ? badge(f) : ''}</h3>
      ${f ? `<p><code>${esc(f.dir)}</code>${f.available ? '' : ' <span class="badge badge-late">introuvable</span>'}<br>
          <span class="small muted">Dernière copie : ${when(f.last_ok)}</span></p>` : '<p class="small muted">Un dossier OneDrive, Google Drive ou Nextcloud déjà synchronisé sur cet ordinateur.</p>'}
      <div class="row">
        ${info.desktop ? `<button class="btn btn-sm" id="dir-choose">📁 ${f ? 'Changer de dossier…' : 'Choisir le dossier…'}</button>`
          : `<input id="dir-input" placeholder="Chemin du dossier" value="${esc(f?.dir ?? '')}" style="max-width:22rem"><button class="btn btn-sm" id="dir-save">Enregistrer</button>`}
        ${f ? '<button class="btn btn-sm btn-ghost" id="dir-off">Ne plus copier dans ce dossier</button>' : ''}</div>
    </div>
    <div class="row" style="margin-top:.8rem">
      ${st.enabled ? `<button class="btn btn-primary" id="send">☁️ Envoyer maintenant</button>
        <button class="btn" id="copies">📋 Copies en ligne…</button>` : ''}
      <button class="btn" id="reprint">🖨️ Réimprimer la fiche de secours</button>
      <button class="btn btn-ghost" id="newkey">🔑 Changer la phrase secrète</button></div>
    <p class="small muted">Phrase secrète choisie le ${fmtDate(st.key_set_at)}. Les copies gardent la phrase avec laquelle elles ont été faites.</p>`;

  const form = $('#dav', box);
  $('#dav-edit', box).onclick = () => { form.hidden = false; form.url.focus(); };
  $('#dav-cancel', box).onclick = () => { form.hidden = true; };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = form.querySelector('.btn-primary');
    btn.disabled = true;
    btn.textContent = '⏳ Connexion au Nuage…';
    try {
      await api.put('/admin/cloud/webdav', { url: form.url.value, user: form.user.value, password: form.password.value });
      toast('Nuage connecté ✅ — envoi de la première copie…');
      await api.post('/admin/cloud/run').then(() => toast('Première copie envoyée ☁️ Réimprimez la fiche de secours pour y noter l\'adresse du Nuage.')).catch((err) => toast(err.message, 'error'));
      renderCloudCard(box);
    } catch (err) {
      toast(err.message, 'error');
      btn.disabled = false;
      btn.textContent = '🔌 Tester et enregistrer';
    }
  };
  const off = $('#dav-off', box);
  if (off) off.onclick = async () => {
    if (!(await confirmBox('Ne plus envoyer de copie au Nuage ? Les copies déjà envoyées y restent.'))) return;
    await api.put('/admin/cloud/webdav', { url: '' });
    renderCloudCard(box);
  };
  const saveDir = async (dir) => {
    try {
      await api.put('/admin/cloud/folder', { dir });
      if (dir) {
        toast('Dossier enregistré — copie en cours…');
        await api.post('/admin/cloud/run').then(() => toast('Copie déposée dans le dossier ✅')).catch((err) => toast(err.message, 'error'));
      }
      renderCloudCard(box);
    } catch (err) { toast(err.message, 'error'); }
  };
  const choose = $('#dir-choose', box);
  if (choose) choose.onclick = async () => {
    const { dir } = await api.post('/app/choose-folder');
    if (dir) saveDir(dir);
  };
  const dirSave = $('#dir-save', box);
  if (dirSave) dirSave.onclick = () => saveDir($('#dir-input', box).value.trim());
  const dirOff = $('#dir-off', box);
  if (dirOff) dirOff.onclick = () => saveDir('');
  for (const r of $$('input[name=prune-mode]', box)) {
    r.onchange = async (e) => {
      e.stopPropagation();
      try {
        await api.put('/admin/cloud/prune-mode', { mode: r.value });
        toast(r.value === 'auto' ? 'Les anciennes copies seront supprimées à chaque envoi' : 'BCD vous demandera avant de supprimer');
        renderCloudCard(box);
      } catch (err) { toast(err.message, 'error'); }
    };
  }
  const pruneNow = $('#prune-now', box);
  if (pruneNow) pruneNow.onclick = () => askPrune({ count: st.prune_pending, keep_days: st.keep_days }, () => renderCloudCard(box));
  $('#cloud-keep', box).onchange = async (e) => {
    e.stopPropagation();
    try { await api.put('/admin/cloud/keep', { days: Number(e.target.value) }); toast(`Les copies des ${e.target.value} derniers jours seront gardées`); }
    catch (err) { toast(err.message, 'error'); }
  };
  const send = $('#send', box);
  if (send) send.onclick = async () => {
    send.disabled = true;
    send.textContent = '⏳ Envoi…';
    try { await api.post('/admin/cloud/run'); toast('Copie chiffrée envoyée ☁️'); } catch (err) { toast(err.message, 'error'); }
    renderCloudCard(box);
  };
  const copies = $('#copies', box);
  if (copies) copies.onclick = () => openRestoreWizard({ saved: st });
  $('#reprint', box).onclick = () => reprintDialog(st);
  $('#newkey', box).onclick = () => newPassphrase(box, st);
}

function newPassphrase(box, st) {
  const dlg = modal('🔑 Nouvelle phrase secrète', `<form id="np" class="grid">
      <p>Les prochaines copies utiliseront la nouvelle phrase. <b>Les copies déjà en ligne gardent l'ancienne</b> :
        gardez l'ancienne fiche de secours tant qu'elles existent (30 jours environ).</p>
      <label>Nouvelle phrase secrète <input name="p" autocomplete="off" class="mono" required minlength="12"></label>
      <div class="actions"><button type="button" class="btn" data-close>Annuler</button>
        <button class="btn btn-primary">🖨️ Imprimer la nouvelle fiche et enregistrer</button></div></form>`);
  api.get('/admin/cloud/suggest').then((r) => { $('#np input', dlg).value = r.passphrase; });
  $('#np', dlg).onsubmit = async (e) => {
    e.preventDefault();
    const p = e.target.p.value.trim();
    try {
      await api.put('/admin/cloud/passphrase', { passphrase: p });
      dlg.close();
      await printRescueSheet({ passphrase: p, webdav: st?.webdav, folder: st?.folder?.dir, keep: st?.keep_days });
      toast('Nouvelle phrase enregistrée 🔐');
      renderCloudCard(box);
    } catch (err) { toast(err.message, 'error'); }
  };
}

/* ---------- Anciennes copies en ligne ---------- */

/** Fenêtre : supprimer les anciennes copies en ligne ? (les jours récents et une copie toutes les deux semaines restent) */
export function askPrune({ count, keep_days: keep }, onDone = () => {}) {
  const many = count > 1;
  const dlg = modal('🧹 Anciennes copies en ligne', `<div class="grid">
      <p style="margin:0"><b>${count} ancienne${many ? 's' : ''} copie${many ? 's' : ''}</b> de la BCD
        ${many ? 'peuvent' : 'peut'} être supprimée${many ? 's' : ''} pour libérer de la place.</p>
      <p style="margin:0">BCD garde quoi qu'il arrive :</p>
      <ul style="margin:0">
        <li>une copie par jour pour les <b>${keep} derniers jours d'utilisation</b> ;</li>
        <li>une copie <b>toutes les deux semaines sur les 6 derniers mois</b>, au cas où une erreur serait remarquée tard.</li>
      </ul>
      <label class="check"><input type="checkbox" id="prune-auto"><span>Ne plus me demander : supprimer automatiquement à chaque envoi</span></label>
      <div class="actions"><button class="btn" id="prune-later">Plus tard</button>
        <button class="btn btn-danger" id="prune-go">🗑️ Supprimer ${many ? `les ${count} anciennes copies` : 'l’ancienne copie'}</button></div></div>`);
  $('#prune-later', dlg).onclick = async () => {
    await api.post('/admin/cloud/prune/later').catch(() => {});
    dlg.close();
    toast('D’accord, BCD redemandera dans une semaine');
    onDone();
  };
  $('#prune-go', dlg).onclick = async (e) => {
    e.target.disabled = true;
    e.target.textContent = '⏳ Suppression…';
    try {
      const r = await api.post('/admin/cloud/prune', { auto: $('#prune-auto', dlg).checked });
      dlg.close();
      const m = r.deleted > 1;
      toast(`${r.deleted} ancienne${m ? 's' : ''} copie${m ? 's' : ''} supprimée${m ? 's' : ''} 🧹`);
      onDone();
    } catch (err) {
      toast(err.message, 'error');
      e.target.disabled = false;
    }
  };
  return dlg;
}

/* ---------- Assistant de restauration ---------- */

/**
 * `saved` : statut de la sauvegarde en ligne déjà configurée (Paramètres) ;
 * `fresh` : ordinateur neuf (écran de bienvenue), rien n'est configuré.
 */
export function openRestoreWizard({ saved = null, fresh = false } = {}) {
  const dlg = modal(fresh ? '♻️ Récupérer une BCD sauvegardée' : '📋 Copies en ligne', '<div id="wz"></div>', { wide: true });
  const wz = $('#wz', dlg);
  let source = saved?.webdav ? 'webdav' : saved?.folder ? 'folder' : 'webdav';
  let access; // accès saisi (ordinateur neuf)

  const pickSource = () => {
    const tabs = `<div class="tabs">${[['webdav', '☁️ Nuage'], ['folder', '📁 Dossier'], ['file', '📄 Fichier']]
      .filter(([k]) => !saved || k === 'file' || saved[k])
      .map(([k, l]) => `<button type="button" class="tab ${k === source ? 'active' : ''}" data-src="${k}">${l}</button>`).join('')}</div>`;
    let body = '';
    if (source === 'webdav' && !saved?.webdav) {
      body = `<form id="acc" class="grid">
        <label>Adresse WebDAV du Nuage <input name="url" required placeholder="https://nuage03.apps.education.fr/remote.php/dav/files/…"></label>
        <div class="grid grid-2"><label>Identifiant <input name="user" required autocomplete="off"></label>
          <label>Mot de passe d'application <input name="password" type="password" required autocomplete="off"></label></div>
        ${HELP}
        <div class="actions"><button class="btn btn-primary">Voir les copies</button></div></form>`;
    } else if (source === 'folder' && !saved?.folder) {
      body = `<p>Choisissez le dossier synchronisé qui contient les fichiers <code>bcd-enligne_….bcdx</code>.</p>
        <div class="row"><input id="fdir" placeholder="Chemin du dossier" style="flex:1"><button class="btn" id="fpick">📁 Parcourir…</button>
        <button class="btn btn-primary" id="fgo">Voir les copies</button></div>`;
    } else if (source === 'file') {
      body = `<form id="ff" class="grid">
        <p>Un fichier <code>.bcdx</code> (copie chiffrée, téléchargée depuis le Nuage ou trouvée sur une clé USB)
          ou <code>.bcdl</code> (sauvegarde de cet ordinateur ou d'une clé USB ; les anciennes <code>.sqlite</code> aussi).</p>
        <label>Fichier <input type="file" name="file" accept=".bcdl,.bcdx,.sqlite,.db" required></label>
        <label>Phrase secrète <span class="muted small">(fichier .bcdx)</span> <input name="p" autocomplete="off" class="mono"></label>
        <div class="actions"><button class="btn btn-danger">↩️ Restaurer ce fichier</button></div></form>`;
    }
    wz.innerHTML = tabs + body + '<div id="wz-list"></div>';
    for (const t of $$('[data-src]', wz)) t.onclick = () => { source = t.dataset.src; access = undefined; pickSource(); };
    const acc = $('#acc', wz);
    if (acc) acc.onsubmit = (e) => {
      e.preventDefault();
      access = { url: acc.url.value, user: acc.user.value, password: acc.password.value };
      showList();
    };
    const fpick = $('#fpick', wz);
    if (fpick) fpick.onclick = async () => {
      try { const { dir } = await api.post('/app/choose-folder'); if (dir) $('#fdir', wz).value = dir; } catch (err) { toast(err.message, 'error'); }
    };
    const fgo = $('#fgo', wz);
    if (fgo) fgo.onclick = () => { access = { dir: $('#fdir', wz).value.trim() }; showList(); };
    const ff = $('#ff', wz);
    if (ff) ff.onsubmit = async (e) => {
      e.preventDefault();
      const file = ff.file.files[0];
      if (!file || !(await confirmBox(`Restaurer « ${file.name} » ? ${fresh ? '' : WARN}`, { danger: true, ok: 'Restaurer' }))) return;
      const enc = file.name.toLowerCase().endsWith('.bcdx');
      try {
        const res = await fetch(enc ? '/api/admin/cloud/restore-file' : '/api/admin/restore', {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream', ...(enc ? { 'X-Bcd-Passphrase': encodeURIComponent(ff.p.value) } : {}) },
          body: file,
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        done(data);
      } catch (err) { toast(err.message, 'error'); }
    };
    if ((source === 'webdav' && saved?.webdav) || (source === 'folder' && saved?.folder)) showList();
  };

  const showList = async () => {
    const box = $('#wz-list', wz);
    box.innerHTML = '<p class="muted">⏳ Recherche des copies…</p>';
    let items;
    try {
      ({ items } = await api.post('/admin/cloud/list', { source, access }));
    } catch (err) {
      box.innerHTML = `<p class="badge badge-late">${esc(err.message)}</p>`;
      return;
    }
    if (!items.length) { box.innerHTML = '<p class="muted">Aucune copie BCD trouvée ici.</p>'; return; }
    box.innerHTML = `${fresh || !saved ? `<label>Phrase secrète (fiche de secours)
        <input id="wz-p" autocomplete="off" class="mono"></label>` : `<details class="small"><summary>Copie faite avec une ancienne phrase ?</summary>
        <label>Phrase secrète <input id="wz-p" autocomplete="off" class="mono"></label></details>`}
      <div class="table-wrap"><table data-no-tools><thead><tr><th>Copie</th><th class="num">Taille</th><th></th></tr></thead>
      <tbody>${items.map((it, i) => `<tr><td>${it.date ? when(it.date) : esc(it.name)}${i === 0 ? ' <span class="badge badge-ok">la plus récente</span>' : ''}</td>
        <td class="num">${mo(it.size)}</td>
        <td class="num"><div class="row-actions"><button class="btn btn-sm wz-check" data-name="${esc(it.name)}">🔍 Vérifier</button>
          <button class="btn btn-sm wz-restore" data-name="${esc(it.name)}">↩️ Restaurer</button></div></td></tr>`).join('')}</tbody></table></div>`;
    const pass = () => $('#wz-p', box)?.value || undefined;
    for (const b of $$('.wz-check', box)) {
      b.onclick = async () => {
        b.disabled = true;
        try {
          const r = await api.post('/admin/cloud/check', { source, name: b.dataset.name, passphrase: pass(), access });
          toast(r.ok ? `✅ Copie lisible et intacte : ${r.contents.documents} livres, ${r.contents.students} élèves, ${r.contents.active_loans} prêts en cours`
            : `❌ ${r.error}`, r.ok ? 'ok' : 'error');
        } catch (err) { toast(err.message, 'error'); }
        b.disabled = false;
      };
    }
    for (const b of $$('.wz-restore', box)) {
      b.onclick = async () => {
        if (!fresh && !(await confirmBox(`Restaurer la copie du ${b.closest('tr').cells[0].textContent} ? ${WARN}`, { danger: true, ok: 'Restaurer' }))) return;
        b.disabled = true;
        b.textContent = '⏳ Restauration…';
        try { done(await api.post('/admin/cloud/restore', { source, name: b.dataset.name, passphrase: pass(), access })); }
        catch (err) { toast(err.message, 'error'); b.disabled = false; b.textContent = '↩️ Restaurer'; }
      };
    }
  };

  const done = (r) => {
    dlg.close();
    alert(`Restauration terminée : ${r.documents} documents, ${r.users} usagers.\nConnectez-vous avec les comptes de la BCD sauvegardée.`);
    location.hash = '#/connexion';
    location.reload();
  };

  pickSource();
  return dlg;
}
