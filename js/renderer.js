// Badge layout and image processing adapted from Voidxo's Nuvio Badge Studio.
import { cssColor, optionalPadding, brightnessValue, isTransparentColor } from './model.js';
import { escapeHtml as esc } from './ui.js';

const tintCache = new Map();
const lastTintRenderCache = new Map();
const cleanImageCache = new Map();
const logoLumCache = new Map();

function isWhiteishColor(v) {
  v = (v || '').trim();
  return /^#(?:fff|ffffff)$/i.test(v) || /^#ff(?:fff|ffffff)$/i.test(v);
}

function streamKey(n) {
  return (n || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function autoWidth(f, big = false) {
  const mult = big ? 1.18 : 1;
  if (f._badgeWidth && +f._badgeWidth > 0) return Math.round(+f._badgeWidth * mult);
  const key = streamKey(f.name);
  if (f.groupId === 'gs') {
    const map = {
      netflix: 78,
      'prime video': 78,
      'apple tv+': 66,
      'disney+': 62,
      max: 82,
      hulu: 72,
      peacock: 62,
      'paramount+': 66,
      crave: 112,
      'crunchy roll': 70,
    };
    return Math.round((map[key] || 82) * mult);
  }
  if (f.groupId === 'gr') return Math.round(({ '4k': 42, '1080p': 56, '720p': 50 }[key] || 52) * mult);
  if (f.groupId === 'gc') return Math.round(44 * mult);
  if (f.groupId === 'ga')
    return Math.round(
      (/dts-hd ma/i.test(f.name) ? 86 : /dts|dolby|truehd|atmos|dd/i.test(f.name) ? 68 : 64) * mult,
    );
  if (f.groupId === 'gv')
    return Math.round((/imax enhanced/i.test(f.name) ? 92 : /dolby|dv/i.test(f.name) ? 70 : 76) * mult);
  if (f.groupId === 'ge') return Math.round(62 * mult);
  if (f.groupId === 'gl') return Math.round(48 * mult);
  return Math.round(74 * mult);
}

export function autoPadX(f) {
  const padding = optionalPadding(f._padX, 14);
  if (padding !== null) return padding;
  if (isFullBadgeSnapshot(f) || isInnerFaceSnapshotBadge(f)) return 0;
  const key = streamKey(f.name);
  if (f.groupId === 'gs') {
    const map = {
      'apple tv+': 2,
      'disney+': 2,
      peacock: 2,
      'paramount+': 2,
      crave: 2,
      'crunchy roll': 2,
      netflix: 4,
      'prime video': 4,
      max: 4,
      hulu: 4,
    };
    return map[key] ?? 4;
  }
  if (f.groupId === 'ga') return 3;
  if (f.groupId === 'gv') return 4;
  return 5;
}

export function autoPadY(f) {
  const padding = optionalPadding(f._padY, 10);
  if (padding !== null) return padding;
  if (isFullBadgeSnapshot(f) || isInnerFaceSnapshotBadge(f)) return 0;
  if (f.groupId === 'ga') return 4;
  return 3;
}

function isFullBadgeSnapshot(f) {
  return !!(
    f &&
    typeof f.imageURL === 'string' &&
    f.imageURL.startsWith('data:image/png') &&
    isTransparentColor(f.tagColor) &&
    isTransparentColor(f.borderColor)
  );
}

function isInnerFaceSnapshotBadge(f) {
  return !!(
    f &&
    f._innerFaceSnapshotBake &&
    typeof f.imageURL === 'string' &&
    /^data:image\/png/i.test(f.imageURL)
  );
}

export function makeBadgeHTML(f, big = false) {
  const hasImage = !!f.imageURL;
  const innerFace =
    isInnerFaceSnapshotBadge(f) && f._padX == null && f._padY == null && !f._logoColor && !f._manualTagColor;
  const snapshot = !innerFace && isFullBadgeSnapshot(f);
  const autoBg =
    hasImage &&
    !f._manualTagColor &&
    !innerFace &&
    (isWhiteishColor(f.tagColor) || isTransparentColor(f.tagColor));
  const width = hasImage || f._badgeWidth > 0 ? autoWidth(f, big) : 0;
  const scale = big ? 1.2 : 1;
  const style = [
    'height:' + (big ? 36 : 30) + 'px',
    'width:' + (width ? width + 'px' : 'auto'),
    'background:' + (snapshot || innerFace ? 'transparent' : cssColor(f.tagColor, '#1A1A1A')),
    'color:' + cssColor(f.textColor, '#fff'),
    'border:' + (snapshot ? '0' : '1px solid ' + cssColor(f.borderColor, 'transparent')),
    'padding:' + (hasImage ? autoPadY(f) * scale + 'px ' + autoPadX(f) * scale + 'px' : '0 10px'),
  ].join(';');

  const name = esc(f.name);
  if (!hasImage) return `<span class="nBadge textOnly" style="${style}" title="${name}">${name}</span>`;

  const brightness = f._logoBrightness ?? 1;
  const tint = f._logoColor;
  const cached = tint && lastTintRenderCache.get(`${f.imageURL}|${tint}|${brightness}`);
  const attributes = tint
    ? `class="tintImg" data-tint="${esc(tint)}" data-brightness="${esc(brightness)}"`
    : 'class="cleanImg"';
  return `<span class="nBadge${snapshot ? ' snapshotBadge' : ''}" ${autoBg ? 'data-auto-bg="1"' : ''} style="${style}" title="${name}">
    <img ${attributes} src="${esc(cached || f.imageURL)}" data-src="${esc(f.imageURL)}" alt="${name}" referrerpolicy="no-referrer">
  </span>`;
}

function hexToRgb(hexStr) {
  hexStr = (hexStr || '#ffffff').replace('#', '').trim();
  if (hexStr.length === 3)
    hexStr = hexStr
      .split('')
      .map((x) => x + x)
      .join('');
  const nVal = parseInt(hexStr, 16);
  return { r: (nVal >> 16) & 255, g: (nVal >> 8) & 255, b: nVal & 255 };
}

function armImageTimeout(img, ms = 8000) {
  const timer = setTimeout(() => {
    const onError = img.onerror;
    img.onload = null;
    img.onerror = null;
    if (onError) onError(new Event('error'));
  }, ms);
  img.addEventListener('load', () => clearTimeout(timer), { once: true });
  img.addEventListener('error', () => clearTimeout(timer), { once: true });
}
function loadCanvasImage(src, triedProxy = false) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => {
      if (!triedProxy && !String(src || '').startsWith('data:')) {
        loadCanvasImage(proxyImageUrl(src), true).then(resolve).catch(reject);
      } else {
        reject(new Error('Could not load image.'));
      }
    };
    armImageTimeout(img);
    img.src = src;
  });
}

