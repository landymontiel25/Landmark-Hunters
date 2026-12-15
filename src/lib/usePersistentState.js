import { useEffect, useRef, useState } from 'react';

// useState that survives closing the app. Drafts, half-filled forms,
// filters and searches are saved to this device (localStorage) as you type
// and restored when you come back. Storage can be unavailable (private
// mode, quota, blocked site data): every access is guarded, and the hook
// then behaves exactly like plain useState.
//
// key: include the user's uid for anything personal, so a shared device
// never shows one account's draft to another.
// ttlMs: drafts older than this are dropped instead of restored.

const PREFIX = 'lh.draft.v1.';

function read(key, ttlMs) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (!raw) return undefined;
    const { v, t } = JSON.parse(raw);
    if (ttlMs && Date.now() - t > ttlMs) {
      localStorage.removeItem(PREFIX + key);
      return undefined;
    }
    return v;
  } catch {
    return undefined;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify({ v: value, t: Date.now() }));
  } catch {
    /* storage full or blocked: keep working in memory */
  }
}

export function clearPersisted(key) {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch {
    /* ignore */
  }
}

export function readPersisted(key, ttlMs) {
  return read(key, ttlMs);
}

export function writePersisted(key, value) {
  write(key, value);
}

// A draft whose submit is still in flight (slow network). The stored copy is
// kept until the submit succeeds -- so a failure never loses it -- but screens
// that mount meanwhile must not present it as an "unsaved draft restored".
// Marks are counted per key, one per owner: markDraftSubmitting returns a
// token and unmarkDraftSubmitting(key, token) removes only that one, so two
// screens submitting the same draft (Quick Rate, a check-in's background
// rating save) never release each other. Each mark can carry the draft it
// submitted: while it's in flight, a debounced write of that same draft is
// skipped (it would bring back a copy the save just cleared), but a
// genuinely new edit still saves.
const submitting = new Map(); // key -> Map(token -> normalized draft | null)

// Same draft regardless of key order or surrounding spaces in text.
function sameDraftForm(value) {
  const norm = (v) => {
    if (typeof v === 'string') return v.trim();
    if (Array.isArray(v)) return v.map(norm);
    if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, norm(v[k])]));
    return v;
  };
  try {
    return JSON.stringify(norm(value));
  } catch {
    return null;
  }
}

export function markDraftSubmitting(key, submittedDraft) {
  if (!key) return null;
  const token = {};
  if (!submitting.has(key)) submitting.set(key, new Map());
  submitting.get(key).set(token, submittedDraft === undefined ? null : sameDraftForm(submittedDraft));
  return token;
}
// With a token: that mark only. Without one: every mark on the key.
export function unmarkDraftSubmitting(key, token) {
  const marks = submitting.get(key);
  if (!marks) return;
  if (token === undefined) marks.clear();
  else marks.delete(token);
  if (!marks.size) submitting.delete(key);
}
export function isDraftSubmitting(key) {
  return !!key && !!submitting.get(key)?.size;
}
// Is `value` the very draft a submit in flight sent?
export function isSubmittedDraft(key, value) {
  const marks = key ? submitting.get(key) : null;
  if (!marks?.size) return false;
  const form = sameDraftForm(value);
  for (const v of marks.values()) if (v !== null && v === form) return true;
  return false;
}

const WEEK = 7 * 24 * 60 * 60 * 1000;

export function usePersistentState(key, initial, { ttlMs = WEEK, isEmpty } = {}) {
  const [value, setValue] = useState(() => {
    if (!key) return typeof initial === 'function' ? initial() : initial;
    const saved = read(key, ttlMs);
    return saved !== undefined ? saved : typeof initial === 'function' ? initial() : initial;
  });

  // Re-load when the key changes (e.g. a different account signs in).
  const keyRef = useRef(key);
  useEffect(() => {
    if (keyRef.current === key) return;
    keyRef.current = key;
    const saved = key ? read(key, ttlMs) : undefined;
    setValue(saved !== undefined ? saved : typeof initial === 'function' ? initial() : initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // Debounced save; an empty value clears the stored copy so a finished or
  // abandoned form doesn't come back.
  useEffect(() => {
    if (!key) return undefined;
    const t = setTimeout(() => {
      const empty = isEmpty ? isEmpty(value) : value === '' || value == null;
      // A submit in flight owns the stored copy: a late write of the draft
      // it sent would bring back a copy the save just cleared, and a clear
      // would lose what a failed save needs. A new edit still saves.
      if (empty ? isDraftSubmitting(key) : isSubmittedDraft(key, value)) return;
      if (empty) clearPersisted(key);
      else write(key, value);
    }, 250);
    return () => clearTimeout(t);
  }, [key, value, isEmpty]);

  return [value, setValue, () => (key ? clearPersisted(key) : undefined)];
}

// For settings that should last while the app is open (hopping between
// tabs) but start fresh every launch, like category filters. Held in
// memory only, so closing or reloading the app resets it.
const sessionValues = new Map();

// Sets a session value from outside the screen that reads it (the next
// mount picks it up).
export const setSessionValue = (key, value) => sessionValues.set(key, value);
export const getSessionValue = (key) => sessionValues.get(key);

export function useSessionState(key, initial) {
  const [value, setValue] = useState(() => (sessionValues.has(key) ? sessionValues.get(key) : initial));
  useEffect(() => {
    sessionValues.set(key, value);
  }, [key, value]);
  return [value, setValue];
}
