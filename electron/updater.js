/**
 * Mises à jour : on regarde la dernière version publiée sur GitHub.
 * - Application installée : téléchargement de l'installateur puis installation silencieuse et redémarrage.
 * - Version zip (sans installation) : seule la partie « application » est téléchargée (quelques Mo, fichier app.asar)
 *   si le moteur (Electron) n'a pas changé ; elle remplace l'ancienne à la fermeture, puis BCD se rouvre.
 *   Sinon : lien vers la page de téléchargement (zip complet).
 * La progression du téléchargement est consultable pendant l'opération (barre de progression dans l'appli).
 */
import { app, net } from 'electron';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { assetPatterns } from './release-assets.js';

export const REPO = 'Ariaka10/Bcd';
export const RELEASES_URL = `https://github.com/${REPO}/releases/latest`;
const UA = { 'User-Agent': 'BCD-application' };

const state = { update: null, error: null, checkedAt: null };
// Opération en cours : { phase: 'download' | 'restart' | 'error', received, total, mode, error }
let progress = null;

/** Installée par l'installateur (dans %LOCALAPPDATA%\Programs) ou lancée depuis un dossier dézippé ? */
export function isInstalled() {
  if (process.platform !== 'win32' || !process.env.LOCALAPPDATA) return false;
  const programs = path.join(process.env.LOCALAPPDATA, 'Programs').toLowerCase();
  return process.execPath.toLowerCase().startsWith(programs);
}

/** Compare deux versions « 1.10.2 » ; > 0 si a est plus récente. */
export function compareVersions(a, b) {
  const pa = String(a).replace(/^v/, '').split('.').map(Number);
  const pb = String(b).replace(/^v/, '').split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

/** Dossier « resources » de l'application (celui qui contient app.asar). */
const resourcesDir = () => path.dirname(app.getAppPath());

/** La version zip peut-elle se mettre à jour elle-même (dossier modifiable) ? */
function canPatchHere() {
  if (process.platform !== 'win32' || isInstalled() || !app.isPackaged) return false;
  try {
    fs.accessSync(resourcesDir(), fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

export async function checkForUpdate() {
  state.checkedAt = new Date().toISOString();
  try {
    const res = await net.fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', ...UA },
    });
    if (res.status === 404) throw new Error('aucune version publiée pour le moment');
    if (!res.ok) throw new Error(`GitHub : erreur ${res.status}`);
    const rel = await res.json();
    const version = String(rel.tag_name ?? '').replace(/^v/, '');
    state.error = null;
    if (!version || compareVersions(version, app.getVersion()) <= 0) {
      state.update = null;
      return null;
    }
    const asset = (re) => rel.assets?.find((a) => re.test(a.name));
    // Fichiers de la même architecture que ce BCD (64 bits, ou version de secours 32 bits).
    const names = assetPatterns();
    const installer = asset(names.installer);
    // Mise à jour légère de la version zip : fichier app.asar + description (version du moteur, empreinte).
    let patch = null;
    const asar = asset(names.asar);
    const manifest = asset(names.manifest);
    if (asar && manifest && canPatchHere()) {
      try {
        const m = await (await net.fetch(manifest.browser_download_url, { headers: UA })).json();
        if (m.electron === process.versions.electron && /^[0-9a-f]{64}$/.test(m.sha256)) {
          patch = { url: asar.browser_download_url, sha256: m.sha256, size: m.size ?? asar.size };
        }
      } catch {
        patch = null; // description illisible : on proposera le zip complet
      }
    }
    state.update = {
      version,
      url: rel.html_url ?? RELEASES_URL,
      installer_url: installer?.browser_download_url ?? null,
      patch,
      can_install: (Boolean(installer) && isInstalled()) || Boolean(patch),
      install_mode: isInstalled() ? 'installer' : patch ? 'patch' : null,
      download_size: isInstalled() ? installer?.size ?? null : patch?.size ?? null,
      notes: rel.body ?? '',
    };
    return state.update;
  } catch (e) {
    state.error = e.message;
    return null;
  }
}

export function updateInfo() {
  return {
    desktop: true,
    version: app.getVersion(),
    portable: !isInstalled(),
    bits32: process.arch === 'ia32',
    update: state.update,
    update_error: state.error,
    releases_url: RELEASES_URL,
  };
}

export const updateProgress = () => progress;

/** Téléchargement avec suivi de la progression. */
/**
 * Téléchargement écrit directement dans `file`, morceau par morceau (l'installateur fait près de 100 Mo :
 * il n'est jamais entièrement en mémoire). Renvoie la taille, l'empreinte SHA-256 et les premiers octets.
 */
async function download(url, file, expectedSize) {
  const res = await net.fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`Téléchargement impossible (erreur ${res.status})`);
  const total = Number(res.headers.get('content-length')) || expectedSize || 0;
  progress = { ...progress, phase: 'download', received: 0, total };
  const hash = crypto.createHash('sha256');
  let head = Buffer.alloc(0);
  let size = 0;
  const fd = fs.openSync(file, 'w');
  try {
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
      fs.writeSync(fd, chunk);
      hash.update(chunk);
      if (head.length < 2) head = Buffer.concat([head, chunk.subarray(0, 2)]);
      size += chunk.length;
      progress.received = size;
    }
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  return { size, sha256: hash.digest('hex'), head };
}

/**
 * Script lancé à la fermeture de la version zip : attend la fin de BCD, remplace app.asar par la nouvelle version
 * (en gardant l'ancienne en secours), rouvre BCD, puis s'efface.
 * « ping » sert de pause : « timeout » refuse de fonctionner sans fenêtre (entrée clavier absente).
 */
export function swapScript({ pid, resources, exe, launcher }) {
  const q = (p) => `"${p}"`;
  const wait = 'ping -n 2 127.0.0.1 >nul';
  return [
    '@echo off',
    'chcp 65001 >nul',
    ':attente',
    `tasklist /FI "PID eq ${pid}" 2>nul | find "${pid}" >nul && (${wait} & goto attente)`,
    wait,
    `copy /y ${q(path.join(resources, 'app.asar'))} ${q(path.join(resources, 'app-precedente.asar.bak'))} >nul`,
    `move /y ${q(path.join(resources, 'app-maj.bin'))} ${q(path.join(resources, 'app.asar'))} >nul`,
    `start "" ${q(exe)}`,
    launcher ? `del ${q(launcher)} >nul 2>nul` : '',
    // « exit 0 » : fin sans erreur, sinon le Terminal Windows garde la fenêtre ouverte.
    '(goto) 2>nul & del "%~f0" & exit 0',
    '',
  ].filter((l, i, a) => l || i === a.length - 1).join('\r\n');
}

/**
 * Lanceur invisible : Windows Script Host exécute le script sans ouvrir de fenêtre d'invite de commande
 * (0 = fenêtre cachée, False = ne pas attendre). Écrit en UTF-16 : wscript lit mal l'UTF-8 (noms accentués).
 * En VBScript, "" dans une chaîne donne un guillemet : la commande lancée est  cmd.exe /c "C:\...\script.cmd"
 */
export function hiddenLauncher(script) {
  const quoted = `""${script.replace(/"/g, '')}""`;
  const text = `CreateObject("WScript.Shell").Run "cmd.exe /c ${quoted}", 0, False\r\n`;
  return Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]);
}

