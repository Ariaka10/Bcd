/**
 * Fabrique docs/BCD-RGPD.pdf à partir de rgpd.html (fiche de registre, inventaire des données, conservation…).
 *   node docs/rgpd/build.mjs
 */
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '..', 'BCD-RGPD.pdf');

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto('file://' + path.join(HERE, 'rgpd.html'));
  await page.pdf({
    path: OUT,
    format: 'A4',
    printBackground: true,
    displayHeaderFooter: true,
    headerTemplate: '<span></span>',
    footerTemplate: `<div style="width:100%;font-size:8px;color:#888;padding:0 14mm;display:flex;justify-content:space-between;font-family:Arial">
      <span>BCD · protection des données personnelles</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
    margin: { top: '14mm', bottom: '16mm', left: '0', right: '0' },
  });
  console.log('PDF :', OUT);
} finally {
  await browser.close();
}
