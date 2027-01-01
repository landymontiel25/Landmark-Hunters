import { createHash } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { cleanUserName, leaderboardPointWrites } from './leaderboardPoints.js';
import { isVerifiedCheckin } from '../../src/lib/realCheckin.js';
import { toMs } from './time.js';
import { isFictionalNumber, isProduction } from './phoneNumbers.js';

// Referral bonuses are paid here, on the server (anti-farming item 3, owner
// 2026-11-23). Until then each side's phone paid itself +50 once the new
// account had a verified email, so a throwaway inbox and a second account
// earned both sides 50. Now a referral pays only when:
//   - the new (referred) account has a verified phone number (Firebase Auth
//     phone sign-in, linked to the account), and that number has never paid
//     a referral before (referral_phones/{sha256(number)}),
//   - the new account has made at least one server-verified check-in,
//   - the referrer is under REFERRALS_PER_MONTH this month and
//     REFERRALS_LIFETIME in all.
//   - the new account is genuinely new: made through the share, not an
//     account that already existed (2026-12-16). Its Auth creation time
//     may be at most NEW_ACCOUNT_WINDOW_MS before the referral doc's
//     createdAt (the app writes that doc right as a new account or a new
//     guest starts, src/lib/referrals.js recordReferralIfPending). An old
//     account signing in through a link pays nobody; nor does one whose
//     creation time can't be read.
// Then both sides are paid in one transaction, and the referral's two
// claimed flags (server-written now) say so. Self-referral pays nothing
// (also refused by firestore.rules), and one referral doc per account plus
// the phone ledger mean a repeat sign-up or the same person twice pays
// nothing.

// The referrer earns 100 per genuinely new friend (owner, 2026-12-16; was
// 50); the friend who signed up keeps 50. src/lib/referrals.js has the
// same two numbers for the app's words.
export const REFERRER_BONUS_POINTS = 100;
export const REFERRED_BONUS_POINTS = 50;
export const NEW_ACCOUNT_WINDOW_MS = 10 * 60 * 1000;
export const REFERRALS_PER_MONTH = 5;
export const REFERRALS_LIFETIME = 20;

export const phoneKey = (phone) => createHash('sha256').update(String(phone)).digest('hex');
// Which of these accounts are still guests (anonymous, never linked), by
// Auth lookup in chunks of 100. A Set, or null when the lookup can't run
// (then nothing is left out). A referral recorded for a new guest
// (src/lib/AuthContext.jsx startGuest) counts as a friend who joined only
// once that guest signs up: the invite card's count (api/referral-claim)
// and the admin referral coefficient (api/_lib/statsData.js) leave the rest
// out. An account that's gone (deleted) isn't a guest and still counts.
export async function anonymousUids(auth, uids) {
  const out = new Set();
  if (!uids.length) return out;
  if (typeof auth?.getUsers !== 'function') return null;
  try {
    for (let i = 0; i < uids.length; i += 100) {
      const { users = [] } = await auth.getUsers(uids.slice(i, i + 100).map((uid) => ({ uid })));
      for (const u of users) if (u?.isAnonymous === true) out.add(u.uid);
    }
    return out;
  } catch {
    return null;
  }
}

const monthOf = (d = new Date()) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;

// Pure: can this referral pay now?
// accountCreatedMs: the referred account's Auth creation time;
// referralCreatedMs: the referral doc's createdAt (both ms, or null).
export function referralDecision({ referral, phone, phoneUsedBy, verifiedVisit, referrerStats, month, accountCreatedMs = null, referralCreatedMs = null }) {
  if (!referral) return { pay: false, reason: 'no-referral' };
  if (referral.referredClaimed && referral.referrerClaimed) return { pay: false, reason: 'already' };
  if (!referral.referrerUid || referral.referrerUid === referral.referredUid) return { pay: false, reason: 'self' };
  if (!phone) return { pay: false, reason: 'needs-phone' };
  if (phoneUsedBy && phoneUsedBy !== referral.referredUid) return { pay: false, reason: 'phone-used' };
  if (!Number.isFinite(accountCreatedMs) || !Number.isFinite(referralCreatedMs) || accountCreatedMs < referralCreatedMs - NEW_ACCOUNT_WINDOW_MS) {
    return { pay: false, reason: 'old-account' };
  }
  if (!verifiedVisit) return { pay: false, reason: 'needs-verified-checkin' };
  const thisMonth = referrerStats?.month === month ? referrerStats.monthCount || 0 : 0;
  if ((referrerStats?.total || 0) >= REFERRALS_LIFETIME) return { pay: false, reason: 'referrer-cap' };
  if (thisMonth >= REFERRALS_PER_MONTH) return { pay: false, reason: 'referrer-month-cap' };
  return { pay: true };
}

