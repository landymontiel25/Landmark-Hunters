import { distanceMeters } from './geo';

// Two places can share one coordinate (Matilda and Five5eeds are in the
// same building, and OpenStreetMap maps only one point there). Drawn as
// they are, one pin hides the other. fanOutPins finds every group of pins
// within `withinMeters` of each other and spreads each group on a small
// circle of screen pixels around the true point, in id order, so each pin
// can be seen and tapped. Only the drawing moves: the marker's coordinate,
// popup, directions and check-in all keep the stored point.
//
// points: [{ id, lat, lng }]. Returns a Map of id -> [dx, dy] in screen
// pixels (y down) for the pins in a group; a pin alone isn't in the Map.
export const FAN_RADIUS_PX = 16;
export const FAN_WITHIN_METERS = 3;
// Pins are 30 px across; a group of many widens its circle so neighbors on
// it stay at least this far apart, center to center.
const MIN_GAP_PX = 32;
// About 3.3 m of latitude: points within FAN_WITHIN_METERS are always in
// the same or a neighboring cell.
const CELL_DEG = 0.00003;

export function fanOutPins(points, { radiusPx = FAN_RADIUS_PX, withinMeters = FAN_WITHIN_METERS } = {}) {
  const offsets = new Map();
  const n = points.length;
  if (n < 2) return offsets;

  // Union-find over pins in neighboring cells, so a chain of close pins is
  // one group.
  const parent = points.map((_, i) => i);
  const find = (i) => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  const cells = new Map();
  points.forEach((p, i) => {
    const cy = Math.floor(p.lat / CELL_DEG);
    // A degree of longitude shrinks toward the poles; widen the cell to match.
    const cx = Math.floor((p.lng * Math.cos((p.lat * Math.PI) / 180)) / CELL_DEG);
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        for (const j of cells.get(`${cy + dy},${cx + dx}`) || []) {
          const q = points[j];
          if (distanceMeters(p.lat, p.lng, q.lat, q.lng) <= withinMeters) parent[find(i)] = find(j);
        }
      }
    }
    const key = `${cy},${cx}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(i);
  });

  const groups = new Map();
  points.forEach((p, i) => {
    const root = find(i);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(p);
  });

  for (const group of groups.values()) {
    const size = group.length;
    if (size < 2) continue;
    const ids = group.map((p) => String(p.id)).sort();
    const r = Math.max(radiusPx, MIN_GAP_PX / 2 / Math.sin(Math.PI / size));
    // Start on the left and go round, so a pair sits side by side.
    ids.forEach((id, k) => {
      const a = Math.PI + (2 * Math.PI * k) / size;
      // `+ 0` turns a -0 from rounding into 0.
      offsets.set(id, [Math.round(r * Math.cos(a)) + 0, Math.round(r * Math.sin(a)) + 0]);
    });
  }
  return offsets;
}

// The same for a list of numbered stops (a trip, a plan): the offsets in
// stop order, null for a stop on its own. Stops at one point go round the
// circle in visit order, so 1 sits left of 2. Route lines keep the true
// points; only the numbered pins move.
export function fanOutStops(stops, options) {
  // Zero-padded so the ids sort in visit order.
  const id = (i) => String(i).padStart(6, '0');
  const offsets = fanOutPins(
    stops.map((s, i) => ({ id: id(i), lat: s.lat, lng: s.lng })),
    options
  );
  return stops.map((_, i) => offsets.get(id(i)) || null);
}
