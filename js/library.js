import { byId, icon, escapeHtml as esc, notify, setStatus } from './ui.js';
import { premadeTemplates } from './catalog.js';
import { normalize, buildCompatibleTemplate, groupFilters, newCategory } from './model.js';
import { loadJsonWithFallback, tryParsePossiblyWrappedJson } from './io.js';
import { makeBadgeHTML, processRenderedBadgeImages } from './renderer.js';

// Local cover designs keep the gallery usable before any external hosts respond.
// The preview dialog always renders the actual source JSON.
const themes = {
  'minimalist-white': 'white',
  'golden-by-haz': 'gold',
  'minimalist-mixed': 'mixed',
  colored: 'color',
  'standard-ume': 'outline',
  'elite-badges': 'neon',
  'gold-badges': 'gold',
  minimalistic: 'white',
  'black-white-badges': 'outline',
  'rayw1986-badges': 'mixed',
  'ngreyx1-badges-updated': 'neon',
  'nosvasedis-badges': 'color',
  '9mousaa-colored-bgb-combo': 'mixed',
  '9mousaa-mono-bgb-combo': 'outline',
  'nard-badges': 'neon',
};

function cover(id) {
  return `<span class="cover ${themes[id] || 'white'}" aria-hidden="true">
    <span class="samples">
      <span class="res">4K</span><span class="hdr">HDR10<sup>+</sup></span>
      <span class="sound"><i></i>ATMOS</span>
      <span class="codec">HEVC</span><span class="disc">Blu-ray</span><span class="remux">REMUX</span>
    </span>
    <span class="expand">${icon('expand')}</span>
  </span>`;
}

function renderLibrary() {
  const query = byId('templateSearch').value.trim().toLowerCase();
  const sort = byId('templateSort').value;
  const templates = premadeTemplates.filter((t) => `${t.name} ${t.creator}`.toLowerCase().includes(query));
  if (sort !== 'default') templates.sort((a, b) => a[sort].localeCompare(b[sort]));
  byId('templateCount').textContent = templates.length;
  byId('noTemplates').hidden = !!templates.length;
  byId('premadeGrid').innerHTML = templates
    .map(
      (t) => `
    <article class="template-card" data-id="${t.id}">
      <button class="cover-btn" data-preview title="Preview the actual badges" aria-label="Preview ${esc(t.name)}">${cover(t.id)}</button>
      <div class="card-bottom split">
        <div>
          <h3><button class="plain" data-preview>${esc(t.name)}</button></h3>
          <span class="byline">by <a href="${esc(t.creatorUrl)}" target="_blank" rel="noopener noreferrer">${esc(t.creator)}</a></span>
        </div>
        <div class="actions">
          <button class="plain icon-btn" data-copy title="Copy JSON link" aria-label="Copy link to ${esc(t.name)}">${icon('link')}</button>
          <button class="icon-btn" data-edit title="Edit template" aria-label="Edit ${esc(t.name)}">${icon('right')}</button>
        </div>
      </div>
    </article>`,
    )
    .join('');
}

const cache = new Map();
async function loadTemplate(template) {
  if (!cache.has(template.id)) {
    const request = loadJsonWithFallback(template.url)
      .then(({ json }) => buildCompatibleTemplate(json).json)
      .catch((error) => {
        cache.delete(template.id);
        throw error;
      });
    cache.set(template.id, request);
  }
  return cache.get(template.id);
}

function renderPreview(data) {
  const groups = groupFilters(data.filters);
  const preview = byId('templatePreview');
  preview.innerHTML = data.groups
    .map((group) => {
      const filters = groups.get(group.id) || [];
      return `<section>
      <h3>${esc(group.name)} <span class="count">${filters.length}</span></h3>
      <div class="chips">${filters.map((f) => makeBadgeHTML(f)).join('')}</div>
    </section>`;
    })
    .join('');
  processRenderedBadgeImages(preview);
}

async function copyLink(template) {
  try {
    await navigator.clipboard.writeText(template.url);
    notify('JSON link copied.');
  } catch {
    window.prompt('Copy this JSON link', template.url);
  }
}

