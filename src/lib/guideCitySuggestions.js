import { PICKABLE_REGIONS, regionSearchText } from '../data/regions';

// The city names the Guides search suggests as the player types (owner,
// 2026-12-26): every app city whose name or other names (regionSearchText)
// contain the search, accents folded, names that start with it first, then
// the rest by name. At most MAX_SUGGESTIONS rows.
const fold = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

const MAX_SUGGESTIONS = 6;

export function guideCitySuggestions(query) {
  const q = fold(String(query || '').trim());
  if (!q) return [];
  const hits = PICKABLE_REGIONS.filter((r) => fold(regionSearchText(r)).includes(q));
  const starts = hits.filter((r) => fold(r.name).startsWith(q));
  const rest = hits.filter((r) => !fold(r.name).startsWith(q)).sort((a, b) => a.name.localeCompare(b.name));
  return [...starts, ...rest].slice(0, MAX_SUGGESTIONS);
}

export const foldGuideSearch = fold;
