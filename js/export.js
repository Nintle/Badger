import { byId, setStatus, escapeHtml } from './ui.js';
import { normalizePatternToRegex, orderedFilters } from './model.js';
import { prepareExportFilter } from './renderer.js';
import { convertPastebinToRawUrl } from './io.js';

let healthCheckRunId = 0;
const imageHealthCache = new Map();

export function cancelExport() {
  healthCheckRunId++;
}

function checkImageUrlHealth(url, timeoutMs = 8000) {
  return new Promise((resolve) => {
    const value = String(url || '').trim();
    if (!value) {
      resolve('dead');
      return;
    }
    let completed = false;
    const img = new Image();
    const finish = (status) => {
      if (completed) return;
      completed = true;
      clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      resolve(status);
    };
    const timer = setTimeout(() => finish('timeout'), timeoutMs);
    img.onload = () => finish('alive');
    img.onerror = () => finish('dead');
    img.referrerPolicy = 'no-referrer';
    img.decoding = 'async';
    img.src = value;
  });
}
function getCachedImageHealth(url) {
  const key = String(url || '').trim();
  if (!key) {
    return Promise.resolve('dead');
  }
  if (!imageHealthCache.has(key)) {
    imageHealthCache.set(key, checkImageUrlHealth(key));
  }
  return imageHealthCache.get(key);
}
async function runHealthCheck(state) {
  const checks = [];
  const groupIds = state.groups.map((group) => group.id);
  const filterIds = state.filters.map((filter) => filter.id);
  const groupIdSet = new Set(groupIds);
  const filterIdSet = new Set(filterIds);
  const uniqueGroupCount = groupIdSet.size;
  const uniqueFilterCount = filterIdSet.size;
  if (!state.groups.length) {
    checks.push({ tone: 'danger', message: 'No categories found. Add at least one category.' });
  } else {
    checks.push({ tone: 'good', message: `${state.groups.length} categories found.` });
  }
  if (!state.filters.length) {
    checks.push({ tone: 'warn', message: 'No badges found. No badges will display.' });
  } else {
    checks.push({ tone: 'good', message: `${state.filters.length} badges found.` });
  }
  if (uniqueGroupCount !== groupIds.length) {
    checks.push({
      tone: 'danger',
      message: `Duplicate category IDs detected (${groupIds.length - uniqueGroupCount} duplicates).`,
    });
  }
  if (uniqueFilterCount !== filterIds.length) {
    checks.push({
      tone: 'danger',
      message: `Duplicate badge IDs detected (${filterIds.length - uniqueFilterCount} duplicates).`,
    });
  }
  const orphanFilters = state.filters.filter((filter) => !groupIdSet.has(filter.groupId));
  if (orphanFilters.length) {
    checks.push({ tone: 'danger', message: `${orphanFilters.length} badges point to missing categories.` });
  }
  const emptyGroups = state.groups.filter(
    (group) => !state.filters.some((filter) => filter.groupId === group.id),
  );
  if (emptyGroups.length) {
    checks.push({ tone: 'warn', message: `${emptyGroups.length} categories have no badges.` });
  }
  const enabledWithoutImage = state.filters.filter(
    (filter) => filter.isEnabled && !String(filter.imageURL || '').trim(),
  );
  if (enabledWithoutImage.length) {
    checks.push({ tone: 'good', message: `${enabledWithoutImage.length} enabled text-only badges.` });
  }
  const badPatterns = state.filters.filter(
    (filter) => String(filter.pattern || '').trim() && !normalizePatternToRegex(filter.pattern),
  );
  if (badPatterns.length) {
    checks.push({ tone: 'warn', message: `${badPatterns.length} badges have invalid patterns.` });
  }
  const enabledWithImage = state.filters.filter(
    (filter) => filter.isEnabled && String(filter.imageURL || '').trim(),
  );
  const checkedUrlCount = new Set(enabledWithImage.map((filter) => String(filter.imageURL || '').trim()))
    .size;
  const deadFilters = [];
  const timeoutFilters = [];
  if (enabledWithImage.length) {
    const linkResults = await Promise.all(
      enabledWithImage.map(async (filter) => {
        const status = await getCachedImageHealth(filter.imageURL);
        return { filter, status };
      }),
    );
    linkResults.forEach(({ filter, status }) => {
      if (status === 'dead') {
        deadFilters.push(filter);
      } else if (status === 'timeout') {
        timeoutFilters.push(filter);
      }
    });
    if (deadFilters.length) {
      checks.push({
        tone: 'danger',
        message: `${deadFilters.length} badges have image links that could not be loaded.`,
      });
    }
    if (timeoutFilters.length) {
      checks.push({
        tone: 'warn',
        message: `${timeoutFilters.length} badge links timed out. Retry on a stable connection.`,
      });
    }
    if (!deadFilters.length && !timeoutFilters.length) {
      checks.push({ tone: 'good', message: `Checked ${checkedUrlCount} image links. No dead links found.` });
    }
  }
  if (!checks.some((check) => check.tone === 'danger' || check.tone === 'warn')) {
    checks.push({ tone: 'good', message: 'No major issues detected.' });
  }
  return { checks, deadCount: deadFilters.length, timeoutCount: timeoutFilters.length };
}