function proxyImageUrl(src) {
  try {
    const u = new URL(src, window.location.href);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return src;
    return 'https://images.weserv.nl/?url=' + encodeURIComponent(u.href.replace(/^https?:\/\//, ''));
  } catch (e) {
    return src;
  }
}

async function applyCleanImageBackgrounds(root = document) {
  const imgs = Array.from(root.querySelectorAll('img.cleanImg'));
  for (const img of imgs) {
    const src = img.dataset.src;
    if (!img.isConnected || !src || img.src.startsWith('data:image/')) continue;
    const dataUrl = await cleanLogoBackgroundToDataURL(src);
    if (img.isConnected && img.dataset.src === src && dataUrl !== src) img.src = dataUrl;
  }
}

function imageAverageLuminance(src) {
  if (logoLumCache.has(src)) return logoLumCache.get(src);
  const promise = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0);
        const d = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        let sum = 0,
          count = 0;
        for (let i = 0; i < d.length; i += 4) {
          const a = d[i + 3];
          if (a < 24) continue;
          const lum = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
          sum += lum * (a / 255);
          count += a / 255;
        }
        resolve(count ? sum / count : 0);
      } catch (e) {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    armImageTimeout(img);
    img.src = src;
  });
  logoLumCache.set(src, promise);
  return promise;
}

async function applyAdaptiveBadgeBackgrounds(root = document) {
  const badges = Array.from(root.querySelectorAll('.nBadge[data-auto-bg="1"]'));
  for (const badge of badges) {
    const img = badge.querySelector('img');
    const src = img?.dataset?.src || img?.src;
    if (!badge.isConnected || !src) continue;
    const lum = await imageAverageLuminance(src);
    if (lum === null) continue;
    if (lum > 150) badge.classList.add('autoDarkBg');
    else badge.classList.remove('autoDarkBg');
  }
}

