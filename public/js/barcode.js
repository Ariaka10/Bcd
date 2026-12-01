/**
 * Codes-barres Code 128 (jeu B) en SVG, lisibles par toutes les douchettes :
 * numéros d'exemplaires sur les étiquettes, cartes de lecteur des élèves.
 * Aucune dépendance : le dessin est calculé ici, l'impression se fait depuis le navigateur.
 */

// Largeurs barre/espace/barre/espace/barre/espace de chaque symbole (valeurs 0 à 106 ; 106 = fin, 7 éléments).
export const PATTERNS = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];
const START_B = 104;
const STOP = 106;

/** Valeurs des symboles (départ, données, clé de contrôle, fin) pour un texte ASCII imprimable. */
export function code128Values(text) {
  const s = String(text);
  if (!s || /[^\x20-\x7e]/.test(s)) throw new Error('Code 128 : caractères ASCII imprimables seulement');
  const data = [...s].map((c) => c.charCodeAt(0) - 32);
  const check = data.reduce((sum, v, i) => sum + v * (i + 1), START_B) % 103;
  return [START_B, ...data, check, STOP];
}

/** Suite des largeurs (en modules), barres et espaces alternés, en commençant par une barre. */
export function code128Widths(text) {
  return code128Values(text).flatMap((v) => [...PATTERNS[v]].map(Number));
}

/**
 * SVG du code-barres. `module` : largeur d'un trait fin en millimètres (0,33 mm convient aux douchettes courantes).
 * Marges blanches de 10 modules de chaque côté, indispensables à la lecture.
 */
export function code128Svg(text, { module = 0.33, height = 10, label = false } = {}) {
  let widths;
  try { widths = code128Widths(text); } catch { return ''; } // caractère impossible à coder : pas de code-barres
  const quiet = 10;
  const total = widths.reduce((a, b) => a + b, 0) + 2 * quiet;
  let x = quiet;
  const bars = [];
  widths.forEach((w, i) => {
    if (i % 2 === 0) bars.push(`M${x} 0h${w}v${height / module}h-${w}z`);
    x += w;
  });
  const h = height / module;
  const textH = label ? 9 : 0;
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return `<svg class="barcode" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${h + textH}"
    width="${(total * module).toFixed(2)}mm" height="${(height + textH * module).toFixed(2)}mm" role="img" aria-label="Code-barres ${esc(text)}"
    shape-rendering="crispEdges"><rect width="${total}" height="${h + textH}" fill="#fff"/><path d="${bars.join('')}" fill="#000"/>
    ${label ? `<text x="${total / 2}" y="${h + textH - 1}" font-size="8" text-anchor="middle" font-family="monospace">${esc(text)}</text>` : ''}</svg>`;
}

/** Code d'une carte de lecteur élève : « E » + numéro sur 5 chiffres (E00042). */
export const cardCode = (userId) => 'E' + String(userId).padStart(5, '0');
