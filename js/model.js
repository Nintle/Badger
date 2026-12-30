export function normalize(input) {
  const groupsRaw = Array.isArray(input?.groups) ? input.groups : [];
  const filtersRaw = Array.isArray(input?.filters) ? input.filters : [];
  const groups = groupsRaw.map((g, idx) => ({
    ...g,
    id: String(g?.id || `g-${idx + 1}`),
    name: String(g?.name || `Category ${idx + 1}`),
    color: String(g?.color || '#FFCC00'),
    borderColor: String(g?.borderColor || '#00000000'),
    isExpanded: Boolean(g?.isExpanded),
  }));
  const firstGroupId = groups[0]?.id || '';
  const filters = filtersRaw.map((f, idx) => {
    const id = String(f?.id || `f-${idx + 1}`);
    const tagColor = String(f?.tagColor || '#00000000');
    const borderColor = String(f?.borderColor || '#00000000');
    return {
      ...f,
      id,
      name: String(f?.name || `Badge ${idx + 1}`),
      groupId: String(f?.groupId || firstGroupId),
      isEnabled: f?.isEnabled === undefined || Boolean(f.isEnabled),
      tagColor,
      textColor: String(f?.textColor || '#FFFFFF'),
      borderColor,
      tagStyle:
        String(f?.tagStyle || 'filled') === 'filled and bordered'
          ? 'filled'
          : String(f?.tagStyle || 'filled'),
      imageURL: String(f?.imageURL || ''),
      _badgeWidth: parseInt(f?._badgeWidth || 0, 10) || 0,
      _padX: optionalPadding(f?._padX, 14),
      _padY: optionalPadding(f?._padY, 10),
      _logoColor: String(f?._logoColor || ''),
      _logoBrightness: brightnessValue(f?._logoBrightness),
      _manualTagColor: Boolean(f?._manualTagColor),
      _innerFaceSnapshotBake: Boolean(f?._innerFaceSnapshotBake),
    };
  });
  return { groups, filters };
}

