export function toRawGitHubUrl(input) {
  let url;
  try {
    url = new URL(input);
  } catch {
    return input;
  }
  if (url.hostname === 'github.com') {
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts.length >= 5 && parts[2] === 'blob') {
      const owner = parts[0];
      const repo = parts[1];
      const branch = parts[3];
      const path = parts.slice(4).join('/');
      return `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${path}`;
    }
  }
  if (url.hostname === 'raw.githubusercontent.com') {
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts.length >= 5 && parts[2] === 'refs' && parts[3] === 'heads') {
      const owner = parts[0];
      const repo = parts[1];
      const branch = parts[4];
      const path = parts.slice(5).join('/');
      return `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${path}`;
    }
  }
  if (url.hostname === 'gist.github.com') {
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts.length >= 2) {
      const username = parts[0];
      const gistId = parts[1];
      return `https://gist.githubusercontent.com/${username}/${gistId}/raw/`;
    }
  }
  if (url.hostname === 'gist.githubusercontent.com') {
    const pathname = url.pathname.replace(/\/raw\/[a-f0-9]{40}\//i, '/raw/');
    return `https://gist.githubusercontent.com${pathname}${url.search}${url.hash}`;
  }
  return input;
}

function parseRawGitHubParts(input) {
  let url;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  if (url.hostname !== 'raw.githubusercontent.com') {
    return null;
  }
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length < 4) {
    return null;
  }
  if (parts[2] === 'refs' && parts[3] === 'heads' && parts.length >= 6) {
    return {
      owner: parts[0],
      repo: parts[1],
      branch: parts[4],
      path: parts.slice(5).join('/'),
    };
  }
  return {
    owner: parts[0],
    repo: parts[1],
    branch: parts[2],
    path: parts.slice(3).join('/'),
  };
}

function buildCandidateUrls(input) {
  const normalized = toRawGitHubUrl(input);
  const candidates = [];
  const add = (url) => {
    if (url && !candidates.includes(url)) {
      candidates.push(url);
    }
  };
  add(normalized);
  const rawParts = parseRawGitHubParts(normalized);
  if (rawParts) {
    add(`https://cdn.jsdelivr.net/gh/${rawParts.owner}/${rawParts.repo}@${rawParts.branch}/${rawParts.path}`);
  }
  // Pastebin can fail direct CORS in some browsers; this mirror often works for JSON text fetch.
  try {
    const parsed = new URL(normalized);
    if (parsed.hostname === 'pastebin.com') {
      add(`https://r.jina.ai/http://${parsed.host}${parsed.pathname}`);
    }
    if (parsed.hostname === 'hastebin.com') {
      const path = parsed.pathname || '';
      const shareMatch = path.match(/^\/share\/([^/?#]+)/i);
      if (shareMatch) {
        const keyWithExt = shareMatch[1];
        const keyNoExt = keyWithExt.replace(/\.[a-z0-9_-]+$/i, '');
        add(`https://hastebin.com/raw/${keyWithExt}`);
        add(`https://hastebin.com/${keyWithExt}`);
        if (keyNoExt && keyNoExt !== keyWithExt) {
          add(`https://hastebin.com/raw/${keyNoExt}`);
          add(`https://hastebin.com/${keyNoExt}`);
        }
      }
      add(`https://r.jina.ai/http://${parsed.host}${parsed.pathname}`);
    }
  } catch {
    // Ignore URL parsing issues and keep existing candidates.
  }
  // Fallback: try the original input URL itself (e.g. if it has a required commit hash)
  add(input);
  try {
    const parsed = new URL(input);
    if (
      parsed.hostname === 'gist.githubusercontent.com' ||
      parsed.hostname === 'pastebin.com' ||
      parsed.hostname === 'hastebin.com'
    ) {
      add(`https://r.jina.ai/http://${parsed.host}${parsed.pathname}`);
    }
  } catch {}
  return candidates;
}

function looksLikeHtml(text) {
  const trimmed = text.trim().slice(0, 300).toLowerCase();
  return trimmed.startsWith('<!doctype') || trimmed.startsWith('<html');
}

export function tryParsePossiblyWrappedJson(text) {
  const raw = String(text || '').trim();
  if (!raw) {
    throw new Error('Empty response.');
  }
  try {
    return JSON.parse(raw);
  } catch {
    // Try to repair minor JSON syntax errors like missing commas
    try {
      const repaired = raw.replace(/([^,\s{\[][\s\r\n]*)("[^"]+"\s*:)/g, '$1,$2');
      return JSON.parse(repaired);
    } catch {
      // Continue to wrapped extraction below.
    }
  }
  const candidates = [];
  const firstObj = raw.indexOf('{');
  const lastObj = raw.lastIndexOf('}');
  if (firstObj >= 0 && lastObj > firstObj) {
    candidates.push(raw.slice(firstObj, lastObj + 1));
  }
  const firstArr = raw.indexOf('[');
  const lastArr = raw.lastIndexOf(']');
  if (firstArr >= 0 && lastArr > firstArr) {
    candidates.push(raw.slice(firstArr, lastArr + 1));
  }
  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch {
      // Try next candidate.
    }
  }
  throw new Error('Response did not contain valid JSON.');
}

export async function loadJsonWithFallback(url) {
  const candidates = buildCandidateUrls(url);
  let lastError = null;
  for (const candidate of candidates) {
    try {
      const res = await fetch(candidate, { cache: 'no-store', signal: AbortSignal.timeout(12000) });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const text = await res.text();
      if (looksLikeHtml(text)) {
        throw new Error('Link returned HTML, not JSON.');
      }
      const parsed = tryParsePossiblyWrappedJson(text);
      return { json: parsed, usedUrl: candidate };
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(lastError?.message || 'Failed to load JSON from URL.');
}

export function convertPastebinToRawUrl(input) {
  const raw = String(input || '').trim();
  if (!raw) {
    throw new Error('Paste a Pastebin URL or key first.');
  }
  const keyPattern = /^[a-zA-Z0-9]{6,12}$/;
  if (keyPattern.test(raw)) {
    return `https://pastebin.com/raw/${raw}`;
  }
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error("That doesn't look like a valid URL or Pastebin key.");
  }
  if (!/(^|\.)pastebin\.com$/i.test(parsed.hostname)) {
    throw new Error('Please use a pastebin.com URL.');
  }
  const parts = parsed.pathname.split('/').filter(Boolean);
  if (!parts.length) {
    throw new Error('Pastebin URL is missing the key.');
  }
  if (parts[0].toLowerCase() === 'raw' && parts[1]) {
    return `https://pastebin.com/raw/${parts[1]}`;
  }
  return `https://pastebin.com/raw/${parts[0]}`;
}
