import { API_BASE } from './apiBase';
import { authHeaders } from './apiAuth';

// Report, hold and block, through the server (api/safety.js;
// docs/moderation.md). A report lands in the owner's moderation queue and
// sends an alert; a held reply waits there until it's approved; the hidden
// list is everyone on the other side of a block from you, either way.

async function call(body, { fetchImpl = fetch, method = 'POST' } = {}) {
  const r = await fetchImpl(`${API_BASE}/api/safety`, {
    method,
    headers: { ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}), ...(await authHeaders()) },
    ...(method === 'POST' ? { body: JSON.stringify(body) } : {}),
  });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(out.error || 'Something went wrong. Try again.'), { status: r.status, code: out.code || null, userMessage: out.error || null });
  return out;
}

// kind: review, photo, reply, tip, landmark, profile, itinerary.
export const reportContent = ({ kind, targetId, reason = 'other', photoURL = null }, opts) => call({ action: 'report', kind, targetId, reason, ...(photoURL ? { photoURL } : {}) }, opts);
export const reportHeldReview = (reviewId, opts) => call({ action: 'held-review', reviewId }, opts);
export const holdReply = ({ reviewId, text, userName }, opts) => call({ action: 'hold-reply', reviewId, text, userName }, opts);

// The hidden list, read once per session and kept until a block changes it.
let hidden = new Set();
let pending = null;
let loadedAt = 0;
const FRESH_MS = 10 * 60 * 1000;

// What's known now (empty until the first load lands).
export const hiddenPeopleNow = () => hidden;

// Set of uids to leave out of every list. Never throws: on a failure it
// answers with what it had (at least your own blocks, after the first load).
export function loadHiddenPeople({ fetchImpl, force = false } = {}) {
  if (!force && pending) return pending;
  if (!force && loadedAt && Date.now() - loadedAt < FRESH_MS) return Promise.resolve(hidden);
  pending = call({}, { fetchImpl, method: 'GET' })
    .then((out) => {
      hidden = new Set(Array.isArray(out.uids) ? out.uids : []);
      loadedAt = Date.now();
      return hidden;
    })
    .catch(() => hidden)
    .finally(() => {
      pending = null;
    });
  return pending;
}

// A block or unblock you just made: right away here, then from the server.
export function noteBlockChange(uid, blocked) {
  if (!uid) return;
  const next = new Set(hidden);
  if (blocked) next.add(uid);
  else next.delete(uid);
  hidden = next;
  loadedAt = 0;
}

// Leaves out items by anyone on the other side of a block. uidOf picks the
// author's uid from an item.
export const withoutHidden = (items, uidOf, set = hidden) => (set.size ? (items || []).filter((x) => !set.has(uidOf(x))) : items || []);

// Test-only reset.
export function _resetHiddenPeople() {
  hidden = new Set();
  pending = null;
  loadedAt = 0;
}
