/**
 * Documents livrés avec BCD (guide, dossier RGPD, licence), copiés dans Documents\BCD\Documentation pour être ouverts
 * dans le lecteur PDF ou le traitement de texte de l'ordinateur.
 * - PDF et licence : remplacés à chaque nouvelle version (on ne les modifie pas).
 * - Dossier RGPD en Word : copié seulement s'il n'existe pas. C'est le document de l'école, BCD n'y touche plus jamais.
 */
import fs from 'node:fs';
import path from 'node:path';
import { HttpError } from './util.js';

export const DOCS = [
  { id: 'guide', src: 'docs/Guide-BCD.pdf', file: 'Guide d\'utilisation de BCD.pdf', type: 'application/pdf', replace: true },
  { id: 'nuage', src: 'docs/Guide-Nuage-BCD.pdf', file: 'Guide du Nuage (sauvegarde en ligne).pdf', type: 'application/pdf', replace: true },
  { id: 'rgpd', src: 'docs/BCD-RGPD.pdf', file: 'Protection des données - BCD.pdf', type: 'application/pdf', replace: true },
  { id: 'rgpd-word', src: 'docs/BCD-RGPD.docx', file: 'Protection des données - BCD (à compléter).docx',
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', replace: false },
  { id: 'licence', src: 'LICENSE', file: 'Licence EUPL 1.2.txt', type: 'text/plain; charset=utf-8', replace: true },
];

const same = (a, b) => {
  try {
    return fs.statSync(a).size === fs.statSync(b).size && fs.readFileSync(a).equals(fs.readFileSync(b));
  } catch {
    return false;
  }
};

/** Copie les documents dans le dossier Documentation (au démarrage). Renvoie la liste des fichiers écrits. */
export function installDocs(sourceDir, targetDir) {
  fs.mkdirSync(targetDir, { recursive: true });
  const written = [];
  for (const d of DOCS) {
    const src = path.join(sourceDir, d.src);
    const dest = path.join(targetDir, d.file);
    if (!fs.existsSync(src)) continue;
    if (fs.existsSync(dest) && (!d.replace || same(src, dest))) continue;
    // Lecture puis écriture (et non copyFile) : la source peut être dans l'archive de l'application.
    fs.writeFileSync(dest + '.part', fs.readFileSync(src));
    fs.renameSync(dest + '.part', dest);
    written.push(d.file);
  }
  return written;
}

export function createDocs({ sourceDir, targetDir = null, open = null }) {
  const byId = (id) => DOCS.find((d) => d.id === id) ?? (() => { throw new HttpError(404, 'Document inconnu'); })();
  /** Fichier à ouvrir : la copie du dossier Documentation, sinon celui livré avec BCD. */
  const fileOf = (d) => {
    const copy = targetDir && path.join(targetDir, d.file);
    if (copy && fs.existsSync(copy)) return copy;
    const src = path.join(sourceDir, d.src);
    if (fs.existsSync(src)) return src;
    throw new HttpError(404, `Document introuvable : ${d.file}`);
  };
  return {
    status() {
      return {
        folder: targetDir,
        can_open: Boolean(open),
        items: DOCS.map((d) => {
          const copy = targetDir && path.join(targetDir, d.file);
          const src = path.join(sourceDir, d.src);
          return {
            id: d.id,
            file: d.file,
            available: fs.existsSync(src) || Boolean(copy && fs.existsSync(copy)),
            // Le dossier RGPD en Word a-t-il été complété par l'école ?
            edited: Boolean(!d.replace && copy && fs.existsSync(copy) && fs.existsSync(src) && !same(src, copy)),
          };
        }),
      };
    },
    async open(id) {
      if (!open) throw new HttpError(400, 'Disponible seulement dans l\'application Windows');
      const err = await open(id === 'folder' ? (fs.mkdirSync(targetDir, { recursive: true }), targetDir) : fileOf(byId(id)));
      if (err) throw new HttpError(400, `Windows n'a pas pu l'ouvrir : ${err}`);
      return { ok: true };
    },
    /** Nouvelle copie vierge du dossier RGPD en Word, à côté de celui de l'école (qui n'est jamais écrasé). */
    async blank() {
      if (!targetDir) throw new HttpError(400, 'Disponible seulement dans l\'application Windows');
      const d = byId('rgpd-word');
      fs.mkdirSync(targetDir, { recursive: true });
      let name = 'Protection des données - BCD (modèle vierge).docx';
      for (let i = 2; fs.existsSync(path.join(targetDir, name)); i++) name = `Protection des données - BCD (modèle vierge ${i}).docx`;
      fs.writeFileSync(path.join(targetDir, name), fs.readFileSync(path.join(sourceDir, d.src)));
      if (open) await open(path.join(targetDir, name));
      return { file: name };
    },
    /** Téléchargement (version web, ou si Windows ne sait pas ouvrir le fichier). */
    send(id, res) {
      const d = byId(id);
      const file = fileOf(d);
      const data = fs.readFileSync(file);
      res.writeHead(200, {
        'Content-Type': d.type,
        'Content-Length': data.length,
        'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(d.file)}`,
      });
      res.end(data);
    },
  };
}
