import { byId, escapeHtml as esc, icon, notify, confirmAction } from './ui.js';
import { KNOWN_REGEX_PRESETS } from './catalog.js';
import {
  makeUniqueId,
  slugifyId,
  matchTextToPattern,
  looksLikeRegex,
  normalizePatternToRegex,
  extractHexColor,
  rememberedColor,
  toggleColor,
  updateColor,
  isTransparentColor,
  rememberStyle,
  restoreStyle,
  orderedFilters,
} from './model.js';
import { renderBadges, processRenderedBadgeImages, makeBadgeHTML, autoPadX, autoPadY } from './renderer.js';

function colorField(prefix, field, label, toggle = true) {
  const id = prefix + field;
  return `<div id="${id}Block">
    <label class="toggle" for="${toggle ? id + 'Checkbox' : id}">${toggle ? `<input type="checkbox" id="${id}Checkbox">` : ''}${label}</label>
    <div class="color-pair">
      <input id="${id}Picker" type="color" aria-label="${label} color picker">
      <input id="${id}" aria-label="${label} hex color" placeholder="#FFFFFF" spellcheck="false">
    </div>
  </div>`;
}

function slider(id, title, max, step = 1) {
  return `<label class="slider" for="${id}">${title} <output for="${id}"></output>
    <input id="${id}" type="range" min="0" max="${max}" step="${step}">
  </label>`;
}

function badgeFields(p, creating = false) {
  return `<div class="stack fields">
    <div class="canvas" id="${p}PreviewContainer"></div>
    <div class="pair">
      <label>Badge name<input id="${p}Name" required placeholder="e.g. WEB-DL" ${creating ? 'autofocus' : ''}></label>
      <label>Category<select id="${p}GroupSelect" required></select></label>
    </div>
    ${
      creating
        ? `<label>Pattern preset<select id="${p}PresetSelect">
      ${KNOWN_REGEX_PRESETS.map(([value, name]) => `<option value="${esc(value)}">${esc(name)}</option>`).join('')}
    </select></label>`
        : `<label>Status<select id="${p}EnabledSelect">
      <option value="true">Enabled</option><option value="false">Disabled</option>
    </select></label>`
    }
    <label>Match pattern / regex<input id="${p}Pattern" spellcheck="false" placeholder="${creating ? 'Auto-generate from name' : 'Match by name'}">
      <span class="warn" id="${p}Warning" hidden>Invalid pattern. Preview will match by name.</span>
    </label>
    <label>Image URL <span class="muted">(optional)</span><input id="${p}ImageUrl" spellcheck="false" placeholder="Leave blank for text only"></label>
    <div class="pair">
      ${colorField(p, 'TagColor', 'Fill')}
      ${colorField(p, 'BorderColor', 'Border')}
    </div>
    ${colorField(p, 'TextColor', 'Text', false)}
    <div id="${p}LogoTintBlock" class="pair">
      ${colorField(p, 'LogoColor', 'Logo tint')}
      ${slider(p + 'LogoBrightness', 'Brightness', 2, 0.05)}
    </div>
    ${
      creating
        ? ''
        : `<details>
      <summary>Advanced fit</summary>
      <p class="hint">Set the width to 0 for automatic sizing. Padding controls the space around the logo.</p>
      ${slider(p + 'WidthSlider', 'Badge width', 150)}
      <div class="pair">
        ${slider(p + 'PadXSlider', 'Horizontal padding', 14)}
        ${slider(p + 'PadYSlider', 'Vertical padding', 10)}
      </div>
      <button class="small" id="badgeEditResetFitBtn">${icon('reset')}Reset fit and tint</button>
    </details>`
    }
    <div class="actions form-actions">
      ${
        creating
          ? `<button type="button" id="badgeCreateClearBtn">Clear</button>`
          : `<button id="badgeEditDuplicateBtn">${icon('copy')}Duplicate</button>`
      }
      <button type="button" id="${p}CopyBtn">${icon('code')}Copy JSON</button>
      ${
        creating
          ? `<button class="primary" id="badgeCreateAddBtn">${icon('plus')}Add badge</button>`
          : `<button class="danger" id="badgeEditDeleteBtn">${icon('delete')}Delete</button>`
      }
    </div>
  </div>`;
}

const colorKeys = {
  TagColor: 'tagColor',
  BorderColor: 'borderColor',
  TextColor: 'textColor',
  LogoColor: '_logoColor',
};
const rangeKeys = {
  WidthSlider: '_badgeWidth',
  PadXSlider: '_padX',
  PadYSlider: '_padY',
  LogoBrightness: '_logoBrightness',
};

