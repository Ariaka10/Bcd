import { createCoverService } from './covers.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Router, readJson, readRaw, parseCookies, sendJson, serveStatic } from './http.js';
import { HttpError } from './util.js';
import { SESSION_COOKIE } from './guards.js';
import authRoutes from './routes/auth.js';
import documentRoutes from './routes/documents.js';
import loanRoutes from './routes/loans.js';
import userRoutes from './routes/users.js';
import listRoutes from './routes/lists.js';
import adminRoutes from './routes/admin.js';
import themeRoutes from './routes/themes.js';
import selfServiceRoutes from './routes/selfservice.js';
import diplomaRoutes from './routes/diploma.js';
import labelRoutes from './routes/labels.js';
import cloudRoutes from './routes/cloud.js';
import { createCloudBackup } from './cloud-backup.js';
import docRoutes from './routes/docs.js';
import { createDocs } from './documentation.js';

const PUBLIC_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadUser(db, token) {
  if (!token) return null;
  const row = db.prepare(`
    SELECT u.id, u.role, u.username, u.first_name, u.last_name, u.class_id, u.avatar, c.name AS class_name
    FROM sessions s JOIN users u ON u.id = s.user_id LEFT JOIN classes c ON c.id = u.class_id
    WHERE s.token = ? AND s.expires_at > datetime('now') AND u.active = 1`).get(token);
  return row ?? null;
}

/**
 * Options : `lookupIsbn` (recherche de notices, remplaçable pour les tests),
 * `backupDir` (dossier des sauvegardes automatiques, version bureau),
 * `autoCovers` (cherche la couverture de chaque livre enregistré), `coverPauseMs` (pause entre deux livres),
 * `secrets` (coffre de la clé de sauvegarde et du mot de passe du Nuage), `cloudFetch` (fetch pour le Nuage),
 * `docs` ({ sourceDir, targetDir, open } : documents livrés avec BCD et leur copie dans Documents\\BCD\\Documentation).
 */
export function createApp(db, { lookupIsbn, lookupIssn, searchNotices, backupDir, appInfo, installUpdate, updateProgress, checkUpdate, chooseFolder, usb, autoCovers = false, coverPauseMs, secrets, cloudFetch, docs } = {}) {
  const router = new Router();
  const covers = createCoverService(db, { pauseMs: coverPauseMs ?? 1000 });
  const cloud = createCloudBackup(db, { secrets, fetchImpl: cloudFetch });
  const documentation = createDocs({ sourceDir: ROOT_DIR, ...docs });
  const deps = { docs: documentation, lookupIsbn, lookupIssn, searchNotices, backupDir, appInfo, installUpdate, updateProgress, checkUpdate, chooseFolder, usb, covers, autoCovers, cloud };
  authRoutes(router, deps);
  documentRoutes(router, deps);
  loanRoutes(router, deps);
  userRoutes(router, deps);
  listRoutes(router, deps);
  adminRoutes(router, deps);
  themeRoutes(router, deps);
  selfServiceRoutes(router, deps);
  diplomaRoutes(router, deps);
  labelRoutes(router, deps);
  cloudRoutes(router, deps);
  docRoutes(router, deps);

  handler.covers = covers; // accès pour les tests
  handler.cloud = cloud; // envoi à la fermeture et chaque jour (application Windows)
  return handler;

  async function handler(req, res) {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (!url.pathname.startsWith('/api/')) {
        if (req.method === 'GET' && serveStatic(PUBLIC_DIR, req, res, url.pathname)) return;
        throw new HttpError(404, 'Introuvable');
      }
      const match = router.match(req.method, url.pathname);
      if (!match) throw new HttpError(404, 'Route inconnue');

      const cookies = parseCookies(req.headers.cookie);
      const isRaw = req.headers['content-type'] === 'application/octet-stream';
      const ctx = {
        req, res, db,
        params: match.params,
        query: Object.fromEntries(url.searchParams),
        raw: isRaw ? await readRaw(req, 500 * 1024 * 1024) : null,
        body: ['POST', 'PUT'].includes(req.method) && !isRaw ? await readJson(req) : {},
        token: cookies[SESSION_COOKIE],
        user: loadUser(db, cookies[SESSION_COOKIE]),
      };
      let result;
      for (const h of match.handlers) result = await h(ctx);
      if (!res.headersSent) sendJson(res, 200, result ?? { ok: true });
    } catch (e) {
      const status = e.status ?? (/constraint/i.test(e.message) ? 409 : 500);
      if (status === 500) console.error(e);
      const body = { error: status === 500 ? 'Erreur interne' : e.message };
      if (e instanceof HttpError && e.code) body.code = e.code;
      if (!res.headersSent) sendJson(res, status, body);
    }
  }
}
