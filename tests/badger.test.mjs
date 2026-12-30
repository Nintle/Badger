import { test } from 'node:test';
import assert from 'node:assert/strict';
import { premadeTemplates, KNOWN_REGEX_PRESETS } from '../js/catalog.js';
import {
  buildCompatibleTemplate,
  normalize,
  duplicateGroup,
  newCategory,
  normalizeSingleBadge,
  orderedFilters,
  rememberStyle,
  restoreStyle,
  updateColor,
  toggleColor,
  extractHexColor,
  filterMatchesPreviewText,
  matchTextToPattern,
  normalizePatternToRegex,
  cssColor,
} from '../js/model.js';
import { prepareExportFilter, makeBadgeHTML, autoPadX } from '../js/renderer.js';
import { tryParsePossiblyWrappedJson, toRawGitHubUrl, convertPastebinToRawUrl } from '../js/io.js';

const group = newCategory('Quality', []);
const filter = { id: 'a', groupId: group.id, name: 'WebDL', tagColor: '#8000aB78', isEnabled: true };

test('template IDs are unique and presets compile', () => {
  assert.equal(new Set(premadeTemplates.map((t) => t.id)).size, premadeTemplates.length);
  for (const [pattern, name] of KNOWN_REGEX_PRESETS) {
    if (pattern) assert.ok(normalizePatternToRegex(pattern), name);
  }
});

test('import aliases create a category and preserve disabled badges', () => {
  for (const key of ['filters', 'badges', 'items']) {
    const { json } = buildCompatibleTemplate({
      [key]: [{ label: 'AV1', category: 'Video', isEnabled: false }],
    });
    const { groups, filters } = normalize(json);
    assert.equal(groups[0].name, 'Video');
    assert.equal(filters[0].groupId, groups[0].id);
    assert.equal(filters[0].name, 'AV1');
    assert.equal(filters[0].isEnabled, false);
  }
  assert.throws(() => buildCompatibleTemplate({ unknown: [] }));
});

test('URL normalization handles GitHub, Gists and Pastebin', () => {
  assert.equal(
    toRawGitHubUrl('https://github.com/a/b/blob/main/file.json'),
    'https://raw.githubusercontent.com/a/b/main/file.json',
  );
  assert.equal(
    toRawGitHubUrl('https://gist.github.com/a/987'),
    'https://gist.githubusercontent.com/a/987/raw/',
  );
  assert.equal(convertPastebinToRawUrl('https://pastebin.com/abc12345'), 'https://pastebin.com/raw/abc12345');
  assert.throws(() => convertPastebinToRawUrl('https://notpastebin.com/abc12345'));
});

test('wrapped JSON and individual badge import', () => {
  const raw = tryParsePossiblyWrappedJson('prefix {"name":"New badge","id":"a"} suffix');
  const badge = normalizeSingleBadge(raw, group.id, [filter]);
  assert.equal(badge.id, 'a-2');
  assert.equal(badge.groupId, group.id);
  assert.throws(() => normalizeSingleBadge([], group.id, []));
  assert.throws(() => tryParsePossiblyWrappedJson('not JSON'));
});

test('category copy allocates fresh IDs, without altering the original', () => {
  const result = duplicateGroup({ group, filters: [filter] }, { groups: [group], filters: [filter] });
  assert.notEqual(result.group.id, group.id);
  assert.notEqual(result.filters[0].id, filter.id);
  assert.equal(result.filters[0].groupId, result.group.id);
  assert.equal(filter.groupId, group.id);
});

test('style reset and remembered colors stay independent for duplicate IDs', () => {
  const [a, b] = normalize({
    groups: [group],
    filters: [filter, { ...filter, name: 'WebRip', tagColor: '#ABCDEF' }],
  }).filters;
  rememberStyle(a);
  rememberStyle(b);
  updateColor(b, 'tagColor', '#FFFFCC');
  toggleColor(a, 'tagColor', false);
  toggleColor(b, 'tagColor', false);
  toggleColor(a, 'tagColor', true);
  assert.equal(a.tagColor, filter.tagColor);
  b.name = 'Renamed';
  restoreStyle(b);
  assert.equal(b.tagColor, '#ABCDEF');
  assert.equal(b.name, 'Renamed');
});

test('eight-digit colors are AARRGGBB and zero padding is explicit', () => {
  assert.equal(cssColor(filter.tagColor), 'rgba(0,171,120,0.502)');
  assert.equal(extractHexColor(filter.tagColor), '#00AB78');
  assert.equal(autoPadX({ ...filter, _padX: 0 }), 0);
  assert.ok(autoPadX({ ...filter, _padX: null }) > 0);
});

test('patterns support inline case flags and literal punctuation', () => {
  for (const [name, title] of [
    ['HDR10+', 'film.HDR10+.mkv'],
    ['WEB-DL', 'film.web_dl.mkv'],
  ]) {
    const badge = { ...filter, name, pattern: matchTextToPattern(name) };
    assert.equal(filterMatchesPreviewText(badge, title), true);
    assert.equal(filterMatchesPreviewText({ ...badge, isEnabled: false }, title), false);
  }
  assert.equal(normalizePatternToRegex('['), null);
});

test('export is stable, keeps extension fields and removes editor controls', async () => {
  const other = newCategory('Audio', [group]);
  const state = normalize({
    groups: [other, group],
    filters: [
      { ...filter, extra: 'keep' },
      { ...filter, id: 'b', groupId: other.id },
    ],
  });
  const sorted = orderedFilters(state);
  assert.equal(sorted[0].id, 'b');
  const json = await prepareExportFilter(sorted[1]);
  assert.equal(json.extra, 'keep');
  assert.equal('_badgeWidth' in json, false);
  assert.equal(state.filters[0]._badgeWidth, 0);
  assert.equal(state.filters[0].id, 'a');
});

test('imported badge names are rendered as text', () => {
  const markup = makeBadgeHTML({ ...filter, name: 'A&B <test>' });
  assert.match(markup, /A&amp;B &lt;test&gt;/);
  assert.doesNotMatch(markup, /<test>/);
});
