import { useCallback, useEffect, useState } from 'react';

// Recently viewed places: the last places whose page you opened, newest
// first, at most MAX_RECENTLY_VIEWED. Kept on this device only
// (localStorage), one list per account (signed out uses 'anon'), so a
// shared phone never shows one account's places to another. Shown under
// the Places tab's search field while it's empty (RecentlyViewed.jsx), with
// Clear. Same guarded storage as recentSearches.js: when storage is
// unavailable the list just stays empty.

export const MAX_RECENTLY_VIEWED = 20;
const PREFIX = 'lh.recentlyViewed.v1.';
// Fired on this window when a list changes, so a screen already showing it
// (the Places tab) picks up a place opened since.
export const RECENTLY_VIEWED_EVENT = 'lh-recently-viewed';

export const recentlyViewedKey = (uid) => `${PREFIX}${uid || 'anon'}`;

const valid = (p) => p && typeof p.regionId === 'string' && p.regionId && typeof p.id === 'string' && p.id && typeof p.name === 'string';
const same = (a, b) => a.regionId === b.regionId && a.id === b.id;

export function getRecentlyViewed(uid) {
  try {
    const raw = localStorage.getItem(recentlyViewedKey(uid));
    if (!raw) return [];
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.filter(valid).slice(0, MAX_RECENTLY_VIEWED) : [];
  } catch {
    return [];
  }
}

function write(uid, list) {
  try {
    if (list.length) localStorage.setItem(recentlyViewedKey(uid), JSON.stringify(list));
    else localStorage.removeItem(recentlyViewedKey(uid));
  } catch {
    /* storage full or blocked: nothing is remembered */
  }
  try {
    window.dispatchEvent(new CustomEvent(RECENTLY_VIEWED_EVENT, { detail: { uid: uid || 'anon' } }));
  } catch {
    /* no window (tests without a DOM) */
  }
  return list;
}

// Opening a place again moves it to the top; the list never holds it twice.
export function addRecentlyViewed(uid, place) {
  const p = {
    regionId: String(place?.regionId ?? place?.region ?? ''),
    id: String(place?.id ?? ''),
    name: String(place?.name || '').slice(0, 200),
    viewedAt: Date.now(),
  };
  const list = getRecentlyViewed(uid);
  if (!valid(p) || !p.regionId || !p.id || !p.name) return list;
  return write(uid, [p, ...list.filter((x) => !same(x, p))].slice(0, MAX_RECENTLY_VIEWED));
}

export function removeRecentlyViewed(uid, place) {
  return write(uid, getRecentlyViewed(uid).filter((x) => !same(x, { regionId: String(place?.regionId), id: String(place?.id) })));
}

export function clearRecentlyViewed(uid) {
  return write(uid, []);
}

// The list for the signed-in account, kept in step with it and with places
// opened since (RECENTLY_VIEWED_EVENT).
export function useRecentlyViewed(uid) {
  const [items, setItems] = useState(() => getRecentlyViewed(uid));
  // Another account signed in: its own list, read while rendering (no
  // effect round trip).
  const [shownFor, setShownFor] = useState(uid);
  if (shownFor !== uid) {
    setShownFor(uid);
    setItems(getRecentlyViewed(uid));
  }
  useEffect(() => {
    const onChange = (e) => {
      if (!e?.detail || e.detail.uid === (uid || 'anon')) setItems(getRecentlyViewed(uid));
    };
    window.addEventListener(RECENTLY_VIEWED_EVENT, onChange);
    return () => window.removeEventListener(RECENTLY_VIEWED_EVENT, onChange);
  }, [uid]);
  const remove = useCallback((place) => setItems(removeRecentlyViewed(uid, place)), [uid]);
  const clear = useCallback(() => setItems(clearRecentlyViewed(uid)), [uid]);
  return { items, remove, clear };
}