function setupImport(openEditor) {
  const dialog = byId('importDialog');
  const form = byId('importForm');
  const submit = form.querySelector('.primary');
  let method = 'url';
  let request = 0;
  function reset() {
    request++;
    submit.disabled = false;
    setStatus('startStatus', '');
  }
  dialog.onclose = reset;
  byId('importModes').onclick = (event) => {
    const button = event.target.closest('[data-method]');
    if (!button) return;
    reset();
    method = button.dataset.method;
    for (const mode of byId('importModes').children) mode.setAttribute('aria-pressed', mode === button);
    for (const panel of form.querySelectorAll('[data-input]')) {
      panel.hidden = panel.dataset.input !== method;
      const field = panel.querySelector('input, textarea');
      field.disabled = panel.hidden;
      field.autofocus = !panel.hidden;
      if (!panel.hidden) field.focus();
    }
  };
  form.onsubmit = async (event) => {
    event.preventDefault();
    const run = ++request;
    submit.disabled = true;
    setStatus('startStatus', 'Reading template…');
    try {
      let json, name;
      if (method === 'url') {
        const url = new URL(byId('jsonUrl').value.trim());
        if (!['https:', 'http:'].includes(url.protocol)) throw new Error('Enter an HTTP or HTTPS link.');
        json = (await loadJsonWithFallback(url.href)).json;
        name = url.pathname.split('/').pop() || url.hostname;
      } else if (method === 'file') {
        const file = byId('jsonFile').files[0];
        json = tryParsePossiblyWrappedJson(await file.text());
        name = file.name;
      } else {
        json = tryParsePossiblyWrappedJson(byId('jsonCodeInput').value);
        name = 'Imported template';
      }
      if (run !== request || !dialog.open) return;
      const prepared = buildCompatibleTemplate(json);
      dialog.close();
      openEditor(prepared.json, name);
      if (prepared.note) notify(prepared.note);
    } catch (error) {
      if (run === request) setStatus('startStatus', error.message, 'danger');
    } finally {
      if (run === request) submit.disabled = false;
    }
  };
}

export function setupLibrary(openEditor) {
  const dialog = byId('templateDialog');
  const preview = byId('templatePreview');
  const use = byId('useTemplate');
  let request = 0;
  async function openTemplate(template, edit) {
    const run = ++request;
    byId('templateTitle').textContent = template.name;
    byId('templateMeta').textContent = `by ${template.creator}`;
    byId('copyTemplate').onclick = () => copyLink(template);
    preview.textContent = 'Loading badges…';
    use.disabled = true;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    try {
      const json = await loadTemplate(template);
      if (run !== request || !dialog.open) return;
      const start = () => {
        dialog.close();
        openEditor(json, template.name);
      };
      if (edit) return start();
      renderPreview(normalize(json));
      use.disabled = false;
      use.onclick = start;
    } catch (error) {
      if (run !== request || !dialog.open) return;
      preview.innerHTML = `<p class="danger">Couldn’t load this template. ${esc(error.message)}</p><button>Retry</button>`;
      preview.querySelector('button').onclick = () => openTemplate(template, edit);
    }
  }
  dialog.onclose = () => {
    request++;
    preview.replaceChildren();
  };
  byId('premadeGrid').onclick = (event) => {
    const btn = event.target.closest('button');
    if (!btn) return;
    const template = premadeTemplates.find((t) => t.id === btn.closest('article').dataset.id);
    if (btn.hasAttribute('data-copy')) copyLink(template);
    else openTemplate(template, btn.hasAttribute('data-edit'));
  };
  byId('newTemplate').onclick = () => {
    openEditor({ groups: [newCategory('General', [])], filters: [] }, 'Untitled template', true);
  };
  byId('templateSearch').oninput = renderLibrary;
  byId('templateSort').onchange = renderLibrary;
  byId('clearSearch').onclick = () => {
    byId('templateSearch').value = '';
    byId('templateSearch').focus();
    renderLibrary();
  };
  setupImport(openEditor);
  renderLibrary();
}
