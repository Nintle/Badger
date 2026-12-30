import { byId, escapeHtml as esc, icon, notify, setStatus, confirmAction } from './ui.js';
import { makeBadgeHTML, processRenderedBadgeImages } from './renderer.js';
import {
  groupFilters,
  newCategory,
  duplicateGroup,
  normalizeSingleBadge,
  rememberStyle,
  isFilterFilled,
  isFilterBordered,
  extractHexColor,
  rememberedColor,
  toggleColor,
  updateColor,
} from './model.js';
import { tryParsePossiblyWrappedJson } from './io.js';

const clipboardKey = 'badgeTemplateEditor.groupClipboard.v1';
let clipboard;

function readCategory() {
  if (clipboard) return clipboard;
  try {
    const data = JSON.parse(localStorage.getItem(clipboardKey));
    if (data?.group && Array.isArray(data.filters)) return data;
  } catch {
    /* The in-memory clipboard still works without browser storage. */
  }
}

function tool(action, title, path, disabled = false) {
  return `<button class="plain icon-btn ${path === 'delete' ? 'danger' : ''}" data-action="${action}"
    title="${title}" aria-label="${title}" ${disabled ? 'disabled' : ''}>${icon(path)}</button>`;
}

function colorControl(key, title, badges, bulk) {
  const filled = key === 'tagColor' ? isFilterFilled : isFilterBordered;
  const enabled = badges.every(filled);
  const color = extractHexColor(rememberedColor(badges.find(filled) || badges[0], key));
  return `<div class="paint">
    <label><input type="checkbox" data-toggle="${key}" ${enabled ? 'checked' : ''}>${title}</label>
    <input type="color" aria-label="${title} color" data-paint="${key}" value="${color}" ${bulk || enabled ? '' : 'disabled'}>
  </div>`;
}

function paintControls(badges, bulk = false) {
  return `<div class="actions">${colorControl('tagColor', 'Fill', badges, bulk)}
    ${colorControl('borderColor', 'Border', badges, bulk)}</div>`;
}

function filterRow(f, index) {
  return `<div class="filter-row" data-filter="${esc(f.id)}" data-index="${index}">
    <div class="badge-cell">
      <label><input type="checkbox" data-enabled aria-label="Enable ${esc(f.name)}" ${f.isEnabled ? 'checked' : ''}>
        <span>${makeBadgeHTML(f)}</span></label>
      <div><strong>${esc(f.name)}</strong>
        <input aria-label="Image URL for ${esc(f.name)}" value="${esc(f.imageURL)}" placeholder="Image URL (optional)" data-image>
      </div>
    </div>
    <div class="paint-controls">${paintControls([f])}</div>
    <div class="actions tools">
      ${tool('edit', 'Edit badge', 'edit')}
      ${tool('copy', 'Copy badge JSON', 'copy')}
      ${tool('delete', 'Delete badge', 'delete')}
    </div>
  </div>`;
}

function groupBody(filters) {
  return `<div class="bulk split">
    <div class="actions">
      <button class="small" data-action="build">${icon('plus')}New badge</button>
      <button class="small" data-action="import">${icon('paste')}Paste JSON</button>
      ${tool('copy-group', 'Copy category', 'copy')}
      ${tool('delete-group', 'Delete category', 'delete')}
    </div>
    ${
      filters.length
        ? `<div class="actions bulk-controls">
      <button class="small" data-action="enable">Enable all</button>
      <button class="small" data-action="disable">Disable all</button>
      ${paintControls(filters, true)}
    </div>`
        : ''
    }
  </div>
  ${filters.length ? filters.map(filterRow).join('') : '<p class="empty">Add a new badge or paste badge JSON.</p>'}`;
}

function miniBadges(filters) {
  const enabled = filters.filter((f) => f.isEnabled);
  const sample = enabled.length ? enabled : filters;
  return (
    sample
      .slice(0, 4)
      .map((f) => makeBadgeHTML(f))
      .join('') + (sample.length > 4 ? `<span class="muted">+${sample.length - 4}</span>` : '')
  );
}

