import { distanceMeters } from './geo';
import { topLandmarksOrder } from './topRated';

// The planner's pick list order and its pages (owner, 2026-12-16). Pure: the
// picks are kept by id elsewhere, and the trip takes them in the
// recommended order, whatever order the list shows.
//
// Two orders, a segmented control above the list:
// - 'near' (the default): nearest first from where you are. With no origin
//   (no fix yet, location off, or a fix far from the city) the options stay
//   in their recommended order.
// - 'reviews': most Google reviews first, stars break a tie, then the places
//   Google has no answer for, A to Z (topRated.js topLandmarksOrder). With no
//   answers yet (google is null) the options stay in their recommended
//   order.
export const PICK_ORDERS = ['near', 'reviews'];

// How many cards one page shows.
export const PICK_PAGE_SIZE = 20;

const isPoint = (p) => !!p && Number.isFinite(p.lat) && Number.isFinite(p.lng);

// options: the recommended list. origin: { lat, lng } or null. google:
// { [landmarkId]: { google: { rating, count } } } or null. Returns a new
// array, or `options` itself when the order keeps it.
export function orderPicker(options = [], order = 'near', { origin = null, google = null } = {}) {
  if (order === 'near' && isPoint(origin)) {
    // Places without a point keep their order, after the rest. Ties keep the
    // recommended order (sort is stable).
    const away = new Map(options.map((l) => [l, isPoint(l) ? distanceMeters(origin.lat, origin.lng, l.lat, l.lng) : Infinity]));
    return [...options].sort((a, b) => away.get(a) - away.get(b));
  }
  if (order === 'reviews' && google) return topLandmarksOrder(options, google);
  return options;
}

// How many pages `total` items fill (at least 1).
export function pageCount(total, size = PICK_PAGE_SIZE) {
  return Math.max(1, Math.ceil((Number(total) || 0) / size));
}

// The items on page `page` (1-based), clamped to the pages there are.
export function pageSlice(list = [], page = 1, size = PICK_PAGE_SIZE) {
  const n = Math.min(Math.max(1, Math.floor(page) || 1), pageCount(list.length, size));
  return list.slice((n - 1) * size, n * size);
}

// The page buttons to show: the first, the last, and the pages around the
// current one; 'gap' where pages are left out. 1 … 4 5 6 … 50.
export function pageNumbers(page, total, around = 1) {
  if (total <= 1) return [1];
  const keep = new Set([1, total]);
  for (let p = page - around; p <= page + around; p += 1) if (p >= 1 && p <= total) keep.add(p);
  const out = [];
  let last = 0;
  for (const p of [...keep].sort((a, b) => a - b)) {
    // A single missing page shows as its number, not a gap.
    if (p - last === 2) out.push(last + 1);
    else if (p - last > 2) out.push('gap');
    out.push(p);
    last = p;
  }
  return out;
}
