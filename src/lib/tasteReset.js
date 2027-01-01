import { arrayUnion, deleteField, doc, setDoc, updateDoc } from 'firebase/firestore';
import { db } from './firebase';
import { API_BASE } from './apiBase';
import { authHeaders } from './apiAuth';
import { clearPersisted } from './usePersistentState';

// Profile's "What Mapr learned": correct one thing, or reset it all
// (pre-launch, 2026-12-31). What's stored and who reads it: tasteFields.js.

export const TASTE_RESET_OFFLINE = "Resetting what I learned needs a connection. Try again when you're back online.";

// Taste worked out from the old answers, kept on this phone: the picks sets
// (Map tab, Mapr Picks), the trip planner's last answer and the cached
// profile (it holds the taste fields). All rebuilt on their own.
export function clearTasteCaches(uid, storage = typeof localStorage === 'undefined' ? null : localStorage) {
  if (!storage || !uid) return 0;
  const gone = [];
  try {
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (!k) continue;
      if (k.startsWith(`lh-nearby-picks:v1:${uid}:`) || (k.startsWith('lh-mapr-picks:') && k.includes(`:${uid}:`)) || k === 'landmarkhunters.profile.v1') gone.push(k);
    }
    for (const k of gone) storage.removeItem(k);
  } catch {
    /* storage blocked: nothing was cached either */
  }
  clearPersisted(`mapr.planCache.${uid}`);
  return gone.length;
}

// The reset itself runs on the server (api/taste-reset.js): Mapr's memory
// (mapr_taste) is server-only. Throws with a plain-words userMessage.
export async function resetTaste(uid, { fetchImpl = (...a) => fetch(...a), online = typeof navigator === 'undefined' || navigator.onLine !== false } = {}) {
  if (!online) throw Object.assign(new Error('offline'), { userMessage: TASTE_RESET_OFFLINE });
  let r;
  try {
    r = await fetchImpl(`${API_BASE}/api/taste-reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
      body: '{}',
    });
  } catch {
    throw Object.assign(new Error('network'), { userMessage: TASTE_RESET_OFFLINE });
  }
  const out = await r.json().catch(() => ({}));
  if (!r.ok || !out.ok) throw Object.assign(new Error(out.error || 'reset failed'), { status: r.status, userMessage: out.error || "Couldn't reset what I learned. Try again." });
  clearTasteCaches(uid);
  return out;
}

// "That's wrong": a kind of place stops pulling on any surface
// (tasteKindAffinity reads tasteRemovedKinds).
export async function removeLearnedKind(uid, kind, { write = (ref, data) => setDoc(ref, data, { merge: true }) } = {}) {
  if (!db || !uid || !kind) return;
  await write(doc(db, 'users', uid), { tasteRemovedKinds: arrayUnion(String(kind).slice(0, 40)) });
  clearTasteCaches(uid);
}

// The fields that take a category's learned lean back to neutral in every
// city: its type score goes to 0 (as of now) and any "lean into it" answer
// goes. Ratings after this can teach it again.
export function categoryResetPatch(profile, tag, nowMs = Date.now()) {
  const patch = {};
  for (const [region, scores] of Object.entries(profile?.tagScores || {})) {
    if (scores && typeof scores === 'object' && tag in scores) {
      patch[`tagScores.${region}.${tag}`] = 0;
      patch[`tagScoresAt.${region}.${tag}`] = nowMs;
    }
  }
  if (profile?.capAnswers && tag in profile.capAnswers) patch[`capAnswers.${tag}`] = deleteField();
  for (const [region, boosts] of Object.entries(profile?.tagBoosts || {})) {
    if (boosts && typeof boosts === 'object' && tag in boosts) patch[`tagBoosts.${region}.${tag}`] = deleteField();
  }
  return patch;
}

export async function removeLearnedCategory(uid, profile, tag, { nowMs = Date.now(), write = (ref, data) => updateDoc(ref, data) } = {}) {
  if (!db || !uid || !tag) return;
  const patch = categoryResetPatch(profile, tag, nowMs);
  if (!Object.keys(patch).length) return;
  await write(doc(db, 'users', uid), patch);
  clearTasteCaches(uid);
}
