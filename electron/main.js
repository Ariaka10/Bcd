/**
 * Application de bureau (Windows) : démarre le serveur BCD en interne, uniquement accessible
 * depuis cet ordinateur, et l'affiche dans une fenêtre. Aucune installation de Node.js nécessaire.
 */
import { app, BrowserWindow, Menu, shell, net, dialog, Tray, nativeImage } from 'electron';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from '../server/db.js';
import { createApp } from '../server/app.js';
import { IN_PROGRESS, autoBackup, copyToExtraDir, startPeriodicBackups, packFile, organizeBackups, kindDir, datedName, pruneDir } from '../server/backup.js';
import { setFetch } from '../server/notice.js';
import { createUsbWatcher } from '../server/usb.js';
import { listDrives } from './drives.js';
import { createSecretStore } from './secrets.js';
import { installDocs } from '../server/documentation.js';
import { DatabaseSync } from 'node:sqlite';
import { checkForUpdate, updateInfo, installUpdate, updateProgress } from './updater.js';
import { ensureBrowserLauncher } from './browser-launcher.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const SMOKE_TEST = process.env.BCD_SMOKE_TEST; // chemin d'un fichier de résultat : test automatique
// « BCD dans le navigateur » (BCD.exe --navigateur) : pas de fenêtre ; BCD s'ouvre dans Edge, Firefox… Une icône près
// de l'horloge montre qu'elle tourne ; on l'arrête avec « Fermer BCD » (dans la page ou depuis l'icône).
const BROWSER = process.argv.includes('--navigateur') || process.env.BCD_NAVIGATEUR === '1';

// Sans accélération graphique : 60 à 80 Mo de mémoire en moins (pas de processus GPU complet), et pas de fenêtre
// noire avec les pilotes graphiques anciens des PC d'école. L'interface de BCD n'a pas d'animation lourde.
// BCD_GPU=1 la réactive.
if (process.env.BCD_GPU !== '1') app.disableHardwareAcceleration();

let db;
let server;
let usb;
let win;
let dataDir;
let backupDir;
let backedUpOnQuit = false;
let kiosk = false; // libre-service en cours : fenêtre verrouillée
// Outils de développement : seulement en développement (npm run app), jamais dans l'installateur ni dans le zip.
// BCD_DEVTOOLS=1 les rouvre pour un dépannage.
const DEVTOOLS = !app.isPackaged || process.env.BCD_DEVTOOLS === '1';
let cloud; // sauvegarde en ligne chiffrée
let cloudBaseline = 0; // modifications de la base au dernier envoi
let cloudDoneOnClose = false;
let origin; // adresse locale de BCD (http://127.0.0.1:port)
let tray; // mode navigateur : icône près de l'horloge
let quitting = false;

