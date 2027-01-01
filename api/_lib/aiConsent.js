import { adminDb } from './firebaseAdmin.js';

// Mapr AI consent on the server (owner, 2026-12-31). The app asks before
// anything goes to an AI provider (src/lib/aiConsent.js) and stops every AI
// call on the phone itself when the answer is no. This is the second lock:
// an AI route refuses an account whose owner-only private doc
// (users/{uid}/private/main.aiConsent) says false, so an old app build or a
// hand-made request can't send that person's words, location or photos to
// Meta or Anthropic either.
//
// Only an explicit false refuses. A missing field (an account from before
// this existed) or a read that fails or is slow lets the call through: the
// app's own gate already asked. Answers are kept in memory for a short while
// so a chat doesn't cost an extra read per message.

export const AI_CONSENT_REQUIRED = {
  code: 'ai-consent-required',
  error: 'Mapr AI is off for your account. Turn it on in Settings to use this.',
};

const CACHE_MS = 30 * 1000;
const READ_TIMEOUT_MS = 1500;
const cache = new Map();

export function _resetAiConsentCache() {
  cache.clear();
}

async function readConsent(db, uid) {
  let timer;
  const snap = await Promise.race([
    db.collection('users').doc(uid).collection('private').doc('main').get(),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('ai consent read timed out')), READ_TIMEOUT_MS);
    }),
  ]).finally(() => clearTimeout(timer));
  const v = snap?.exists ? snap.data()?.aiConsent : undefined;
  return typeof v === 'boolean' ? v : null;
}

/** True only when the account turned Mapr AI off. Never throws. */
export async function aiConsentRefused(uid, { db = null, now = Date.now() } = {}) {
  if (typeof uid !== 'string' || !uid) return false;
  const hit = cache.get(uid);
  if (hit && now - hit.at < CACHE_MS) return hit.value === false;
  try {
    const value = await readConsent(db || adminDb(), uid);
    cache.set(uid, { at: now, value });
    return value === false;
  } catch {
    // No admin credentials (local, tests) or Firestore down: the app's own
    // gate stands.
    return false;
  }
}

/**
 * Sends the 403 and returns true when the account turned Mapr AI off;
 * otherwise false and nothing is sent.
 */
export async function refuseWithoutAiConsent(account, res, opts) {
  if (!(await aiConsentRefused(account?.uid, opts))) return false;
  res.status(403).json(AI_CONSENT_REQUIRED);
  return true;
}