// Tries to pay one referral (doc id = the referred account's uid).
// authUser(uid) resolves to the Auth user (phoneNumber), dayId names the
// boards' day for both sides.
export async function payReferral(db, referredUid, { authUser, dayId = null, now = new Date() }) {
  const refRef = db.collection('referrals').doc(referredUid);
  const snap = await refRef.get();
  if (!snap.exists) return { paid: false, reason: 'no-referral' };
  const referral = snap.data();
  const user = await Promise.resolve()
    .then(() => authUser(referredUid))
    .catch(() => null);
  // A Firebase console test number (the fictional 555-01xx range) never
  // counts as a verified phone on production (docs/phone-sms.md).
  const linked = user?.phoneNumber || null;
  const phone = linked && !(isProduction() && isFictionalNumber(linked)) ? linked : null;
  // UserRecord.metadata.creationTime is a UTC date string.
  const created = Date.parse(String(user?.metadata?.creationTime || ''));
  const accountCreatedMs = Number.isFinite(created) ? created : null;
  const visits = await db.collection('checkins').where('userId', '==', referredUid).get();
  const verifiedVisit = visits.docs.some((d) => isVerifiedCheckin(d.data()));
  const phoneRef = phone ? db.collection('referral_phones').doc(phoneKey(phone)) : null;
  const statsRef = db.collection('referral_stats').doc(referral.referrerUid);
  const month = monthOf(now);

  return db.runTransaction(async (t) => {
    const [fresh, phoneSnap, statsSnap, referredUser, referrerUser] = await Promise.all([
      t.get(refRef),
      phoneRef ? t.get(phoneRef) : null,
      t.get(statsRef),
      t.get(db.collection('users').doc(referredUid)),
      t.get(db.collection('users').doc(referral.referrerUid)),
    ]);
    const r = fresh.data();
    const decision = referralDecision({
      referral: r,
      phone,
      phoneUsedBy: phoneSnap?.exists ? phoneSnap.data().referredUid : null,
      verifiedVisit,
      referrerStats: statsSnap.exists ? statsSnap.data() : null,
      month,
      accountCreatedMs,
      referralCreatedMs: toMs(r?.createdAt),
    });
    if (!decision.pay) return { paid: false, reason: decision.reason };
    const stats = statsSnap.exists ? statsSnap.data() : {};
    t.set(phoneRef, { referredUid, referrerUid: r.referrerUid, createdAt: FieldValue.serverTimestamp() });
    t.set(statsRef, {
      total: (stats.total || 0) + 1,
      month,
      monthCount: (stats.month === month ? stats.monthCount || 0 : 0) + 1,
      updatedAt: FieldValue.serverTimestamp(),
    });
    t.update(refRef, { referredClaimed: true, referrerClaimed: true, paidAt: FieldValue.serverTimestamp() });
    const pay = (uid, userSnap, points) => {
      t.set(db.collection('users').doc(uid), { bonusPoints: FieldValue.increment(points) }, { merge: true });
      const name = cleanUserName(userSnap.exists ? userSnap.data().username : null);
      for (const [ref, data] of leaderboardPointWrites(db, uid, name, points, dayId)) t.set(ref, data, { merge: true });
    };
    pay(referredUid, referredUser, REFERRED_BONUS_POINTS);
    pay(r.referrerUid, referrerUser, REFERRER_BONUS_POINTS);
    return { paid: true, referredPoints: REFERRED_BONUS_POINTS, referrerPoints: REFERRER_BONUS_POINTS };
  });
}