if (!app.requestSingleInstanceLock()) {
  // Déjà ouverte : on remet simplement la fenêtre existante au premier plan.
  app.quit();
} else {
  app.on('second-instance', () => {
    if (BROWSER) { if (origin) shell.openExternal(origin); return; }
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.whenReady().then(start).catch(fatal);
}

function fatal(err) {
  console.error(err);
  if (SMOKE_TEST) fs.writeFileSync(SMOKE_TEST, 'ECHEC ' + (err?.stack ?? err));
  else dialog.showErrorBox('BCD — erreur au démarrage', String(err?.message ?? err));
  app.exit(1);
}

const changes = () => db.prepare('SELECT total_changes() AS n').get().n;

/** Faut-il envoyer une copie en ligne en fermant ? Seulement si elle est configurée et que la base a changé. */
function cloudNeeded() {
  try {
    const st = cloud?.status();
    return Boolean(st?.enabled && st.key_ok && hasData() && changes() !== cloudBaseline);
  } catch {
    return false;
  }
}

/** Envoi à la fermeture, avec un message dans la fenêtre pendant l'envoi. */
async function sendOnClose() {
  try {
    await win?.webContents.executeJavaScript(`(() => {
      const d = document.createElement('div');
      d.className = 'closing-overlay';
      d.innerHTML = '<div class="card"><div style="font-size:2.5rem">☁️</div><h2>Sauvegarde en ligne…</h2>'
        + '<p class="muted">Envoi d\\'une copie chiffrée. L\\'application se ferme toute seule ensuite.</p></div>';
      document.body.append(d);
    })()`).catch(() => {});
    await Promise.race([cloud.run(), new Promise((r) => setTimeout(r, 120000))]);
    cloudBaseline = changes();
  } catch (e) {
    console.error('Sauvegarde en ligne à la fermeture :', e);
  }
}

function hasData() {
  return db.prepare('SELECT (SELECT COUNT(*) FROM documents) + (SELECT COUNT(*) FROM users) AS n').get().n > 0;
}

function backup(reason) {
  try {
    if (db && hasData()) autoBackup(db, backupDir, { keep: 15 });
  } catch (e) {
    console.error(`Sauvegarde (${reason}) impossible :`, e);
  }
}

async function start() {
  dataDir = process.env.BCD_DATA_DIR ?? path.join(app.getPath('documents'), 'BCD');
  backupDir = path.join(dataDir, 'Sauvegardes');
  fs.mkdirSync(backupDir, { recursive: true });
  // Sauvegardes rangées par type dans des sous-dossiers (celles d'avant la 1.9.3 y sont déplacées une fois)
  try {
    organizeBackups(backupDir);
  } catch (e) {
    console.error('Rangement des sauvegardes :', e);
  }
  const dbFile = path.join(dataDir, 'bcd.sqlite');
  backupBeforeUpgrade(dbFile);
  db = openDb(dbFile);
  // Personne n'est connecté à l'ouverture : chacun choisit sa carte (fermeture brutale, coupure de courant…).
  logoutEveryone();

  setFetch((url, opts) => net.fetch(url, opts));
  // Clés USB : repérées dès qu'elles sont branchées (sauvegarde proposée, ou faite si la clé est mémorisée).
  usb = createUsbWatcher(db, { listDrives, backupDir, onError: (e) => console.error('Clés USB :', e) }).start();
  // Guide, dossier RGPD et licence : copiés dans Documents\BCD\Documentation (le Word de l'école n'est jamais remplacé)
  // Version zip passée par la mise à jour légère : lanceur « BCD dans le navigateur » en .cmd au lieu de l'ancien .vbs.
  if (app.isPackaged && process.platform === 'win32') ensureBrowserLauncher(path.dirname(process.execPath));
  const docsDir = path.join(dataDir, 'Documentation');
  try {
    installDocs(app.getAppPath(), docsDir);
  } catch (e) {
    console.error('Documentation :', e);
  }
  const handler = createApp(db, {
    docs: { sourceDir: app.getAppPath(), targetDir: docsDir, open: (p) => shell.openPath(p) },
    usb,
    secrets: createSecretStore(path.join(dataDir, 'coffre.bin')),
    cloudFetch: (url, opts) => net.fetch(url, opts),
    backupDir,
    autoCovers: true,
    appInfo: updateInfo,
    installUpdate,
    updateProgress,
    checkUpdate: checkForUpdate,
    onKiosk: (on, { quit } = {}) => setKioskWindow(on, quit),
    browserMode: BROWSER,
    quitApp: BROWSER ? quitFromBrowser : undefined,
    chooseFolder: async () => {
      const opts = {
        title: 'Choisir le dossier de sauvegarde (clé USB…)',
        properties: ['openDirectory', 'createDirectory'],
      };
      const r = await (win ? dialog.showOpenDialog(win, opts) : dialog.showOpenDialog(opts));
      return r.canceled ? null : r.filePaths[0];
    },
  });
  cloud = handler.cloud;
  server = http.createServer(handler);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve); // 127.0.0.1 : inaccessible depuis le réseau
  });
  origin = `http://127.0.0.1:${server.address().port}`;

  if (BROWSER) {
    createTray();
    if (SMOKE_TEST) return smokeTestBrowser();
    await shell.openExternal(origin);
  } else {
    await openWindow();
    if (SMOKE_TEST) return smokeTest(origin);
  }

  // Sauvegarde en ligne : une fois par jour si l'application reste ouverte (et à la fermeture, plus haut).
  cloudBaseline = changes();
  cloud.startSchedule({ onError: (e) => console.error('Sauvegarde en ligne :', e) });

  // Sauvegarde toutes les 30 minutes pendant l'utilisation (s'il y a eu des changements).
  // Chaque sauvegarde des 30 minutes est aussi copiée hors du PC : clés mémorisées branchées et dossier choisi
  // (clé USB…), sans message à l'écran. On ne perd jamais plus d'une demi-heure de travail, même si le disque lâche.
  startPeriodicBackups(db, backupDir, { minutes: Number(process.env.BCD_BACKUP_MINUTES) || 30, onBackup: copyOffComputer });

  // Nouvelle version ? Vérification au démarrage puis une fois par jour.
  setTimeout(checkForUpdate, 5000);
  setInterval(checkForUpdate, 24 * 3600 * 1000);
}