// Both forms write only the field that changed. Automatic fit values stay unset until moved.
function setupFields(root, prefix, editor, getBadge, onChange, creating = false) {
  root.innerHTML = badgeFields(prefix, creating);
  const field = (name) => byId(prefix + name);

  function syncColor(name, badge) {
    const key = colorKeys[name];
    const toggle = field(name + 'Checkbox');
    const enabled = !toggle || (key === '_logoColor' ? !!badge[key] : !isTransparentColor(badge[key]));
    if (toggle) toggle.checked = enabled;
    const value =
      key === '_logoColor'
        ? badge[key] || '#FFFFFF'
        : key === 'textColor'
          ? badge[key]
          : rememberedColor(badge, key);
    field(name).value = value;
    field(name + 'Picker').value = extractHexColor(value);
    field(name).disabled = field(name + 'Picker').disabled = !enabled;
  }

  function updateRange(input, name) {
    input.previousElementSibling.textContent =
      name === 'LogoBrightness'
        ? Math.round(input.value * 100) + '%'
        : name === 'WidthSlider' && +input.value === 0
          ? 'Auto'
          : input.value + 'px';
  }

  function draw(badge) {
    field('TextColorBlock').hidden = !!badge.imageURL;
    field('LogoTintBlock').hidden = !badge.imageURL;
    field('LogoBrightness').disabled = !badge._logoColor;
    if (!creating) field('PadXSlider').disabled = field('PadYSlider').disabled = !badge.imageURL;
    field('Warning').hidden = !badge.pattern || !!normalizePatternToRegex(badge.pattern);
    renderBadges(field('PreviewContainer'), [{ ...badge, name: badge.name || 'New badge' }], true);
  }

  function load() {
    const badge = getBadge();
    field('Name').value = badge.name;
    field('GroupSelect').innerHTML = editor.groups
      .map((g) => `<option value="${esc(g.id)}">${esc(g.name)}</option>`)
      .join('');
    field('GroupSelect').value = badge.groupId;
    field('Pattern').value = badge.pattern || '';
    field('ImageUrl').value = badge.imageURL;
    if (creating) field('PresetSelect').value = '';
    else field('EnabledSelect').value = String(badge.isEnabled);
    Object.keys(colorKeys).forEach((name) => syncColor(name, badge));
    const values = {
      LogoBrightness: badge._logoBrightness ?? 1,
      WidthSlider: badge._badgeWidth || 0,
      PadXSlider: autoPadX(badge),
      PadYSlider: autoPadY(badge),
    };
    for (const [name, value] of Object.entries(values)) {
      const input = field(name);
      if (!input) continue;
      input.value = value;
      updateRange(input, name);
    }
    draw(badge);
  }

  let frame;
  root.oninput = (event) => {
    const input = event.target;
    const name = input.id.slice(prefix.length);
    const badge = getBadge();
    if (!badge) return;
    const part = name.replace(/(Picker|Checkbox)$/, '');
    const key = colorKeys[part];
    if (name === 'PresetSelect') {
      badge.pattern = field('Pattern').value = input.value;
      if (input.value && !badge.name)
        badge.name = field('Name').value = input.selectedOptions[0].text.split(',')[0];
    } else if (key) {
      if (input.type === 'checkbox') {
        if (key === '_logoColor') badge[key] = input.checked ? field(part).value || '#FFFFFF' : '';
        else toggleColor(badge, key, input.checked);
        syncColor(part, badge);
      } else {
        const value = input.value.trim();
        if (input.type === 'color') field(part).value = value;
        else field(part + 'Picker').value = extractHexColor(value);
        if (key === 'tagColor' || key === 'borderColor') updateColor(badge, key, value);
        else badge[key] = value;
      }
    } else if (rangeKeys[name]) {
      badge[rangeKeys[name]] = +input.value;
      updateRange(input, name);
    } else if (name === 'EnabledSelect') badge.isEnabled = input.value === 'true';
    else if (name === 'GroupSelect') badge.groupId = input.value;
    else if (name === 'Pattern') badge.pattern = input.value.trim();
    else if (name === 'Name') badge.name = input.value.trim();
    else if (name === 'ImageUrl') badge.imageURL = input.value.trim();
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (getBadge() !== badge) return;
      draw(badge);
      onChange(badge);
    });
  };
  return load;
}

