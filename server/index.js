import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.js';
import { createApp } from './app.js';
import { startPeriodicBackups } from './backup.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dbFile = process.env.BCD_DB ?? path.join(root, 'data', 'bcd.sqlite');
const port = Number(process.env.PORT ?? 3000);
// 127.0.0.1 : cet ordinateur seulement. HOST=0.0.0.0 pour l'ouvrir au réseau (à vos risques).
const host = process.env.HOST ?? '127.0.0.1';

const db = openDb(dbFile);
// Version serveur : sauvegardes périodiques à côté de la base (dossier « sauvegardes »).
startPeriodicBackups(db, path.join(path.dirname(dbFile), 'sauvegardes'));
const server = http.createServer(createApp(db, { autoCovers: true }));
server.listen(port, host, () => {
  console.log(`BCD prête sur http://localhost:${port}  (base : ${dbFile})`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    server.close();
    db.close();
    process.exit(0);
  });
}
