/**
 * Lanceur « BCD dans le navigateur » de la version zip : un fichier .cmd à côté de BCD.exe.
 * Jusqu'à la 1.10.4, c'était un .vbs : les PC de mairie bloquent souvent les scripts VBScript (recommandation de
 * l'ANSSI), et Microsoft retire VBScript de Windows. Un .cmd est rarement bloqué ; une fenêtre noire s'affiche
 * une fraction de seconde, le temps de lancer BCD.
 * Texte en ASCII (cmd.exe lit les fichiers dans l'ancienne page de code de Windows) et fins de ligne Windows.
 */
import fs from 'node:fs';
import path from 'node:path';

export const LAUNCHER_NAME = 'BCD dans le navigateur.cmd';
const OLD_LAUNCHER = 'BCD dans le navigateur.vbs';

export const LAUNCHER_TEXT = [
  '@echo off',
  'rem BCD dans le navigateur : lance BCD sans fenetre et l\'ouvre dans le navigateur habituel (Edge, Firefox...).',
  'rem Pour l\'arreter : bouton "Fermer BCD" dans la page, ou icone BCD pres de l\'horloge.',
  'start "" "%~dp0BCD.exe" --navigateur',
  '',
].join('\r\n');

/**
 * Version zip mise à jour par la mise à jour légère (seule la partie « application » change) : on pose le nouveau
 * lanceur à côté de BCD.exe et on retire l'ancien .vbs. Sans effet si le dossier est en lecture seule.
 */
export function ensureBrowserLauncher(dir) {
  const result = { created: false, removed: false };
  try {
    const file = path.join(dir, LAUNCHER_NAME);
    if (!fs.existsSync(file)) { fs.writeFileSync(file, LAUNCHER_TEXT, 'ascii'); result.created = true; }
    const old = path.join(dir, OLD_LAUNCHER);
    if (fs.existsSync(old)) { fs.rmSync(old, { force: true }); result.removed = true; }
  } catch { /* dossier protégé : le raccourci reste tel quel */ }
  return result;
}