/** Copie de la sauvegarde des 30 minutes sur la clé : dossier choisi s'il est accessible, puis clés mémorisées. */
function copyOffComputer() {
  try {
    const dir = db.prepare(`SELECT value FROM settings WHERE key = 'extra_backup_dir'`).get()?.value;
    if (dir && hasData()) copyToExtraDir(db, dir, { backupDir, suffix: IN_PROGRESS }); // lettre changée : retrouvée
  } catch (e) {
    console.error('Copie des 30 minutes dans le dossier choisi :', e);
  }
  try {
    if (hasData()) usb?.copyToRemembered('périodique', { quiet: true, suffix: IN_PROGRESS });
  } catch (e) {
    console.error('Copie des 30 minutes sur la clé :', e);
  }
}

/** Fenêtre habituelle de BCD. */
async function openWindow() {
  buildMenu();
  win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 800,
    minHeight: 600,
    title: 'BCD',
    icon: path.join(here, '..', 'build', 'icon.png'),
    backgroundColor: '#f6f4ef',
    autoHideMenuBar: true,
    show: !SMOKE_TEST,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true, devTools: DEVTOOLS },
  });
  win.maximize();

  // Liens externes (notice BnF…) : navigateur habituel ; la fenêtre reste sur l'application.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url) && !url.startsWith(origin)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(origin)) {
      e.preventDefault();
      if (/^https?:/.test(url)) shell.openExternal(url);
    }
  });
  win.on('closed', () => { win = null; });
  // Fermeture : copie en ligne chiffrée s'il y a eu des changements, avant de quitter (2 minutes au plus).
  win.on('close', (e) => {
    // Libre-service : on ne ferme pas sans un adulte (prénom demandé à l'écran).
    if (kiosk) {
      e.preventDefault();
      askAdult('quit');
      return;
    }
    if (cloudDoneOnClose || SMOKE_TEST || !cloudNeeded()) return;
    e.preventDefault();
    cloudDoneOnClose = true;
    sendOnClose().finally(() => win?.close());
  });

  // Libre-service : raccourcis coupés (outils de développement, actualisation forcée, plein écran…).
  win.webContents.on('before-input-event', (e, input) => {
    if (!kiosk || input.type !== 'keyDown') return;
    const k = input.key.toLowerCase();
    const ctrl = input.control || input.meta;
    if (k === 'f12' || k === 'f11' || k === 'alt' || (ctrl && input.shift && ['i', 'j', 'c'].includes(k))
      || (ctrl && ['r', 'w', 'q', 'o', 'n', '+', '-', '=', '0'].includes(k))) e.preventDefault();
  });
  // Touche Windows, Alt+Tab… : la fenêtre revient aussitôt devant et demande le prénom d'un adulte.
  win.on('blur', () => {
    if (!kiosk) return;
    setTimeout(() => {
      if (!kiosk || !win || win.isDestroyed()) return;
      win.show();
      win.moveTop();
      win.focus();
      askAdult('leave');
    }, 150);
  });

  // Le tout premier chargement peut échouer si l'ordinateur est encore occupé au démarrage : on réessaie.
  for (let attempt = 1; ; attempt++) {
    try {
      await win.loadURL(origin + '/');
      break;
    } catch (e) {
      if (attempt >= 4) throw e;
      await new Promise((r) => setTimeout(r, 700 * attempt));
    }
  }
}