function applyLogoTints(root = document) {
  root.querySelectorAll('img.tintImg').forEach(async (img) => {
    const src = img.dataset.src;
    const tint = img.dataset.tint;
    const brightness = img.dataset.brightness || 1;
    if (!src || !tint) return;
    const dataUrl = await tintLogoToDataURL(src, tint, brightness);
    if (
      img.isConnected &&
      img.dataset.src === src &&
      img.dataset.tint === tint &&
      img.dataset.brightness === brightness
    ) {
      img.src = dataUrl;
      lastTintRenderCache.set(src + '|' + tint + '|' + brightness, dataUrl);
    }
  });
}

export function processRenderedBadgeImages(root = document) {
  applyCleanImageBackgrounds(root);
  applyLogoTints(root);
  applyAdaptiveBadgeBackgrounds(root);
}

async function loadInnerFaceLogoImage(f) {
  let src = f.imageURL;
  if (f._logoColor) {
    try {
      src = await tintLogoToDataURL(f.imageURL, f._logoColor, f._logoBrightness ?? 1);
    } catch (e) {
      src = f.imageURL;
    }
  }
  if (!f._logoColor && !src.startsWith('data:')) src = await cleanLogoBackgroundToDataURL(src);
  return await loadCanvasImage(src);
}

async function bakeInnerFacePng(f) {
  const cssW = Math.max(1, Math.round(autoWidth(f, false) || 74));
  const cssH = 30;
  const scale = 3;

  const out = document.createElement('canvas');
  out.width = cssW * scale;
  out.height = cssH * scale;
  const ctx = out.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.clearRect(0, 0, out.width, out.height);

  let bg = cssColor(f.tagColor || '#1A1A1A', '#1A1A1A');
  if (
    !f._manualTagColor &&
    !isFullBadgeSnapshot(f) &&
    (isWhiteishColor(f.tagColor) || isTransparentColor(bg))
  ) {
    const luminance = await imageAverageLuminance(f.imageURL);
    if (luminance > 150) bg = '#090b10';
  }

  const faceInsetX = 1.15 * scale;
  const faceInsetY = 1.15 * scale;
  const faceW = Math.max(1, out.width - faceInsetX * 2);
  const faceH = Math.max(1, out.height - faceInsetY * 2);
  const faceRadius = Math.max(1, 6.2 * scale);

  ctx.beginPath();
  let r = faceRadius;
  let x = faceInsetX,
    y = faceInsetY,
    w = faceW,
    h = faceH;
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();

  ctx.fillStyle = bg;
  ctx.fill();

  const img = await loadInnerFaceLogoImage(f);
  const iw = img.naturalWidth || img.width || 1;
  const ih = img.naturalHeight || img.height || 1;

  const padX = Math.max(0, Number(autoPadX(f) || 0));
  const padY = Math.max(0, Number(autoPadY(f) || 0));

  const contentInsetX = (padX + 0.9) * scale;
  const contentInsetY = (padY + 0.85) * scale;
  const innerX = Math.max(faceInsetX, contentInsetX);
  const innerY = Math.max(faceInsetY, contentInsetY);
  const innerW = Math.max(1, out.width - innerX * 2);
  const innerH = Math.max(1, out.height - innerY * 2);

  const fit = Math.min(innerW / iw, innerH / ih);
  const drawW = Math.max(1, iw * fit);
  const drawH = Math.max(1, ih * fit);
  const drawX = innerX + (innerW - drawW) / 2;
  const drawY = innerY + (innerH - drawH) / 2;

  ctx.drawImage(img, drawX, drawY, drawW, drawH);
  return out;
}

async function bakeInnerFaceForFilter(f) {
  const canvas = await bakeInnerFacePng(f);

  f.imageURL = canvas.toDataURL('image/png');
  f.tagColor = '#00000000';
}

function needsInnerFaceBake(f) {
  return !!(
    f &&
    f.imageURL &&
    (f._manualTagColor || f._logoColor || (+f._badgeWidth || 0) > 0 || f._padX != null || f._padY != null)
  );
}

function cleanExportFilter(f) {
  const {
    _badgeWidth,
    _padX,
    _padY,
    _logoColor,
    _logoBrightness,
    _manualTagColor,
    _innerFaceSnapshotBake,
    ...rest
  } = f;
  return rest;
}

export async function prepareExportFilter(filter) {
  const copy = { ...filter };
  if (needsInnerFaceBake(copy)) await bakeInnerFaceForFilter(copy);
  return cleanExportFilter(copy);
}

