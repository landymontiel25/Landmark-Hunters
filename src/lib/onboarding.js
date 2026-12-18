import { doc, writeBatch, increment, serverTimestamp, deleteField } from 'firebase/firestore';
import { auth, db } from './firebase';
import { addLeaderboardPointsToBatch } from './leaderboard';

// A one-time reward for finishing the post-signup onboarding flow
// (preferences + the first-check-in prompt). Stored on the user's own
// bonusPoints field (folded into their all-time total by getUserStats) and
// also added to the current week/month/year leaderboard entries, same as
// referral bonuses, so it counts toward rank the same way check-in points do.
export const ONBOARDING_BONUS_POINTS = 10;

// Guarded by the caller checking myProfile.onboardingCompleted first (see
// Profile's FirstCheckInStep) -- this only ever runs once per account.
//
// A merged set rather than updateDoc: updateDoc rejects outright if
// users/{uid} doesn't exist yet, which silently ate this write (the caller's
// .catch swallowed it) whenever it raced upsertUserProfile's own fire-and-
// forget doc creation on the same page load -- the flag then read back as
// unset on the next load, resetting Profile to "Finish Onboarding" even
// though the in-session UI had already moved past it.
//
// One batch: firestore.rules only lets a leaderboard entry rise by a
// bonusPoints rise made in the same write.
//
// Only a real account gets the +10 now (attack 4, 2026-12-18; firestore.rules
// isRealAccount): a verified email, a phone number, or a Google/Apple/phone
// sign-in, read from the ID token the rules see. Any other account (an
// email nobody has verified) still finishes onboarding, with
// welcomeBonusHeld: true and no points; claimHeldWelcomeBonus pays it once
// the account is real (useHeldWelcomeBonus). Resolves 'paid' or 'held'.
export async function completeOnboarding(uid, userName) {
  if (!db || !uid) return;
  const real = realAccountFromClaims(await tokenClaims());
  if (!real) {
    const held = writeBatch(db);
    held.set(doc(db, 'users', uid), { onboardingCompleted: true, welcomeBonusHeld: true }, { merge: true });
    await held.commit();
    return 'held';
  }
  const batch = writeBatch(db);
  batch.set(
    doc(db, 'users', uid),
    {
      onboardingCompleted: true,
      bonusPoints: increment(ONBOARDING_BONUS_POINTS),
    },
    { merge: true }
  );
  // The create-once marker firestore.rules needs before it pays the +10,
  // so deleting and recreating the profile can't pay it again.
  batch.set(doc(db, 'onboarding_payouts', uid), { createdAt: serverTimestamp() });
  addLeaderboardPointsToBatch(batch, uid, userName, ONBOARDING_BONUS_POINTS);
  await batch.commit();
  return 'paid';
}

// Pure: what firestore.rules isRealAccount reads from the ID token. Not a
// guest, and a verified email, a phone number, or a Google, Apple or phone
// sign-in.
const REAL_PROVIDERS = new Set(['google.com', 'apple.com', 'phone']);
export function realAccountFromClaims(claims) {
  const provider = claims?.firebase?.sign_in_provider;
  if (!claims || provider === 'anonymous') return false;
  return claims.email_verified === true || typeof claims.phone_number === 'string' || REAL_PROVIDERS.has(provider);
}

// The signed-in account's token claims, fresh from the server when asked
// (a just-verified email shows up only in a new token). Null on any failure.
async function tokenClaims(forceRefresh = false) {
  try {
    const res = await auth?.currentUser?.getIdTokenResult(forceRefresh);
    return res?.claims || null;
  } catch {
    return null;
  }
}

// The welcome +10 held at onboarding (completeOnboarding), paid once the
// account is real: a fresh token first, so the rules see the verified
// email. The marker (onboarding_payouts/{uid}) keeps it to once; removing
// welcomeBonusHeld in the same write is what lets the rules pay it.
// Resolves 'paid', or 'not-real' when the account still isn't real.
export async function claimHeldWelcomeBonus(uid, userName) {
  if (!db || !uid) return 'not-real';
  if (!realAccountFromClaims(await tokenClaims(true))) return 'not-real';
  const batch = writeBatch(db);
  batch.set(doc(db, 'users', uid), { bonusPoints: increment(ONBOARDING_BONUS_POINTS), welcomeBonusHeld: deleteField() }, { merge: true });
  batch.set(doc(db, 'onboarding_payouts', uid), { createdAt: serverTimestamp() });
  addLeaderboardPointsToBatch(batch, uid, userName, ONBOARDING_BONUS_POINTS);
  await batch.commit();
  return 'paid';
}

// Belt-and-suspenders against onboardingCompleted not sticking past a
// reload for reasons the Firestore write itself doesn't explain (same
// unresolved class of bug as the badge-repeat one in BadgesContext) --
// once this device has ever seen completeOnboarding succeed for this
// account, "Finish Onboarding" must never show again here, independent of
// whatever myProfile reads back as. Deliberately per-device (localStorage,
// not Firestore), same tradeoff as the badge guard.
const COMPLETED_PREFIX = 'landmarkhunters.onboarded.';
export function hasCompletedOnboardingLocally(uid) {
  try {
    return localStorage.getItem(`${COMPLETED_PREFIX}${uid}`) === '1';
  } catch {
    return false;
  }
}
export function markOnboardingCompletedLocally(uid) {
  try {
    localStorage.setItem(`${COMPLETED_PREFIX}${uid}`, '1');
  } catch {
    /* storage full/disabled -- non-fatal, this guard just gets skipped */
  }
}