/** Mode navigateur : icône près de l'horloge (BCD tourne), pour rouvrir l'onglet ou arrêter BCD. */
function createTray() {
  const icon = nativeImage.createFromPath(path.join(here, '..', 'build', 'icon.png')).resize({ width: 16, height: 16 });
  tray = new Tray(icon);
  tray.setToolTip('BCD — ouverte dans le navigateur');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Ouvrir BCD dans le navigateur', click: () => shell.openExternal(origin) },
    { label: 'Ouvrir le dossier des données', click: () => shell.openPath(dataDir) },
    { type: 'separator' },
    { label: 'Fermer BCD (avec sauvegarde)', click: () => quitFromBrowser() },
  ]));
  tray.on('click', () => shell.openExternal(origin));
}

/**
 * Mode navigateur : « Fermer BCD ». Comme à la fermeture de la fenêtre : copie en ligne s'il le faut (2 minutes
 * au plus), puis sauvegarde et copie sur la clé (before-quit). La page affiche aussitôt un message.
 */
function quitFromBrowser() {
  if (quitting) return { ok: true, cloud: false };
  quitting = true;
  const sendCloud = !SMOKE_TEST && cloudNeeded();
  setTimeout(async () => {
    if (sendCloud) {
      await Promise.race([cloud.run(), new Promise((r) => setTimeout(r, 120000))]).catch((e) => console.error('Sauvegarde en ligne à la fermeture :', e));
    }
    tray?.destroy();
    app.quit();
  }, 300);
  return { ok: true, cloud: sendCloud };
}

/**
 * Premier lancement d'une nouvelle version : copie de sécurité de la base avant sa mise à niveau.
 * (VACUUM INTO inclut aussi les dernières modifications pas encore écrites dans le fichier principal.)
 */
function backupBeforeUpgrade(dbFile) {
  const versionFile = path.join(dataDir, 'version.txt');
  const previous = fs.existsSync(versionFile) ? fs.readFileSync(versionFile, 'utf8').trim() : null;
  if (fs.existsSync(dbFile) && previous !== app.getVersion()) {
    const raw = new DatabaseSync(dbFile);
    try {
      const tmp = path.join(backupDir, `.avant-version-${Date.now()}.sqlite`);
      try {
        raw.prepare('VACUUM INTO ?').run(tmp);
        const target = kindDir(backupDir, 'bcd-avant-version');
        fs.mkdirSync(target, { recursive: true });
        packFile(tmp, path.join(target, datedName(new Date(), ` (avant la version ${app.getVersion()})`)));
        // Seules les 3 dernières sont gardées : de vieilles copies garderaient sinon pour toujours les élèves partis (RGPD).
        pruneDir(target, 3);
      } finally {
        fs.rmSync(tmp, { force: true });
      }
    } finally {
      raw.close();
    }
  }
  fs.writeFileSync(versionFile, app.getVersion());
}

/** Test automatique du mode navigateur : la page et l'API répondent, puis « Fermer BCD » arrête l'application. */
async function smokeTestBrowser() {
  try {
    const page = await net.fetch(origin + '/');
    const html = await page.text();
    const info = await (await net.fetch(origin + '/api/public/info')).json();
    if (!page.ok || !html.includes('<script') || info.browser_mode !== true) throw new Error('Page ou API incorrecte');
    const quit = await net.fetch(origin + '/api/app/quit', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: '{}',
    });
    if (!quit.ok) throw new Error(`Fermer BCD : erreur ${quit.status}`);
    fs.writeFileSync(SMOKE_TEST, `OK mode=navigateur needs_setup=${info.needs_setup} arch=${process.arch} electron=${process.versions.electron} data=${dataDir}`);
  } catch (e) {
    fatal(e);
  }
}

async function smokeTest(origin) {
  const info = await (await net.fetch(origin + '/api/public/info')).json();
  const title = await win.webContents.executeJavaScript('document.querySelector("h1")?.textContent ?? ""');
  fs.writeFileSync(SMOKE_TEST, `OK needs_setup=${info.needs_setup} h1=${title} arch=${process.arch} electron=${process.versions.electron} data=${dataDir}`);
  app.quit();
}