export function setupCategories(editor, openBuilder) {
  const container = byId('groupList');
  const paste = byId('pasteCopiedGroup');
  const importDialog = byId('badgeImportModal');
  const opened = new Set();
  let importTarget;

  function render() {
    paste.disabled = !readCategory();
    const groups = groupFilters(editor.filters);
    container.innerHTML =
      editor.groups
        .map((group, index) => {
          const filters = groups.get(group.id) || [];
          const expanded = opened.has(group.id);
          return `<article class="group panel" data-group="${esc(group.id)}">
        <div class="group-head">
          <div class="reorder">
            ${tool('up', 'Move category up', 'up', !index)}
            ${tool('down', 'Move category down', 'down', index === editor.groups.length - 1)}
          </div>
          <button class="plain group-toggle" data-action="expand" aria-expanded="${expanded}">
            <span class="group-name">${esc(group.name)} <span class="count">${filters.length}</span></span>
            <span class="mini">${expanded ? '' : miniBadges(filters)}</span>
            ${icon('down')}
          </button>
        </div>
        <div class="group-body" ${expanded ? '' : 'hidden'}>${expanded ? groupBody(filters) : ''}</div>
      </article>`;
        })
        .join('') || '<p class="panel empty">Add a category to get started.</p>';
    processRenderedBadgeImages(container);
  }

  function focusGroup(id) {
    const card = [...container.children].find((el) => el.dataset.group === id);
    card?.querySelector('.group-toggle').focus({ preventScroll: true });
    card?.scrollIntoView({ block: 'nearest' });
  }

  function insert(group, filters = []) {
    editor.groups.push(group);
    filters.forEach(rememberStyle);
    editor.filters.push(...filters);
    opened.add(group.id);
    editor.refresh();
    focusGroup(group.id);
  }

  byId('addCategoryBtn').onclick = () => {
    byId('categoryName').value = '';
    byId('categoryDialog').showModal();
  };
  byId('categoryForm').onsubmit = (event) => {
    event.preventDefault();
    const name = byId('categoryName').value.trim();
    if (!name) return byId('categoryName').focus();
    byId('categoryDialog').close();
    insert(newCategory(name, editor.groups));
  };
  paste.onclick = () => {
    const payload = readCategory();
    if (!payload) return notify('Copy a category first.', 'warn');
    const { group, filters } = duplicateGroup(payload, editor);
    insert(group, filters);
    notify(`Pasted “${group.name}”.`);
  };

  byId('confirmBadgeImport').onclick = () => {
    try {
      const parsed = tryParsePossiblyWrappedJson(byId('singleBadgeJsonInput').value);
      if (Array.isArray(parsed?.filters) && parsed.filters.length !== 1)
        throw new Error('Paste exactly one badge.');
      const source = Array.isArray(parsed?.filters) ? parsed.filters[0] : parsed;
      const badge = normalizeSingleBadge(source, importTarget, editor.filters);
      rememberStyle(badge);
      editor.filters.push(badge);
      importDialog.close();
      editor.refresh();
      notify(`Imported “${badge.name}”.`);
    } catch (error) {
      setStatus('badgeImportStatus', error.message, 'danger');
    }
  };

  function context(el) {
    const card = el.closest('[data-group]');
    const id = card.dataset.group;
    const group = editor.groups.find((g) => g.id === id);
    const filters = editor.filters.filter((f) => f.groupId === id);
    const row = el.closest('[data-filter]');
    const badge = row && filters[row.dataset.index];
    return { card, id, group, filters, row, badge };
  }

  container.onclick = async (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const { card, id, group, filters, badge } = context(button);
    const action = button.dataset.action;
    switch (action) {
      case 'expand': {
        const expand = !opened.has(id);
        if (expand) opened.add(id);
        else opened.delete(id);
        button.setAttribute('aria-expanded', expand);
        button.querySelector('.mini').innerHTML = expand ? '' : miniBadges(filters);
        const body = card.querySelector('.group-body');
        body.hidden = !expand;
        body.innerHTML = expand ? groupBody(filters) : '';
        processRenderedBadgeImages(card);
        break;
      }
      case 'up':
      case 'down': {
        const index = editor.groups.indexOf(group);
        const next = index + (action === 'up' ? -1 : 1);
        editor.groups.splice(index, 1);
        editor.groups.splice(next, 0, group);
        editor.refresh();
        focusGroup(id);
        break;
      }
      case 'copy-group':
        clipboard = structuredClone({ group, filters });
        try {
          localStorage.setItem(clipboardKey, JSON.stringify(clipboard));
        } catch {
          /* In-memory copy retained. */
        }
        paste.disabled = false;
        notify(`Copied “${group.name}”. Use Paste category in any template.`);
        break;
      case 'delete-group':
        if (!(await confirmAction('Delete category?', `This removes “${group.name}” and all its badges.`)))
          return;
        editor.groups = editor.groups.filter((g) => g !== group);
        editor.filters = editor.filters.filter((f) => f.groupId !== id);
        opened.delete(id);
        editor.refresh();
        break;
      case 'build':
        openBuilder(id);
        break;
      case 'import':
        importTarget = id;
        byId('singleBadgeJsonInput').value = '';
        byId('badgeImportTarget').textContent = group.name;
        setStatus('badgeImportStatus', '');
        importDialog.showModal();
        break;
      case 'enable':
      case 'disable':
        filters.forEach((f) => {
          f.isEnabled = action === 'enable';
        });
        card.querySelectorAll('[data-enabled]').forEach((el) => {
          el.checked = action === 'enable';
        });
        editor.preview();
        break;
      case 'edit':
        editor.current = badge;
        byId('badgeSearchInput').value = '';
        editor.switchMode('badges');
        byId('badgeEditTitle').focus();
        byId('inspector').scrollIntoView({ block: 'start' });
        break;
      case 'copy':
        editor.copyBadge(badge);
        break;
      case 'delete':
        editor.removeBadge(badge);
        break;
    }
  };

  container.onchange = (event) => {
    const el = event.target;
    const { card, filters, badge, row } = context(el);
    const { toggle, paint } = el.dataset;
    const targets = badge ? [badge] : filters;
    targets.forEach((f) => {
      if (el.hasAttribute('data-enabled')) f.isEnabled = el.checked;
      if (el.hasAttribute('data-image')) f.imageURL = el.value.trim();
      if (toggle) toggleColor(f, toggle, el.checked);
      if (paint) updateColor(f, paint, el.value);
    });
    // Keep the focused control and unrelated rows mounted during edits.
    const rows = row ? [row] : card.querySelectorAll('.filter-row');
    rows.forEach((item, i) => {
      const preview = item.querySelector('.badge-cell label span');
      preview.innerHTML = makeBadgeHTML(targets[i]);
      processRenderedBadgeImages(preview);
      if (!row || toggle) item.querySelector('.paint-controls').innerHTML = paintControls([targets[i]]);
    });
    if (toggle || paint) {
      const controls = card.querySelector('.bulk-controls .actions');
      controls.innerHTML = paintControls(filters, true);
      (row || controls)
        .querySelector(toggle ? `[data-toggle="${toggle}"]` : `[data-paint="${paint}"]`)
        ?.focus();
    }
    editor.preview();
  };
  return { render, reset: () => opened.clear() };
}
