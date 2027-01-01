import { FieldValue } from 'firebase-admin/firestore';
import { verifyIdToken } from './_lib/verifyAuth.js';
import { isRateLimited } from './_lib/rateLimit.js';
import { adminDb } from './_lib/firebaseAdmin.js';
import { withCors } from './_lib/cors.js';
import { TASTE_USER_FIELDS } from '../src/lib/tasteFields.js';

// "Reset what Mapr learned" on Profile (pre-launch, 2026-12-31). POST, signed
// in; clears only the signed-in account's own taste:
//   users/{uid}                 every taste field (TASTE_USER_FIELDS), and
//                               tasteResetAt = now, so ratings and check-ins
//                               from before it stay but no surface learns
//                               from them (src/lib/tasteFields.js)
//   users/{uid}/place_scores    what each rating taught Mapr
//   users/{uid}/taste_history   the score's history
//   mapr_taste/{uid}            Mapr's memory snapshot (server-only, so the
//                               app can't remove it itself)
// Ratings, check-ins, photos and tips are never touched.

const CHUNK = 400;
const send = (res, code, body) => res.status(code).json(body);

async function deleteAll(db, col) {
  let n = 0;
  for (;;) {
    const snap = await col.limit(CHUNK).get();
    if (snap.empty) return n;
    const batch = db.batch();
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    n += snap.size;
    if (snap.size < CHUNK) return n;
  }
}

export async function resetTaste(db, uid, { now = Date.now() } = {}) {
  const user = db.collection('users').doc(uid);
  const patch = { tasteResetAt: now, updatedAt: FieldValue.serverTimestamp() };
  for (const f of TASTE_USER_FIELDS) patch[f] = FieldValue.delete();
  await user.set(patch, { merge: true });
  const placeScores = await deleteAll(db, user.collection('place_scores'));
  const history = await deleteAll(db, user.collection('taste_history'));
  await db.collection('mapr_taste').doc(uid).delete();
  return { placeScores, history };
}

async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  const account = await verifyIdToken(req);
  if (!account) return send(res, 401, { error: 'Sign in first.' });
  if (isRateLimited(req, 'taste-reset', { limit: 5, windowMs: 60 * 60 * 1000, id: account.uid })) {
    return send(res, 429, { error: 'Too many requests. Try again later.' });
  }
  try {
    const now = Date.now();
    const out = await resetTaste(adminDb(), account.uid, { now });
    return send(res, 200, { ok: true, resetAt: now, ...out });
  } catch (e) {
    console.error('[taste-reset] failed', e?.message || e);
    return send(res, 500, { error: "Couldn't reset what I learned. Try again." });
  }
}

export default withCors(handler);
