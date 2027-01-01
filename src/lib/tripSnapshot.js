import { useEffect, useMemo } from 'react';

// The saved trip, readable in airplane mode (pre-launch, 2026-12-31). The
// trip itself (which stops, in what order) already lives on the phone
// (TripContext), but what a stop IS (its name, address, hours as last known,
// your note) comes from place packs and Firestore, which don't load offline.
// So every change to the trip, while online, keeps a copy of each city's
// stops here, and offline the Itinerary fills any stop it can't load from it
// and says so: "Offline, showing your saved trip from 3:42 PM".
// Kept per account (the key carries the uid), and cleared on sign-out and
// account deletion (accountDeletion.js), so one account's notes never show
// to another on a shared phone. Signed out, nothing is kept.

export const tripSnapshotKey = (uid) => (uid ? `lh.tripSnapshot.v1.${uid}` : null);

const text = (v, n) => (typeof v === 'string' && v.trim() ? v.slice(0, n) : null);
const num = (v) => (Number.isFinite(v) ? v : null);

// Only what the list needs, nothing that can't be stored (photos, Files).
export function snapshotStop(s, note = null) {
  return {
    id: String(s.id),
    name: text(s.name, 200) || '',
    address: text(s.address, 300),
    hours: text(s.hours, 300),
    lat: num(s.lat),
    lng: num(s.lng),
    note: text(note ?? s.note, 1000),
    external: s.external === true,
    categories: Array.isArray(s.categories) ? s.categories.slice(0, 12) : [],
    typicalMinutes: num(s.typicalMinutes),
  };
}

export function readTripSnapshots(uid) {
  const key = tripSnapshotKey(uid);
  if (!key) return {};
  try {
    const v = JSON.parse(localStorage.getItem(key) || 'null');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

export function readTripSnapshot(uid, regionId) {
  const s = regionId ? readTripSnapshots(uid)[regionId] : null;
  return s && Array.isArray(s.stops) ? s : null;
}

function writeAll(uid, all) {
  const key = tripSnapshotKey(uid);
  if (!key) return;
  try {
    if (Object.keys(all).length) localStorage.setItem(key, JSON.stringify(all));
    else localStorage.removeItem(key);
  } catch {
    /* storage full or blocked: the live trip still works */
  }
}

/**
 * Keeps one city's stops, in trip order. `ids` is the trip's order (every
 * stop id), `stops` what loaded. A stop that didn't load this time keeps its
 * last known copy, so a pack that's slow to arrive never wipes it.
 */
export function saveTripSnapshot(uid, regionId, ids, stops, { nowMs = Date.now(), notes = null } = {}) {
  if (!uid || !regionId) return;
  const all = readTripSnapshots(uid);
  const order = (ids || []).map(String);
  if (!order.length) {
    if (regionId in all) {
      delete all[regionId];
      writeAll(uid, all);
    }
    return;
  }
  const prev = new Map((all[regionId]?.stops || []).map((s) => [s.id, s]));
  const live = new Map((stops || []).map((s) => [String(s.id), s]));
  const kept = order
    .map((id) => {
      if (!live.has(id)) return prev.get(id);
      const s = snapshotStop(live.get(id), notes?.(id) ?? null);
      // A write that doesn't know the notes (TripContext) keeps the last ones.
      return s.note == null && prev.get(id)?.note ? { ...s, note: prev.get(id).note } : s;
    })
    .filter(Boolean);
  all[regionId] = { at: nowMs, stops: kept };
  writeAll(uid, all);
}

// Every city in the trip, from what the phone has now (TripContext calls it
// on each change). resolve(regionId) gives that city's loaded stops.
export function saveTripSnapshots(uid, trip, resolve, { nowMs = Date.now() } = {}) {
  if (!uid) return;
  const regions = new Set([...Object.keys(trip?.byRegion || {}), ...Object.keys(trip?.placesByRegion || {})]);
  for (const r of regions) saveTripSnapshot(uid, r, tripOrder(trip, r), resolve(r), { nowMs });
  // A city taken off the trip goes from the snapshot too.
  const all = readTripSnapshots(uid);
  let gone = false;
  for (const r of Object.keys(all)) {
    if (!regions.has(r)) {
      delete all[r];
      gone = true;
    }
  }
  if (gone) writeAll(uid, all);
}

// Every stop id in a city's trip: catalog stops, then places Mapr found.
export function tripOrder(trip, regionId) {
  const ids = [...(trip?.byRegion?.[regionId] || [])];
  for (const p of trip?.placesByRegion?.[regionId] || []) if (p?.id && !ids.includes(p.id)) ids.push(p.id);
  return ids;
}

// The stops to show: the live ones, plus a saved copy of any that didn't
// load (offline), each marked fromSnapshot. `used` is true when any came
// from the copy, so the screen can say so.
export function withSnapshot(regionId, ids, liveStops, snapshot) {
  const have = new Set((liveStops || []).map((s) => String(s.id)));
  const saved = new Map((snapshot?.stops || []).map((s) => [s.id, s]));
  const filled = (ids || [])
    .map(String)
    .filter((id) => !have.has(id) && saved.has(id))
    .map((id) => {
      const s = saved.get(id);
      return { ...s, regionId, images: [], facts: [], free: true, typicalMinutes: s.typicalMinutes ?? 45, fromSnapshot: true };
    });
  return { stops: filled.length ? [...(liveStops || []), ...filled] : liveStops || [], used: filled.length > 0 };
}

// "3:42 PM" today, "Dec 30, 3:42 PM" before that.
export function savedTripTime(atMs, nowMs = Date.now()) {
  if (!Number.isFinite(atMs)) return '';
  const d = new Date(atMs);
  // Some ICU versions put a narrow no-break space before AM/PM; one plain
  // space everywhere, so the line reads (and tests) the same on every engine.
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/[\u202f\u00a0]/g, ' ');
  if (new Date(nowMs).toDateString() === d.toDateString()) return time;
  return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${time}`;
}

export const offlineTripNote = (atMs, nowMs = Date.now()) =>
  Number.isFinite(atMs) ? `Offline, showing your saved trip from ${savedTripTime(atMs, nowMs)}.` : "Offline, showing your saved trip.";

/**
 * The Itinerary's view of one city. Online: keeps the copy fresh on every
 * change (the full stops, user-added places and their hours included).
 * Offline: fills what didn't load from the copy and, only when a stop
 * actually came from it, gives the note to show.
 */
export function useTripSnapshot({ uid, regionId, ids, stops, online, notes = null }) {
  const key = (ids || []).join('|');
  useEffect(() => {
    if (!online || !regionId || !uid) return;
    saveTripSnapshot(uid, regionId, ids, stops, { notes });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, uid, regionId, key, stops]);
  return useMemo(() => {
    if (online || !regionId || !uid) return { stops, note: null };
    const snap = readTripSnapshot(uid, regionId);
    const { stops: shown, used } = withSnapshot(regionId, ids, stops, snap);
    return { stops: shown, note: used ? offlineTripNote(snap.at) : null };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, uid, regionId, key, stops]);
}
