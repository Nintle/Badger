import { byId, setupUI, confirmAction, notify } from './ui.js';
import { setupLibrary } from './library.js';
import { normalize, orderedFilters, filterMatchesPreviewText, rememberStyle } from './model.js';
import { renderBadges, prepareExportFilter } from './renderer.js';
import { setupCategories } from './categories.js';
import { setupStudio } from './studio.js';
import { renderExportScreen, cancelExport } from './export.js';

const sample =
  'My.Movie.2026.BluRay.REMUX.2160p.HDR10Plus.Dolby.Atmos.TrueHD.7.1.Multi.Language.Dual.Audio.mkv';

function showScreen(id) {
  document.querySelectorAll('.screen').forEach((screen) => {
    screen.hidden = screen.id !== id;
  });
  const heading = byId(id).querySelector('h1');
  document.title = `${heading.textContent} | Badger`;
  heading.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

const editor = {
  // Community packs can reuse IDs. Keep the actual badge selected, never the first ID match.
  groups: [],
  filters: [],
  current: null,
  mode: 'categories',
  refresh,
  preview,
  switchMode,
  removeBadge,
  copyBadge,
};

function openEditor(json, name, blank = false) {
  const data = normalize(json);
  editor.groups = data.groups;
  editor.filters = orderedFilters(data);
  editor.filters.forEach(rememberStyle);
  editor.current = editor.filters[0];
  byId('sourceLabel').textContent = name;
  byId('badgeSearchInput').value = '';
  byId('previewLinkInput').value = sample;
  byId('pastebinConvertInput').value = '';
  byId('pastebinConvertOutput').value = '';
  byId('linkStatus').textContent = '';
  categories.reset();
  studio.reset();
  showScreen('editorScreen');
  switchMode(blank ? 'badges' : 'categories');
}

function preview() {
  const { filters, groups } = editor;
  const text = byId('previewLinkInput').value.trim();
  const matches = orderedFilters(editor).filter((f) => text && filterMatchesPreviewText(f, text));
  const container = byId('livePreview');
  renderBadges(container, matches);
  if (!matches.length) {
    container.textContent = !filters.length
      ? 'Add a badge to see it here.'
      : text
        ? 'No enabled badges match this title.'
        : 'Type a release title to see matching badges.';
  }
  byId('totals').textContent =
    `${groups.length} ${groups.length === 1 ? 'category' : 'categories'} · ${filters.filter((f) => f.isEnabled).length} of ${filters.length} enabled`;
}

function switchMode(mode) {
  editor.mode = mode;
  const badges = mode === 'badges';
  byId('toggleBadgeEditorBtn').setAttribute('aria-pressed', badges);
  byId('toggleTemplateEditorBtn').setAttribute('aria-pressed', !badges);
  byId('badgeEditorPanel').hidden = !badges;
  byId('templateEditorPanel').hidden = badges;
  refresh();
}

function refresh() {
  if (!editor.filters.includes(editor.current)) editor.current = editor.filters[0];
  if (editor.mode === 'badges') studio.render();
  else categories.render();
  preview();
}

async function removeBadge(badge) {
  if (!(await confirmAction('Delete badge?', `Remove “${badge.name}” from this template?`))) return;
  const index = editor.filters.indexOf(badge);
  editor.filters.splice(index, 1);
  if (editor.current === badge) editor.current = editor.filters[index] ?? editor.filters[index - 1];
  refresh();
  notify('Badge deleted.');
}

async function copyBadge(badge) {
  try {
    const json = JSON.stringify(await prepareExportFilter(badge), null, 2);
    await navigator.clipboard.writeText(json);
    notify('Badge JSON copied.');
  } catch (error) {
    notify(`Couldn’t copy badge. ${error.message}`, 'warn');
  }
}

async function goHome() {
  if (byId('startScreen').hidden) {
    if (
      !(await confirmAction('Leave the editor?', 'Any changes you haven’t exported will be lost.', 'Leave'))
    )
      return;
    cancelExport();
    showScreen('startScreen');
  } else window.scrollTo(0, 0);
}

setupUI();
const studio = setupStudio(editor);
const categories = setupCategories(editor, studio.openBuilder);
setupLibrary(openEditor);
byId('previewLinkInput').oninput = preview;
byId('sample').onclick = () => {
  byId('previewLinkInput').value = sample;
  preview();
};
byId('toggleTemplateEditorBtn').onclick = () => switchMode('categories');
byId('toggleBadgeEditorBtn').onclick = () => switchMode('badges');
byId('home').onclick = byId('backToStart').onclick = goHome;
byId('goToExport').onclick = () => {
  showScreen('exportScreen');
  renderExportScreen({ groups: editor.groups, filters: editor.filters });
};
byId('backToEditor').onclick = () => {
  cancelExport();
  showScreen('editorScreen');
};
