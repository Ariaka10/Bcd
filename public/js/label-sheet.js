/** Planches d'étiquettes A4 : formats courants et calculs (sans dépendance, testable). */

export const PAGE_W = 210;
export const PAGE_H = 297;

// Formats courants (mm) : colonnes, lignes, étiquette, marges haut / gauche, espaces entre colonnes / lignes.
export const PRESETS = {
  '3x8': { cols: 3, rows: 8, w: 70, h: 35, top: 8.5, left: 0, gapX: 0, gapY: 0 },
  '3x7': { cols: 3, rows: 7, w: 70, h: 42.3, top: 0.45, left: 0, gapX: 0, gapY: 0 },
  '2x7': { cols: 2, rows: 7, w: 99.1, h: 38.1, top: 15.15, left: 4.65, gapX: 2.5, gapY: 0 },
  '4x10': { cols: 4, rows: 10, w: 48.5, h: 25.4, top: 21.5, left: 8, gapX: 0, gapY: 0 },
  '5x13': { cols: 5, rows: 13, w: 38.1, h: 21.2, top: 10.7, left: 4.75, gapX: 2.5, gapY: 0 },
};
export const mm = (n) => String(Math.round(n * 10) / 10).replace('.', ',');

/** Dimensions réelles : « sans marge » = la feuille entière partagée en colonnes et lignes. */
export function geometry(f) {
  if (f.bleed) return { cols: f.cols, rows: f.rows, w: PAGE_W / f.cols, h: PAGE_H / f.rows, top: 0, left: 0, gapX: 0, gapY: 0, pad: 3 };
  return { cols: f.cols, rows: f.rows, w: f.w, h: f.h, top: f.top, left: f.left, gapX: f.gapX, gapY: f.gapY, pad: 1.5 };
}

/** La planche tient-elle sur une feuille A4 ? (message, ou null) */
export function overflow(g) {
  const right = g.left + g.cols * g.w + (g.cols - 1) * g.gapX;
  const bottom = g.top + g.rows * g.h + (g.rows - 1) * g.gapY;
  if (right > PAGE_W + 0.5) return `Trop large : ${mm(right)} mm pour une feuille de 210 mm`;
  if (bottom > PAGE_H + 0.5) return `Trop haut : ${mm(bottom)} mm pour une feuille de 297 mm`;
  return null;
}