export function makeUniqueId(seed, existingIds, fallbackPrefix) {
  const normalizedSeed = String(seed || '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .replace(/^-+/, '')
    .toLowerCase();
  const base = normalizedSeed || `${fallbackPrefix}-${existingIds.size + 1}`;
  let candidate = base;
  let counter = 2;
  while (existingIds.has(candidate)) {
    candidate = `${base}-${counter}`;
    counter += 1;
  }
  existingIds.add(candidate);
  return candidate;
}

export function normalizeSingleBadge(input, groupId, filters) {
  const source = input && typeof input === 'object' ? input : null;
  if (!source || Array.isArray(source)) {
    throw new Error('Badge JSON must be an object.');
  }
  const existingFilterIds = new Set(filters.map((f) => f.id));
  const badgeName =
    String(source.name || source.label || source.title || 'Imported Badge').trim() || 'Imported Badge';
  const badgeId = makeUniqueId(String(source.id || badgeName), existingFilterIds, 'badge');
  return {
    id: badgeId,
    name: badgeName,
    groupId,
    imageURL: String(source.imageURL || source.imageUrl || source.icon || source.url || ''),
    isEnabled: source.isEnabled !== false,
    pattern: String(source.pattern || source.regex || ''),
    tagColor: String(source.tagColor || source.fillColor || '#00000000'),
    textColor: String(source.textColor || '#FFFFFF'),
    borderColor: String(source.borderColor || '#00000000'),
    tagStyle:
      String(source.tagStyle || 'filled') === 'filled and bordered'
        ? 'filled'
        : String(source.tagStyle || 'filled'),
  };
}

export function isTransparentColor(input) {
  if (typeof input !== 'string') return true;
  const v = input.trim().toLowerCase();
  if (!v || v === '#0000' || v === 'transparent' || v === '#00000000') return true;
  const hex8 = v.match(/^#([0-9a-f]{8})$/i);
  if (hex8 && hex8[1].slice(0, 2) === '00') {
    return true;
  }
  const rgba = v.match(/^rgba\((\d+),\s*(\d+),\s*(\d+),\s*(\d*\.?\d+)\)$/i);
  if (rgba && Number(rgba[4]) <= 0) {
    return true;
  }
  return false;
}

export function isFilterFilled(filter) {
  return !isTransparentColor(filter.tagColor);
}

export function isFilterBordered(filter) {
  return !isTransparentColor(filter.borderColor);
}

export function extractHexColor(input) {
  if (typeof input !== 'string') return '#FFCC00';
  const v = input.trim();
  const hex3 = v.match(/^#([0-9a-f]{3})$/i);
  if (hex3) {
    const [r, g, b] = hex3[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  const hex6 = v.match(/^#([0-9a-f]{6})$/i);
  if (hex6) {
    return `#${hex6[1]}`.toUpperCase();
  }
  const hex8 = v.match(/^#([0-9a-f]{8})$/i);
  if (hex8) {
    // Badge templates store eight-digit colors as AARRGGBB, matching cssColor().
    return `#${hex8[1].slice(2, 8)}`.toUpperCase();
  }
  return '#FFCC00';
}

export function normalizePatternToRegex(pattern) {
  if (typeof pattern !== 'string' || !pattern.trim()) return null;
  let source = pattern.trim();
  let flags = '';
  if (/^\(\?i\)/i.test(source)) {
    flags = 'i';
    source = source.replace(/^\(\?i\)/i, '');
  }
  try {
    return new RegExp(source, flags);
  } catch {
    const relaxed = source.replace(/\(\?[a-z-]+\)/gi, '');
    try {
      return new RegExp(relaxed, flags || 'i');
    } catch {
      return null;
    }
  }
}

export function filterMatchesPreviewText(filter, previewText) {
  if (!filter?.isEnabled) return false;
  const text = String(previewText || '');
  const textLower = text.toLowerCase();
  const textLoose = textLower.replace(/[^a-z0-9]+/g, ' ');
  const filterDescriptor = `${String(filter.name || '')} ${String(filter.pattern || '')}`.toLowerCase();
  const regex = normalizePatternToRegex(filter.pattern);
  if (regex) {
    try {
      return regex.test(text);
    } catch {
      // Ignore invalid regex runtime edge cases and fallback below.
    }
  }
  const name = String(filter.name || '').toLowerCase();
  const compactName = name.replace(/[^a-z0-9+]/g, '');
  const hasHdr10PlusHint = /(hdr10\+|hdr10plus|hdr10p)/i.test(textLower);
  const shouldSkipHdr10Fallback = compactName === 'hdr10' && hasHdr10PlusHint;
  if (!shouldSkipHdr10Fallback && name && textLower.includes(name)) {
    return true;
  }
  // Heuristic so generic preview text containing "dolby" still lights up Dolby-family audio badges.
  if (textLower.includes('dolby')) {
    if (/(dolby|truehd|atmos|ddp|dd\+|eac-?3|ac-?3|\bdd\b)/i.test(filterDescriptor)) {
      return true;
    }
  }
  // Heuristic so MultiLanguage/Multi Language/Dual Audio previews can light up multi-audio badges.
  const hasMultiHint =
    /(multilanguage|multi language|\bmulti\b|dual[\s._-]?audio)/i.test(textLower) ||
    /\bmulti\b|\blanguage\b/.test(textLoose);
  if (hasMultiHint) {
    if (/(multi|dual[\s._-]?audio|language)/i.test(filterDescriptor)) {
      return true;
    }
  }
  return false;
}

export function slugifyId(value, fallback) {
  const cleaned = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || fallback;
}

export function buildCompatibleTemplate(input) {
  const root = input && typeof input === 'object' ? input : null;
  if (!root) {
    throw new Error('Invalid JSON structure.');
  }
  if (Array.isArray(root.groups) && Array.isArray(root.filters)) {
    return { json: root, note: '' };
  }
  if (Array.isArray(root.filters)) {
    const groups = [];
    const groupMap = new Map();
    const normalizedFilters = root.filters.map((filter, idx) => {
      const originalGroupId = String(filter?.groupId || '').trim();
      const groupNameGuess =
        String(
          filter?.group || filter?.category || filter?.section || originalGroupId || 'Imported',
        ).trim() || 'Imported';
      const resolvedGroupId = originalGroupId || slugifyId(groupNameGuess, `g-${groupMap.size + 1}`);
      if (!groupMap.has(resolvedGroupId)) {
        groupMap.set(resolvedGroupId, {
          id: resolvedGroupId,
          name: groupNameGuess,
          color: '#FFCC00',
          borderColor: '#00000000',
          isExpanded: false,
        });
        groups.push(groupMap.get(resolvedGroupId));
      }
      return {
        ...filter,
        id: String(filter?.id || `f-${idx + 1}`),
        name: String(filter?.name || filter?.label || `Badge ${idx + 1}`),
        groupId: resolvedGroupId,
        imageURL: String(filter?.imageURL || filter?.imageUrl || filter?.icon || filter?.url || ''),
        isEnabled: filter?.isEnabled !== false,
        pattern: String(filter?.pattern || filter?.regex || ''),
      };
    });
    return {
      json: { groups, filters: normalizedFilters },
      note: 'Converted imported filters into editor categories.',
    };
  }
  const badgeList = Array.isArray(root.badges) ? root.badges : Array.isArray(root.items) ? root.items : null;
  if (badgeList) {
    const groups = [];
    const groupMap = new Map();
    const filters = badgeList
      .map((badge, idx) => {
        if (!badge || typeof badge !== 'object') {
          return null;
        }
        const name =
          String(badge.name || badge.label || badge.title || `Badge ${idx + 1}`).trim() || `Badge ${idx + 1}`;
        const categoryName =
          String(badge.group || badge.category || badge.section || 'Imported').trim() || 'Imported';
        const groupId = slugifyId(categoryName, `g-${groupMap.size + 1}`);
        if (!groupMap.has(groupId)) {
          const groupObj = {
            id: groupId,
            name: categoryName,
            color: '#FFCC00',
            borderColor: '#00000000',
            isExpanded: false,
          };
          groupMap.set(groupId, groupObj);
          groups.push(groupObj);
        }
        const filterId = slugifyId(String(badge.id || name), `f-${idx + 1}`);
        return {
          id: filterId,
          name,
          groupId,
          imageURL: String(badge.imageURL || badge.imageUrl || badge.image || badge.icon || badge.url || ''),
          isEnabled: badge.enabled !== false && badge.isEnabled !== false,
          pattern: String(badge.pattern || badge.regex || badge.match || ''),
          tagColor: String(badge.tagColor || badge.fillColor || badge.color || '#00000000'),
          textColor: String(badge.textColor || '#FFFFFF'),
          borderColor: String(badge.borderColor || '#00000000'),
          tagStyle:
            String(badge.tagStyle || 'filled') === 'filled and bordered'
              ? 'filled'
              : String(badge.tagStyle || 'filled'),
        };
      })
      .filter(Boolean);
    if (!filters.length) {
      throw new Error('Badge Studio data was found, but no badges could be imported.');
    }
    return { json: { groups, filters }, note: 'Converted Badge Studio export into Badger template format.' };
  }
  throw new Error('JSON is not in a supported import format.');
}

export function cssColor(v, fallback = '#000000') {
  v = (v || '').trim();
  if (/^#[0-9a-f]{8}$/i.test(v)) {
    const a = parseInt(v.slice(1, 3), 16) / 255;
    const r = parseInt(v.slice(3, 5), 16);
    const g = parseInt(v.slice(5, 7), 16);
    const b = parseInt(v.slice(7, 9), 16);
    return `rgba(${r},${g},${b},${Math.round(a * 1000) / 1000})`;
  }
  if (/^#[0-9a-f]{6}$/i.test(v) || /^#[0-9a-f]{3}$/i.test(v)) return v;
  return fallback;
}

export function optionalPadding(value, max) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(max, n)) : null;
}

export function brightnessValue(value) {
  const n = Number(value ?? 1);
  return Number.isFinite(n) ? Math.max(0, Math.min(2, n)) : 1;
}

function escapeRegexLiteral(s) {
  return (s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function matchTextToPattern(text) {
  const raw = (text || '').trim();
  if (!raw) return '(?i)';
  const parts = raw
    .split(/[\s._-]+/)
    .filter(Boolean)
    .map(escapeRegexLiteral);
  const joined = parts.join('[\\s._-]*');
  // A word boundary after a plus sign would miss "HDR10+.mkv".
  const end = /\w$/.test(raw) ? '\\b' : '(?!\\w)';
  return `(?i)\\b${joined}${end}`;
}

export function looksLikeRegex(s) {
  return /^\(\?i\)/.test(s || '') || /[\\[\]()?+*|^$]/.test(s || '');
}

export function orderedFilters({ groups, filters }) {
  const order = new Map(groups.map((group, i) => [group.id, i]));
  const rank = (filter) => order.get(filter.groupId) ?? groups.length;
  return [...filters].sort((a, b) => rank(a) - rank(b));
}

export function groupFilters(filters) {
  const groups = new Map();
  for (const filter of filters) {
    if (!groups.has(filter.groupId)) groups.set(filter.groupId, []);
    groups.get(filter.groupId).push(filter);
  }
  return groups;
}

export function newCategory(name, groups) {
  const id = makeUniqueId(name, new Set(groups.map((group) => group.id)), 'group');
  return { id, name, color: '#FFCC00', borderColor: '#00000000', isExpanded: false };
}

const remembered = new WeakMap();
export function rememberedColor(badge, key) {
  if (!isTransparentColor(badge[key])) return badge[key];
  return remembered.get(badge)?.[key] ?? (key === 'tagColor' ? '#1A1A1A' : '#FFFFFF');
}

export function updateColor(badge, key, value) {
  if (!remembered.has(badge)) remembered.set(badge, {});
  const colors = remembered.get(badge);
  if (isTransparentColor(value)) colors[key] = rememberedColor(badge, key);
  else colors[key] = value;
  badge[key] = value;
  if (key === 'tagColor') badge._manualTagColor = true;
  badge.tagStyle = !isFilterFilled(badge) && isFilterBordered(badge) ? 'bordered' : 'filled';
}

export function toggleColor(badge, key, enabled) {
  updateColor(badge, key, enabled ? rememberedColor(badge, key) : '#00000000');
}

export function duplicateGroup({ group, filters }, state) {
  const groupIds = new Set(state.groups.map((g) => g.id));
  const ids = new Set(state.filters.map((f) => f.id));
  const id = makeUniqueId(group.id || group.name, groupIds, 'group');
  return {
    group: { ...group, id, isExpanded: false },
    filters: filters.map((f) => ({ ...f, id: makeUniqueId(f.id || f.name, ids, 'filter'), groupId: id })),
  };
}

// Keep each badge's own initial appearance, independent of other loaded packs.
const styleKeys = [
  'tagColor',
  'borderColor',
  'textColor',
  'tagStyle',
  'imageURL',
  '_logoColor',
  '_logoBrightness',
  '_badgeWidth',
  '_padX',
  '_padY',
  '_manualTagColor',
  '_innerFaceSnapshotBake',
];
const originalStyles = new WeakMap();

export function rememberStyle(badge) {
  originalStyles.set(badge, Object.fromEntries(styleKeys.map((key) => [key, badge[key]])));
}

export function restoreStyle(badge) {
  Object.assign(badge, originalStyles.get(badge));
  remembered.delete(badge);
}
