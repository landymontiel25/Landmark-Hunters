import { verifyIdToken, refuseGuest } from './verifyAuth.js';
import { pointsAppCheckGate } from './appCheck.js';
import { isRateLimited } from './rateLimit.js';
import { adminDb, adminAuth } from './firebaseAdmin.js';
import { validClientDayKey } from './streakDay.js';
import { withCors } from './cors.js';
import { payReferral, anonymousUids } from './referralBonus.js';

// POST /api/referral-claim { dayId }: pays whatever referrals of the caller's
// can pay now -- the one that brought the caller in, and any the caller
// brought in -- and says why the others can't yet (needs-phone,
// needs-verified-checkin, phone-used, old-account, referrer caps). Also
// answers how many friends joined through the caller's link (`joined`) and
// how many of those paid (`paid`), for the invite card: a friend still a
// guest doesn't count yet (null when the Auth lookup failed).
export const REFERRALS_PER_CALL = 50;
export const UNCLAIMED_LOOKUP = 100;
async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  // App Check on every endpoint that pays points (item 5; APP_CHECK_POINTS_MODE).
  if (!(await pointsAppCheckGate(req, res, 'referral-claim'))) return;
  const account = await verifyIdToken(req);
  if (!account) {
    res.status(401).json({ error: 'Sign in first.' });
    return;
  }
  if (refuseGuest(account, res)) return;
  if (isRateLimited(req, 'referral-claim', { limit: 20, windowMs: 10 * 60 * 1000, id: account.uid })) {
    res.status(429).json({ error: 'Too many requests -- wait a bit and try again.' });
    return;
  }
  const dayId = validClientDayKey(req.body?.dayId);
  try {
    const db = adminDb();
    const auth = await adminAuth();
    const authUser = (uid) => auth.getUser(uid);
    const results = [];
    const mine = await db.collection('referrals').doc(account.uid).get();
    if (mine.exists) results.push({ referredUid: account.uid, side: 'referred', ...(await payReferral(db, account.uid, { authUser, dayId })) });
    // Bounded work, so referral spam can't time a referrer's claim out:
    // the paid ones are only counted (a paid referral's friend signed up:
    // it took a verified phone), and only the newest UNCLAIMED_LOOKUP
    // unpaid ones are looked up and tried.
    const mineAsReferrer = db.collection('referrals').where('referrerUid', '==', account.uid);
    const paidBefore = (await mineAsReferrer.where('referrerClaimed', '==', true).count().get()).data().count;
    const unclaimedQ = mineAsReferrer.where('referrerClaimed', '==', false);
    let unclaimed;
    try {
      unclaimed = (await unclaimedQ.orderBy('createdAt', 'desc').limit(UNCLAIMED_LOOKUP).get()).docs;
    } catch {
      // The newest-first index still building (firestore.indexes.json):
      // the same bound, in id order.
      unclaimed = (await unclaimedQ.limit(UNCLAIMED_LOOKUP).get()).docs;
    }
    // Guests who never signed up are left out before the cap, so they can't
    // crowd real friends out of this call.
    const guests = await anonymousUids(auth, unclaimed.map((d) => d.id));
    const friends = guests ? unclaimed.filter((d) => !guests.has(d.id)) : unclaimed;
    let paidNow = 0;
    for (const d of friends.slice(0, REFERRALS_PER_CALL)) {
      const out = await payReferral(db, d.id, { authUser, dayId });
      if (out.paid) paidNow += 1;
      results.push({ referredUid: d.id, side: 'referrer', ...out });
    }
    // Past UNCLAIMED_LOOKUP unpaid ones, joined counts only those looked at.
    const joined = guests ? paidBefore + friends.length : null;
    const paid = guests ? paidBefore + paidNow : null;
    res.status(200).json({ ok: true, results, joined, paid });
  } catch (e) {
    console.error('[referral-claim] failed', e);
    res.status(500).json({ error: 'Could not check referral bonuses.' });
  }
}

export default withCors(handler);
