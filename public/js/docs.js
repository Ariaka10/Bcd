/**
 * Aide et documents : guide d'utilisation, guide du Nuage, dossier RGPD (PDF à lire, Word à compléter), licence et crédits.
 * Dans l'application Windows, « Ouvrir » lance le lecteur PDF ou le traitement de texte de l'ordinateur ;
 * en version web, le document s'ouvre dans un nouvel onglet.
 */
import { api } from './api.js';
import { esc, toast, $$ } from './ui.js';

const REPO = 'https://github.com/Ariaka10/Bcd';

function button(st, id, label, { primary = false } = {}) {
  const item = st.items.find((d) => d.id === id);
  if (!item?.available) return '';
  const cls = `btn${primary ? ' btn-primary' : ''}`;
  return st.can_open
    ? `<button class="${cls} doc-open" data-id="${id}">${label}</button>`
    : `<a class="${cls}" href="/api/docs/${id}/file" target="_blank" rel="noopener">${label}</a>`;
}

function bind(box, st, rerender) {
  for (const b of $$('.doc-open', box)) {
    b.onclick = async () => {
      b.disabled = true;
      try {
        await api.post(`/docs/${b.dataset.id}/open`);
        toast('Ouverture…');
      } catch (err) { toast(err.message, 'error'); }
      setTimeout(() => { b.disabled = false; }, 1500);
    };
  }
  const blank = box.querySelector('#doc-blank');
  if (blank) blank.onclick = async () => {
    try {
      const r = await api.post('/docs/rgpd-word/blank');
      toast(`Modèle vierge créé : ${r.file}`);
      rerender();
    } catch (err) { toast(err.message, 'error'); }
  };
  void st;
}

/** Onglet Paramètres → Aide et documents (administrateur). */
export async function renderDocsTab(box) {
  if (!box) return;
  const st = await api.get('/docs');
  if (!box.isConnected) return;
  const word = st.items.find((d) => d.id === 'rgpd-word');
  box.innerHTML = `
    <div class="card doc-card">
      <div class="doc-ico">📘</div>
      <div class="doc-body">
        <h2>Guide d'utilisation</h2>
        <p>Toutes les fonctions de BCD pas à pas, avec des captures d'écran : connexion, ajout des livres, prêts, libre-service,
          élèves et classes, sauvegardes, rentrée, et ce que chaque profil peut faire. À donner à une collègue qui découvre BCD.</p>
        <div class="row">${button(st, 'guide', '📄 Ouvrir le guide', { primary: true })}</div>
      </div>
    </div>
    <div class="card doc-card">
      <div class="doc-ico">☁️</div>
      <div class="doc-body">
        <h2>Guide du Nuage (sauvegarde en ligne)</h2>
        <p>Pour la direction : brancher la sauvegarde en ligne sur le <b>Nuage d'apps.education.fr</b>, en 15 minutes.
          Où trouver l'adresse WebDAV, comment créer un mot de passe d'application, la phrase secrète et la fiche de secours,
          récupérer la BCD sur un nouvel ordinateur, et que faire en cas de message d'erreur.</p>
        <div class="row">${button(st, 'nuage', '📄 Ouvrir le guide du Nuage', { primary: true })}</div>
      </div>
    </div>
    <div class="card doc-card">
      <div class="doc-ico">🛡️</div>
      <div class="doc-body">
        <h2>Protection des données (RGPD)</h2>
        <p>Pour la direction et le délégué à la protection des données de l'académie : la fiche à joindre au registre des
          traitements, les données enregistrées, leur durée de conservation, ce qui sort de l'ordinateur, la sécurité, et un
          modèle d'information pour les familles.</p>
        <div class="row">${button(st, 'rgpd', '📄 Lire (PDF)')}
          ${button(st, 'rgpd-word', '📝 Compléter (Word)', { primary: true })}
          ${st.can_open ? '<button class="btn btn-ghost" id="doc-blank">Obtenir un modèle vierge</button>' : ''}</div>
        <p class="small muted">Les passages surlignés en jaune sont à compléter.
          ${st.can_open ? `Le document Word est celui de l'école : BCD ne le remplace jamais, même lors d'une mise à jour.
            ${word?.edited ? '<span class="badge badge-ok">✏️ déjà complété</span>' : ''}` : ''}</p>
      </div>
    </div>
    <div class="card doc-card">
      <div class="doc-ico">⚖️</div>
      <div class="doc-body">
        <h2>Licence et crédits</h2>
        <p><b>BCD est un logiciel libre et gratuit</b>, sous licence publique de l'Union européenne (EUPL 1.2) : chacun peut
          l'utiliser, l'étudier, le modifier et le redistribuer. Il est fourni sans garantie.</p>
        <p>La liste intégrée d'auteurs et d'éditeurs jeunesse et les couvertures de la BnF proviennent de la
          <b>Bibliothèque nationale de France</b> (Licence Ouverte / Etalab). Les autres couvertures restent la propriété de leurs éditeurs.</p>
        <div class="row">${button(st, 'licence', '📄 Lire la licence')}
          <a class="btn btn-ghost" href="${REPO}" target="_blank" rel="noopener">🌐 Code source</a>
          <a class="btn btn-ghost" href="${REPO}/blob/main/format.md" target="_blank" rel="noopener">🌐 Format des fichiers de sauvegarde</a></div>
      </div>
    </div>
    ${st.folder ? `<p class="muted small">Ces documents sont dans le dossier <code>${esc(st.folder)}</code>.
      ${st.can_open ? '<button class="btn btn-sm btn-ghost doc-open" data-id="folder">📁 Ouvrir le dossier</button>' : ''}</p>` : ''}`;
  bind(box, st, () => renderDocsTab(box));
}

/** Carte « Guide d'utilisation » (onglet Aide des Paramètres), pour les adultes autres que l'administrateur. */
export async function renderGuideCard(box) {
  if (!box) return;
  const st = await api.get('/docs').catch(() => null);
  if (!st || !box.isConnected) return;
  box.innerHTML = `<h2 style="margin-top:0">📘 Guide d'utilisation</h2>
    <p class="muted" style="margin:.2rem 0 .8rem">Toutes les fonctions de BCD pas à pas, avec des captures d'écran.</p>
    ${button(st, 'guide', '📄 Ouvrir le guide', { primary: true })}`;
  bind(box, st, () => renderGuideCard(box));
}
