/** Aide et documents : guide d'utilisation, dossier RGPD, licence (ouverts dans les logiciels de l'ordinateur). */
import { catalog, admin } from '../guards.js';

export default function (r, { docs }) {
  // Tous les adultes (le guide sert à chacun) ; le dossier RGPD et la licence sont dans Paramètres, pour l'administrateur.
  r.get('/api/docs', catalog, () => docs.status());
  r.post('/api/docs/:id/open', catalog, ({ params }) => docs.open(params.id));
  r.post('/api/docs/rgpd-word/blank', admin, () => docs.blank());
  r.get('/api/docs/:id/file', catalog, ({ params, res }) => docs.send(params.id, res));
}