function buildMenu() {
  const template = [
    {
      label: 'Fichier',
      submenu: [
        { label: 'Ouvrir le dossier des données', click: () => shell.openPath(dataDir) },
        { label: 'Ouvrir le dossier des sauvegardes', click: () => shell.openPath(backupDir) },
        { label: 'Ouvrir le dossier de la documentation', click: () => shell.openPath(path.join(dataDir, 'Documentation')) },
        { type: 'separator' },
        { label: 'Imprimer…', accelerator: 'CmdOrCtrl+P', click: () => win?.webContents.executeJavaScript('window.bcdPrint && window.bcdPrint()') },
        { type: 'separator' },
        { label: 'Quitter', role: 'quit' },
      ],
    },
    {
      label: 'Affichage',
      submenu: [
        { label: 'Actualiser', role: 'reload' },
        { type: 'separator' },
        { label: 'Zoom avant', role: 'zoomIn', accelerator: 'CmdOrCtrl+=' },
        { label: 'Zoom arrière', role: 'zoomOut' },
        { label: 'Taille normale', role: 'resetZoom' },
        { type: 'separator' },
        { label: 'Plein écran', role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Aide',
      submenu: [
        { label: 'Guide d\'utilisation', accelerator: 'F1', click: () => shell.openPath(path.join(dataDir, 'Documentation', 'Guide d\'utilisation de BCD.pdf')) },
        { label: 'Aide et documents…', click: () => win?.webContents.executeJavaScript("location.hash = '#/parametres?t=aide'") },
        { type: 'separator' },
        {
          label: 'À propos de BCD',
          click: () => dialog.showMessageBox(win, {
            title: 'À propos',
            message: `BCD — version ${app.getVersion()}`,
            detail: `Gestion de la bibliothèque de l'école.\n\nDonnées : ${dataDir}`,
          }),
        },
        ...(DEVTOOLS ? [{ label: 'Outils de développement', role: 'toggleDevTools', accelerator: 'F12' }] : []),
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.on('window-all-closed', () => app.quit());

/** Libre-service : fenêtre en plein écran, au premier plan, sans menu ; à la sortie, retour à la normale. */
function setKioskWindow(on, quit = false) {
  if (!win || win.isDestroyed()) return;
  if (on !== kiosk) {
    kiosk = on;
    win.setMenu(on ? null : Menu.getApplicationMenu());
    win.setAutoHideMenuBar(true);
    win.setAlwaysOnTop(on, 'screen-saver');
    win.setKiosk(on);
    if (on) win.webContents.closeDevTools();
  }
  if (!on && quit) {
    setTimeout(() => win?.close(), 100);
  }
}

/** Demande à la page d'afficher la fenêtre « prénom d'un adulte » (une seule à la fois). */
function askAdult(mode) {
  win?.webContents.executeJavaScript(`window.bcdKioskAsk && window.bcdKioskAsk(${JSON.stringify(mode)})`).catch(() => {});
}

/** Déconnecte tous les profils (les sessions ne survivent pas à la fermeture de l'application). */
function logoutEveryone() {
  try {
    db.exec('DELETE FROM sessions');
  } catch (e) {
    console.error('Déconnexion impossible :', e);
  }
}

app.on('before-quit', () => {
  if (backedUpOnQuit || !db) return;
  backedUpOnQuit = true;
  logoutEveryone();
  backup('fermeture');
  // Copie sur la clé USB (ou autre dossier choisi), si elle est branchée.
  try {
    const dir = db.prepare(`SELECT value FROM settings WHERE key = 'extra_backup_dir'`).get()?.value;
    if (dir && hasData()) copyToExtraDir(db, dir, { backupDir });
  } catch (e) {
    console.error('Copie sur la clé impossible :', e);
  }
  // Clés mémorisées encore branchées.
  try {
    usb?.stop();
    if (hasData()) usb?.copyOnQuit();
  } catch (e) {
    console.error('Copie sur les clés mémorisées impossible :', e);
  }
  server?.close();
  db.close();
});
