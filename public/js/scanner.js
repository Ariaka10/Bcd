/**
 * Douchette USB : elle « tape » le code très vite puis appuie sur Entrée, comme un clavier.
 * Quand aucune case de saisie n'a le curseur, la lecture est reconnue à sa vitesse (moins de 60 ms
 * entre deux caractères) et confiée à la page affichée (comptoir, ajout de livre, libre-service…).
 * Dans une case de saisie, rien ne change : le code s'écrit dedans, et Entrée valide.
 *
 * Douchette réglée en clavier américain sur un PC français : « & é " ' ( - è _ ç à » sont lus comme des chiffres.
 */

const AZERTY_DIGITS = { '&': '1', 'é': '2', '"': '3', "'": '4', '(': '5', '-': '6', 'è': '7', '_': '8', 'ç': '9', 'à': '0' };
const MAX_GAP = 60;

const handlers = [];
let fallback = null;
let buffer = '';
let last = 0;

/** Lecture traitée par la page affichée (la dernière inscrite). Renvoie la fonction de désinscription. */
export function onScan(fn) {
  handlers.push(fn);
  return () => { const i = handlers.indexOf(fn); if (i >= 0) handlers.splice(i, 1); };
}

/** Changement de page : les traitements de l'ancienne page sont oubliés. */
export function clearScanHandlers() { handlers.length = 0; }

/**
 * Code lu dans une case de saisie par une douchette en clavier américain : « &é" » → « 123 », « Eàààç& » → « E00091 ».
 * Un texte ordinaire est rendu tel quel.
 */
export function normalizeScanned(value) {
  const v = String(value ?? '').trim();
  const digits = (s) => [...s].map((c) => AZERTY_DIGITS[c] ?? c).join('');
  // Aucun vrai chiffre : c'est la rangée du haut tapée sans Maj (un ISBN avec tirets « 978-2-… » n'est pas touché).
  if (/^[&é"'(\-è_çà]{2,}$/.test(v)) return digits(v);
  if (/^E[&é"'(\-è_çà]{5}$/i.test(v)) return 'E' + digits(v.slice(1));
  return v;
}

/** Traitement par défaut quand la page n'en prévoit pas (ouvrir la fiche du livre ou de l'élève). */
export function setScanFallback(fn) { fallback = fn; }

/** Carte de lecteur élève : « E » + 5 chiffres (E00042). */
export const isCardCode = (code) => /^E\d{5}$/i.test(String(code).trim());
export const cardUserId = (code) => Number(String(code).trim().slice(1));

/** Caractère tapé, chiffres du clavier français ramenés à leur chiffre. */
export function scanChar(e) {
  if (/^(Digit|Numpad)\d$/.test(e.code ?? '')) return e.code.slice(-1);
  return AZERTY_DIGITS[e.key] ?? e.key;
}

const editable = (el) => el?.closest?.('input, textarea, select, [contenteditable="true"], dialog');

export function dispatchScan(code) {
  const fn = handlers[handlers.length - 1] ?? fallback;
  if (fn) fn(code);
}

export function installScanner(target = document) {
  target.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const now = performance.now();
    const gap = now - last;
    last = now;
    if (e.key === 'Enter' || e.key === 'Tab') {
      const code = buffer;
      buffer = '';
      if (code && gap < MAX_GAP && !editable(e.target)) {
        e.preventDefault();
        dispatchScan(code);
      }
      return;
    }
    if (e.key.length !== 1) return; // Maj, flèches…
    if (gap > MAX_GAP) buffer = '';
    buffer += scanChar(e);
  }, true);
}
