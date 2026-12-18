import { verifyIdToken } from './_lib/verifyAuth.js';
import { pointsAppCheckGate } from './_lib/appCheck.js';
import { isRateLimited } from './_lib/rateLimit.js';
import { adminDb } from './_lib/firebaseAdmin.js';
import { loadPlace } from './_lib/loadPlace.js';
import { withCors } from './_lib/cors.js';
import { toMs } from './_lib/time.js';
import { userDayKey } from './_lib/streakClock.js';
import { payVerifiedCheckin, releaseHeldUnpaid } from './_lib/checkinPayout.js';
import { releaseHeldFirstItineraryBonus } from './_lib/firstItineraryBonus.js';
import { releaseHeldItineraryBonuses } from './_lib/itineraryBonus.js';

// Guest accounts (owner, 2026-12-03): a guest's verified check-ins earn
// nothing until the account is linked to a real sign-in; api/verify-checkin.js
// marks each one `payoutHeld: true` with the day it was verified. Right after
// linking, the app calls this (src/lib/guestPayouts.js) and each held
// check-in is paid by the same rules verify-checkin uses (checkinPayout.js:
// per place, one paid visit a day, nothing near home), on the day it was
// verified, oldest first. The release clears `payoutHeld` in the paying
// transaction, so a repeated or concurrent call pays each one exactly once.
// A caller that is still a guest is refused.
//
// Attack 4 (2026-12-18): everything here pays only a real account
// (verifyAuth.js realAccountFromLookup: a verified email, a phone, or
// Google/Apple). An account with an email nobody verified gets its points
// held the same way (verify-checkin, first-itinerary-bonus) and nothing
// releases until it's real; it's answered { released: 0, unverified: true }.
//
// A guest's first itinerary bonus (api/_lib/firstItineraryBonus.js, +100 for
// planning the first trip in onboarding) is held the same way, on its
// ledger (first_itinerary_bonuses/{uid}, held: true). It pays here once,
// after the check-ins, on today's day: the transaction flips held to false
// as it pays. It counts in `released` and `awarded` like a check-in.
// Held itinerary bonuses (api/_lib/itineraryBonus.js, +100 each, held for
// a guest or an account without a verified email, phone or Google/Apple)
// pay here once the account is real (realAccount), each once, onto the day
// it was earned; held over 7 days, they expire unpaid. The app also calls
// this when the email gets verified (AuthContext refreshUser).

export const RELEASE_RATE_LIMIT = { limit: 10, windowMs: 60 * 60 * 1000 };
// More than a guest can verify in its first hours (verify-checkin allows 30
// an hour); anything past it waits for the next call.
export const RELEASE_MAX = 100;

async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  // App Check on every endpoint that pays points (item 5; APP_CHECK_POINTS_MODE).
  if (!(await pointsAppCheckGate(req, res, 'release-guest-payouts'))) return;
  const account = await verifyIdToken(req);
  if (!account) {
    res.status(401).json({ error: 'Sign in first.' });
    return;
  }
  if (account.isAnonymous === true) {
    res.status(403).json({ error: 'Sign up first.' });
    return;
  }
  if (isRateLimited(req, 'release-guest-payouts', { ...RELEASE_RATE_LIMIT, id: account.uid })) {
    res.status(429).json({ error: 'Too many requests -- wait a bit and try again.' });
    return;
  }

  // Not real yet: everything stays held for the call after verification.
  if (account.realAccount !== true) {
    res.status(200).json({ ok: true, released: 0, awarded: 0, more: false, unverified: true });
    return;
  }

  try {
    const db = adminDb();
    const snap = await db.collection('checkins').where('userId', '==', account.uid).where('payoutHeld', '==', true).limit(RELEASE_MAX).get();
    // Oldest first, so the per-place ladder (100, 20, 10) runs in visit order.
    const held = snap.docs
      .map((d) => ({ id: d.id, data: d.data() }))
      .sort((a, b) => (toMs(a.data.createdAt) || 0) - (toMs(b.data.createdAt) || 0));
    let awarded = 0;
    let released = 0;
    let failed = 0;
    let moreTrips = false;
    for (const { id, data } of held) {
      try {
        const place = await loadPlace(db, data.region, data.landmarkId);
        // No place (since removed or unapproved): released at 0, never paid
        // without the near-home check.
        if (!place) {
          const out = await releaseHeldUnpaid(db, id, 'no-place');
          if (out.reason !== 'not-held') released += 1;
          continue;
        }
        const day = typeof data.payoutHeldDay === 'string' && data.payoutHeldDay ? data.payoutHeldDay : await userDayKey(db, account.uid);
        const paid = await payVerifiedCheckin(db, account.uid, id, day, place, { releaseHeld: true });
        if (paid.reason !== 'not-held') released += 1;
        awarded += paid.awarded || 0;
      } catch (e) {
        // Still held: the next call tries it again.
        failed += 1;
        console.error('release-guest-payouts: one check-in failed', id, e);
      }
    }
    try {
      const bonus = await releaseHeldFirstItineraryBonus(db, account.uid, await userDayKey(db, account.uid));
      if (bonus.released) released += 1;
      awarded += bonus.awarded || 0;
    } catch (e) {
      // Still held: the next call tries it again.
      failed += 1;
      console.error('release-guest-payouts: the first itinerary bonus failed', e);
    }
    try {
      // A real account only (checked above).
      const trips = await releaseHeldItineraryBonuses(db, account.uid, await userDayKey(db, account.uid));
      released += trips.released;
      awarded += trips.awarded;
      moreTrips = trips.more;
    } catch (e) {
      // Still held: the next call tries them again.
      failed += 1;
      console.error('release-guest-payouts: the itinerary bonuses failed', e);
    }
    // more: something may still be held (a failure, or a full page), so the
    // app keeps asking on later launches (src/lib/guestPayouts.js).
    res.status(200).json({ ok: true, released, awarded, more: failed > 0 || snap.docs.length >= RELEASE_MAX || moreTrips });
  } catch (err) {
    console.error('release-guest-payouts failed', err);
    res.status(500).json({ error: 'Could not release your points.' });
  }
}

export default withCors(handler);