export async function renderExportScreen(state) {
  const runId = ++healthCheckRunId;
  const snapshot = structuredClone(state);
  imageHealthCache.clear();
  byId('copyJsonCode').disabled = true;
  byId('downloadJsonCode').disabled = true;
  byId('jsonCodeOutput').value = '';
  byId('healthSummary').textContent = 'Preparing badges and checking links…';
  byId('healthList').innerHTML = '';
  setStatus('exportStatus', 'Preparing your export…');
  try {
    const prepared = { groups: snapshot.groups, filters: orderedFilters(snapshot) };
    for (let i = 0; i < prepared.filters.length; i++) {
      if (runId !== healthCheckRunId) return;
      prepared.filters[i] = await prepareExportFilter(prepared.filters[i]);
    }
    if (runId !== healthCheckRunId) return;
    byId('jsonCodeOutput').value = JSON.stringify(prepared, null, 2);
    byId('copyJsonCode').disabled = false;
    byId('downloadJsonCode').disabled = false;
    setStatus('exportStatus', 'JSON is ready to copy or download. Image checks are still running.', 'good');
    const result = await runHealthCheck(snapshot);
    if (runId !== healthCheckRunId) return;
    const { checks } = result;
    byId('healthList').innerHTML = checks
      .map((check) => '<li class="' + check.tone + '">' + escapeHtml(check.message) + '</li>')
      .join('');
    byId('healthSummary').textContent =
      checks.filter((c) => c.tone === 'danger').length +
      ' errors, ' +
      checks.filter((c) => c.tone === 'warn').length +
      ' warnings.';
    setStatus(
      'exportStatus',
      result.deadCount || result.timeoutCount
        ? 'JSON is ready. Some images could not be checked. Your selections are unchanged.'
        : 'JSON is ready to copy or download.',
      result.deadCount || result.timeoutCount ? 'warn' : 'good',
    );
  } catch (error) {
    if (runId !== healthCheckRunId) return;
    byId('healthSummary').textContent = 'Export could not be prepared.';
    setStatus(
      'exportStatus',
      'Could not prepare a badge image: ' +
        error.message +
        ' Return to the editor, check the image URL, and try again.',
      'danger',
    );
  }
}

async function copyJsonCode() {
  const json = byId('jsonCodeOutput').value;
  if (!json) return;
  try {
    await navigator.clipboard.writeText(json);
    setStatus('exportStatus', 'JSON code copied to clipboard.', 'good');
  } catch {
    const output = byId('jsonCodeOutput');
    output.focus();
    output.select();
    setStatus('exportStatus', 'Clipboard was blocked. JSON code is selected for manual copy.', 'warn');
  }
}

function handlePastebinConvert() {
  try {
    const rawUrl = convertPastebinToRawUrl(byId('pastebinConvertInput').value);
    byId('pastebinConvertOutput').value = rawUrl;
    setStatus('linkStatus', 'Converted Pastebin URL to raw format.', 'good');
  } catch (error) {
    byId('pastebinConvertOutput').value = '';
    setStatus('linkStatus', error.message, 'warn');
  }
}
async function copyPastebinRawUrl() {
  const output = byId('pastebinConvertOutput').value.trim();
  if (!output) {
    setStatus('linkStatus', 'Convert a Pastebin URL first.', 'warn');
    return;
  }
  try {
    await navigator.clipboard.writeText(output);
    setStatus('linkStatus', 'Raw Pastebin URL copied.', 'good');
  } catch {
    setStatus('linkStatus', 'Clipboard was blocked. Copy the raw URL manually.', 'warn');
  }
}

byId('copyJsonCode').addEventListener('click', copyJsonCode);
byId('downloadJsonCode').addEventListener('click', () => {
  const json = byId('jsonCodeOutput').value;
  if (!json) return;
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'badger-badges.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
byId('convertPastebinBtn').addEventListener('click', handlePastebinConvert);
byId('copyPastebinRawBtn').addEventListener('click', copyPastebinRawUrl);