// Only clear edge-connected pixels, preserving details inside the logo.
function clearBackground(pixels, w, h, tint) {
  const samples = [];
  const cx = Math.floor(w / 2),
    cy = Math.floor(h / 2);
  for (const [x, y] of [
    [0, 0],
    [w - 1, 0],
    [0, h - 1],
    [w - 1, h - 1],
    [cx, 0],
    [cx, h - 1],
    [0, cy],
    [w - 1, cy],
  ]) {
    const i = (y * w + x) * 4;
    if (pixels[i + 3] > 40) samples.push(pixels.subarray(i, i + 3));
  }
  if (samples.length < 2) return false;
  const bg = [0, 1, 2].map((i) => samples.reduce((sum, p) => sum + p[i], 0) / samples.length);
  const luminance = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const light = luminance(bg);
  const variance = samples.reduce((sum, p) => sum + Math.abs(luminance(p) - light), 0) / samples.length;
  if (!tint && (Math.max(...bg) - Math.min(...bg) >= 24 || (light >= 45 && light <= 210 && variance >= 8)))
    return false;

  const threshold = tint ? (light > 210 ? 55 : 48) : light > 210 ? 52 : 44;
  const visited = new Uint8Array(w * h);
  const queue = [];
  function visit(x, y) {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const pos = y * w + x,
      i = pos * 4;
    if (visited[pos]) return;
    visited[pos] = 1;
    if (
      pixels[i + 3] >= 24 &&
      Math.hypot(pixels[i] - bg[0], pixels[i + 1] - bg[1], pixels[i + 2] - bg[2]) >= threshold
    )
      return;
    queue.push(pos);
  }
  for (let x = 0; x < w; x++) {
    visit(x, 0);
    visit(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    visit(0, y);
    visit(w - 1, y);
  }
  let removed = 0;
  for (const pos of queue) {
    const x = pos % w,
      y = Math.floor(pos / w);
    if (pixels[pos * 4 + 3]) removed++;
    pixels[pos * 4 + 3] = 0;
    visit(x + 1, y);
    visit(x - 1, y);
    visit(x, y + 1);
    visit(x, y - 1);
  }
  return removed >= 8;
}

async function transformImage(src, tint, brightness = 1) {
  try {
    const image = await loadCanvasImage(src);
    const canvas = document.createElement('canvas');
    const w = (canvas.width = image.naturalWidth);
    const h = (canvas.height = image.naturalHeight);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(image, 0, 0);
    const frame = ctx.getImageData(0, 0, w, h);
    const d = frame.data;
    let transparent = 0,
      edge = 0,
      original = 0;
    for (let p = 0; p < w * h; p++) {
      const alpha = d[p * 4 + 3];
      if (alpha > 20) original++;
      if (alpha >= 24) continue;
      transparent++;
      if (p < w || p >= w * (h - 1)) edge++;
      if (p % w === 0 || p % w === w - 1) edge++;
    }
    const cutout = tint && transparent > 0.2 * w * h && edge > 0.55 * (2 * w + 2 * h);
    if (!cutout) {
      const changed = clearBackground(d, w, h, tint);
      if (!changed && !tint) return src;
    }
    const color = tint && hexToRgb(tint);
    let remaining = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < (tint ? 8 : 21)) continue;
      remaining++;
      if (!tint) continue;
      const boost = brightness * (cutout ? 1 : Math.max(d[i], d[i + 1], d[i + 2]) / 255);
      d[i] = Math.round(color.r * boost);
      d[i + 1] = Math.round(color.g * boost);
      d[i + 2] = Math.round(color.b * boost);
    }
    if (remaining < (tint ? 8 : 12) || (!tint && remaining < original * 0.025)) return src;
    ctx.putImageData(frame, 0, 0);
    return canvas.toDataURL('image/png');
  } catch {
    return src;
  }
}

function tintLogoToDataURL(src, tint, brightness) {
  const key = `${src}|${tint}|${brightness}`;
  if (!tintCache.has(key)) {
    if (tintCache.size >= 100) {
      const oldest = tintCache.keys().next().value;
      tintCache.delete(oldest);
      lastTintRenderCache.delete(oldest);
    }
    tintCache.set(key, transformImage(src, tint, brightnessValue(brightness)));
  }
  return tintCache.get(key);
}

function cleanLogoBackgroundToDataURL(src) {
  if (!cleanImageCache.has(src)) cleanImageCache.set(src, transformImage(src));
  return cleanImageCache.get(src);
}

export function renderBadges(container, badges, big = false) {
  container.innerHTML = badges.map((b) => makeBadgeHTML(b, big)).join('');
  processRenderedBadgeImages(container);
}