export function setupStudio(editor) {
  const gallery = byId('badgeGalleryContainer');
  const search = byId('badgeSearchInput');
  const form = byId('badgeEditorForm');
  const builder = byId('builder');
  const builderForm = byId('builderForm');
  let draft;
  let shown = [];

  function renderGallery() {
    const q = search.value.trim().toLowerCase();
    shown = orderedFilters(editor).filter((f) => `${f.name} ${f.pattern || ''}`.toLowerCase().includes(q));
    byId('badgeGalleryCount').textContent = q ? `${shown.length}/${editor.filters.length}` : shown.length;
    gallery.innerHTML =
      shown
        .map(
          (f, index) => `
      <button class="badge-tile" data-index="${index}" aria-pressed="${editor.current === f}"
          aria-label="Edit ${esc(f.name)}" data-disabled="${!f.isEnabled}">
        <span class="tile-preview">${makeBadgeHTML(f)}</span>
        <span class="tile-name">${esc(f.name)}</span>
      </button>`,
        )
        .join('') ||
      `<p class="empty">${q ? 'No matching badges.' : 'No badges yet. Select New badge to start.'}</p>`;
    processRenderedBadgeImages(gallery);
  }

  function updateTile(badge) {
    const tile = gallery.querySelector('[aria-pressed=true]');
    if (tile) {
      tile.setAttribute('aria-label', 'Edit ' + badge.name);
      tile.dataset.disabled = !badge.isEnabled;
      tile.querySelector('.tile-name').textContent = badge.name;
      renderBadges(tile.querySelector('.tile-preview'), [badge]);
    }
    editor.preview();
  }
  const loadSelected = setupFields(form, 'badgeEdit', editor, () => editor.current, updateTile);
  const loadDraft = setupFields(
    builderForm,
    'badgeCreate',
    editor,
    () => draft,
    () => {},
    true,
  );
  search.oninput = renderGallery;
  form.onchange = (event) => {
    if (event.target.id === 'badgeEditGroupSelect' || search.value) renderGallery();
  };

  function render() {
    renderGallery();
    const empty = !editor.current;
    form.hidden = empty;
    byId('restoreSelectedBadgeDefaultBtn').hidden = empty;
    byId('badgeEditorNoSelection').hidden = !empty;
    if (!empty) loadSelected();
  }

  gallery.onclick = (event) => {
    const tile = event.target.closest('.badge-tile');
    if (!tile) return;
    gallery.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', false);
    tile.setAttribute('aria-pressed', true);
    editor.current = shown[tile.dataset.index];
    loadSelected();
    if (matchMedia('(max-width: 860px)').matches) {
      byId('inspector').scrollIntoView({ block: 'start' });
      byId('badgeEditTitle').focus({ preventScroll: true });
    }
  };

  byId('restoreSelectedBadgeDefaultBtn').onclick = async () => {
    const badge = editor.current;
    if (
      !(await confirmAction(
        'Reset badge style?',
        'Restore the original image, colors, tint and sizing for this badge?',
        'Reset',
      ))
    )
      return;
    restoreStyle(badge);
    editor.refresh();
  };
  byId('badgeEditResetFitBtn').onclick = () => {
    Object.assign(editor.current, {
      _badgeWidth: 0,
      _padX: null,
      _padY: null,
      _logoColor: '',
      _logoBrightness: 1,
    });
    editor.refresh();
  };
  byId('badgeEditDuplicateBtn').onclick = () => {
    const source = editor.current;
    const id = makeUniqueId(source.id + '-copy', new Set(editor.filters.map((f) => f.id)), 'badge');
    const copy = { ...source, name: source.name + ' copy', id };
    rememberStyle(copy);
    editor.filters.splice(editor.filters.indexOf(source) + 1, 0, copy);
    editor.current = copy;
    search.value = '';
    editor.refresh();
    notify('Badge duplicated.');
  };
  byId('badgeEditDeleteBtn').onclick = () => editor.removeBadge(editor.current);
  byId('badgeEditCopyBtn').onclick = () => editor.copyBadge(editor.current);

  function clearDraft(groupId) {
    draft = {
      name: '',
      groupId,
      pattern: '',
      isEnabled: true,
      type: 'filter',
      imageURL: '',
      tagColor: '#1A1A1A',
      borderColor: '#FF858283',
      textColor: '#FFFFFF',
      tagStyle: 'filled',
      _manualTagColor: true,
      _logoColor: '',
      _logoBrightness: 1,
      _badgeWidth: 0,
      _padX: null,
      _padY: null,
    };
    loadDraft();
  }

  function openBuilder(groupId) {
    if (!editor.groups.length) {
      editor.switchMode('categories');
      byId('addCategoryBtn').click();
      return;
    }
    clearDraft(groupId || editor.groups[0].id);
    builder.showModal();
    builder.scrollTop = 0;
  }

  function buildBadge() {
    if (!builderForm.reportValidity()) return;
    if (!draft.name) return byId('badgeCreateName').focus();
    const ids = new Set(editor.filters.map((f) => f.id));
    const id = makeUniqueId(draft.groupId + '-' + slugifyId(draft.name, 'badge'), ids, 'badge');
    const pattern =
      draft.pattern && looksLikeRegex(draft.pattern)
        ? draft.pattern
        : matchTextToPattern(draft.pattern || draft.name);
    return { ...draft, id, pattern };
  }

  byId('newBadge').onclick = () => openBuilder(editor.current?.groupId);
  byId('badgeCreateClearBtn').onclick = () => clearDraft(draft.groupId);
  byId('badgeCreateCopyBtn').onclick = () => {
    const badge = buildBadge();
    if (badge) editor.copyBadge(badge);
  };
  builderForm.onsubmit = (event) => {
    event.preventDefault();
    const badge = buildBadge();
    if (!badge) return;
    rememberStyle(badge);
    editor.filters.unshift(badge);
    editor.current = badge;
    search.value = '';
    builder.close();
    editor.refresh();
    gallery.scrollTop = 0;
    notify(`Added “${badge.name}”.`);
  };
  return {
    render,
    openBuilder,
    reset: () => {
      gallery.scrollTop = 0;
      form.querySelector('details').open = false;
    },
  };
}
