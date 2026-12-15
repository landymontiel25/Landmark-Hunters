import { favoriteId } from './favorites';

// The live list with the pending overlay (FavoritesContext) on top: pending
// removes gone, pending saves added, newest first like the live list.
export function overlayFavorites(rows, pending) {
  if (!pending.size) return rows;
  const out = rows.filter((f) => {
    const p = pending.get(favoriteId(f.region, f.id));
    return !p || p.on;
  });
  const have = new Set(out.map((f) => favoriteId(f.region, f.id)));
  const added = [];
  for (const [key, p] of pending) {
    if (p.on && !have.has(key)) added.push(p.place);
  }
  // Newest first, like the live list.
  return added.length ? [...added.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0)), ...out] : out;
}
