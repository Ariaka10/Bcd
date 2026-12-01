/**
 * Suggestions pendant la saisie (auteurs, éditeurs, collections) : les noms déjà présents dans le catalogue
 * s'affichent sous le champ dès 2 lettres (« Dans ta BCD »), puis ceux de la liste intégrée d'auteurs et
 * d'éditeurs jeunesse (« Liste intégrée »). Clic, ou flèches ↑ ↓ puis Entrée, pour choisir ; Échap pour fermer.
 * Pour les auteurs (« Nom, Prénom ; Nom, Prénom »), seul l'auteur en cours de saisie est complété.
 */
import { api, qs } from './api.js';
import { esc } from './ui.js';

export function attachSuggest(input, field, { multi = false } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'ac-wrap';
  input.parentNode.insertBefore(wrap, input);
  wrap.append(input);
  const list = document.createElement('ul');
  list.className = 'ac-list';
  list.setAttribute('role', 'listbox');
  list.hidden = true;
  wrap.append(list);
  input.setAttribute('autocomplete', 'off');

  let items = [];
  let active = -1;
  let timer = null;
  let seq = 0;

  // Partie en cours de saisie : après le dernier « ; » pour les auteurs.
  const current = () => {
    if (!multi) return { before: '', term: input.value };
    const i = input.value.lastIndexOf(';');
    return i < 0 ? { before: '', term: input.value } : { before: input.value.slice(0, i + 1) + ' ', term: input.value.slice(i + 1) };
  };

  const close = () => { list.hidden = true; active = -1; };
  const highlight = () => {
    list.querySelectorAll('li[data-i]').forEach((li) => li.setAttribute('aria-selected', Number(li.dataset.i) === active ? 'true' : 'false'));
  };
  const choose = (i) => {
    const { before } = current();
    input.value = before + items[i].name;
    close();
    input.dispatchEvent(new Event('input', { bubbles: true })); // cote recalculée, etc.
    input.focus();
  };

  async function refresh() {
    const term = current().term.trim();
    if (term.length < 2) return close();
    const mine = ++seq;
    let r;
    try { r = await api.get('/documents/suggest' + qs({ field, q: term })); } catch { return close(); }
    if (mine !== seq) return; // une saisie plus récente est en cours
    // Rien à proposer, ou déjà exactement saisi
    items = r.items.filter((x) => x.name.toLowerCase() !== term.toLowerCase());
    if (!items.length) return close();
    const mark = (name) => {
      // Début tapé en gras : « Ram » → <b>Ram</b>os, Mario
      const i = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .indexOf(term.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
      return i < 0 ? esc(name) : `${esc(name.slice(0, i))}<b>${esc(name.slice(i, i + term.length))}</b>${esc(name.slice(i + term.length))}`;
    };
    const hasMine = items.some((x) => !x.builtin);
    const builtin = items.some((x) => x.builtin);
    list.innerHTML = items.map((x, i) => `${hasMine && i === 0 ? '<li class="ac-group" role="presentation">Dans ta BCD</li>' : ''}
      ${builtin && x.builtin && (i === 0 || !items[i - 1].builtin) ? '<li class="ac-group" role="presentation">Liste intégrée</li>' : ''}
      <li role="option" data-i="${i}"><span>${mark(x.name)}</span>
      <span class="muted small">${x.builtin ? esc(x.label) : `${x.count} livre${x.count > 1 ? 's' : ''}`}</span></li>`).join('');
    active = -1;
    list.hidden = false;
  }

  input.addEventListener('input', (e) => {
    if (e.isTrusted === false) return; // valeur posée par un choix ou par la notice, pas tapée
    clearTimeout(timer);
    timer = setTimeout(refresh, 150);
  });
  input.addEventListener('keydown', (e) => {
    if (list.hidden) return;
    if (e.key === 'ArrowDown') { active = (active + 1) % items.length; highlight(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { active = (active - 1 + items.length) % items.length; highlight(); e.preventDefault(); }
    else if (e.key === 'Enter' && active >= 0) { choose(active); e.preventDefault(); }
    else if (e.key === 'Escape') { close(); e.preventDefault(); e.stopPropagation(); }
  });
  // mousedown (avant la perte du focus) : le choix est pris en compte avant la fermeture.
  list.addEventListener('mousedown', (e) => {
    const li = e.target.closest('li');
    if (!li) return;
    e.preventDefault();
    if (li.dataset.i !== undefined) choose(Number(li.dataset.i));
  });
  input.addEventListener('blur', () => setTimeout(close, 100));
}
