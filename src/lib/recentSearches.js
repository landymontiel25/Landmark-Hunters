import { useCallback, useEffect, useState } from 'react';

// Recent searches, per search field and per account (item 7). A search is
// remembered when it's submitted (Enter) or when you pick one of its
// results, never on each keystroke. Kept on this device (localStorage), one
// list per field per uid, so a shared phone never shows one account's
// searches to another; signed out uses its own 'anon' list. Storage can be
// unavailable (private mode, quota, blocked site data): every access is
// guarded, and the lists then just stay empty.

export const MAX_RECENT = 8;
const PREFIX = 'lh.recent.v1.';

export const recentKey = (field, uid) => `${PREFIX}${field}.${uid || 'anon'}`;

const clean = (term) => (typeof term === 'string' ? term.trim().replace(/\s+/g, ' ') : '');
const same = (a, b) => a.toLowerCase() === b.toLowerCase();

export function getRecent(field, uid) {
  try {
    const raw = localStorage.getItem(recentKey(field, uid));
    if (!raw) return [];
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.filter((t) => typeof t === 'string' && t).slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

function write(field, uid, list) {
  try {
    if (list.length) localStorage.setItem(recentKey(field, uid), JSON.stringify(list));
    else localStorage.removeItem(recentKey(field, uid));
  } catch {
    /* storage full or blocked: nothing is remembered */
  }
  return list;
}

// Most recent first; the same words in any case count once (the newest
// spelling wins).
export function addRecent(field, uid, term) {
  const t = clean(term);
  const list = getRecent(field, uid);
  if (!t) return list;
  return write(field, uid, [t, ...list.filter((x) => !same(x, t))].slice(0, MAX_RECENT));
}

export function removeRecent(field, uid, term) {
  const t = clean(term);
  return write(field, uid, getRecent(field, uid).filter((x) => !same(x, t)));
}

export function clearRecent(field, uid) {
  return write(field, uid, []);
}

// The list for one field, kept in step with the signed-in account.
export function useRecentSearches(field, uid) {
  const [items, setItems] = useState(() => getRecent(field, uid));
  useEffect(() => {
    setItems(getRecent(field, uid));
  }, [field, uid]);
  const add = useCallback((term) => setItems(addRecent(field, uid, term)), [field, uid]);
  const remove = useCallback((term) => setItems(removeRecent(field, uid, term)), [field, uid]);
  const clear = useCallback(() => setItems(clearRecent(field, uid)), [field, uid]);
  return { items, add, remove, clear };
}