/** Lance le script de remplacement sans fenêtre ; si Windows Script Host est désactivé, lancement classique. */
async function launchHidden(script, launcher) {
  const ok = await new Promise((resolve) => {
    const p = spawn('wscript.exe', ['//B', '//NoLogo', launcher], { detached: true, stdio: 'ignore', windowsHide: true });
    p.on('error', () => resolve(false));
    p.on('exit', (code) => resolve(code === 0));
    setTimeout(() => resolve(true), 10_000);
    p.unref();
  });
  if (!ok) spawn('cmd.exe', ['/c', script], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
}

/** Lance la mise à jour (en arrière-plan) ; la progression se suit avec updateProgress(). */
export function installUpdate() {
  const u = state.update;
  if (!u?.can_install) throw new Error('Installation automatique impossible pour cette version');
  if (progress?.phase === 'download' || progress?.phase === 'restart') return { ok: true, mode: progress.mode };
  const mode = u.install_mode;
  progress = { phase: 'download', received: 0, total: u.download_size ?? 0, mode, version: u.version };
  run(u, mode).catch((e) => { progress = { ...progress, phase: 'error', error: e.message }; });
  return { ok: true, mode };
}

async function run(u, mode) {
  if (mode === 'installer') {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bcd-maj-'));
    const file = path.join(dir, `Installer-${process.arch === 'ia32' ? '32bits-' : ''}BCD-${u.version}.exe`);
    const got = await download(u.installer_url, file, u.download_size);
    if (got.size < 1_000_000 || got.head.subarray(0, 2).toString('latin1') !== 'MZ') {
      fs.rmSync(dir, { recursive: true, force: true });
      throw new Error('Fichier téléchargé invalide');
    }
    progress = { ...progress, phase: 'restart' };
    // /S : installation silencieuse ; --force-run : relancer BCD une fois installé.
    spawn(file, ['/S', '--force-run'], { detached: true, stdio: 'ignore' }).unref();
    setTimeout(() => app.quit(), 2500);
    return;
  }
  // Version zip : seule la partie « application » change.
  const tmp = path.join(os.tmpdir(), `bcd-maj-${process.pid}.bin`);
  const got = await download(u.patch.url, tmp, u.patch.size);
  if (got.sha256 !== u.patch.sha256) {
    fs.rmSync(tmp, { force: true });
    throw new Error('Fichier téléchargé abîmé (empreinte différente) : réessayez');
  }
  const resources = resourcesDir();
  // Nom sans « .asar » : Electron traite ces fichiers à part.
  fs.copyFileSync(tmp, path.join(resources, 'app-maj.bin'));
  fs.rmSync(tmp, { force: true });
  const script = path.join(os.tmpdir(), `bcd-maj-${process.pid}.cmd`);
  const launcher = path.join(os.tmpdir(), `bcd-maj-${process.pid}.vbs`);
  fs.writeFileSync(script, swapScript({ pid: process.pid, resources, exe: process.execPath, launcher }), 'utf8');
  fs.writeFileSync(launcher, hiddenLauncher(script));
  progress = { ...progress, phase: 'restart' };
  // Sans fenêtre : un processus détaché ne peut pas être caché directement, d'où le passage par wscript.
  await launchHidden(script, launcher);
  setTimeout(() => app.quit(), 2500);
}
