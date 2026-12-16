import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';
import { findUserByUsername } from './friends';
import { isFirstRunActive, noteReferralSentToOnboarding } from './firstLaunch';
// The claim's helpers are imported on demand: this file is reachable from
// AuthContext (eager, app-wide) via recordReferralIfPending.

// Paid by the server (api/_lib/referralBonus.js) onto bonusPoints and the
// boards once a referred friend's account is genuinely new, has a verified
// phone number and has made a verified check-in: the referrer gets 100
// (owner, 2026-12-16; was 50) and the friend 50. Same numbers as the server's.
export const REFERRER_BONUS_POINTS = 100;
export const REFERRED_BONUS_POINTS = 50;

const STORAGE_KEY = 'landmarkhunters.pendingReferral';

// Call once at app boot. First touch wins -- doesn't overwrite a code
// already waiting from an earlier visit, in case someone clicks an invite
// link, browses a while, then signs up later without the link still
// being the current URL.
export function capturePendingReferralFromUrl() {
  try {
    const ref = new URLSearchParams(window.location.search).get('ref');
    if (ref && !localStorage.getItem(STORAGE_KEY)) {
      localStorage.setItem(STORAGE_KEY, ref.trim().toLowerCase());
    }
  } catch {
    /* localStorage/URL unavailable -- referral just doesn't get credited */
  }
}

/**
 * Call once at app boot, after capturePendingReferralFromUrl. An invite link
 * (?ref=name) that opens on the home route sends the visitor to Profile,
 * where a signed-out visitor sees the sign-up form (?signup=1). A link that
 * already names a screen in the # part is left alone. On the iPhone app's
 * first run it opens onboarding instead, which starts as a guest with no
 * sign-up page (lib/firstLaunch.js); the referral is already captured above.
 */
export function routeReferralLinkToSignup() {
  try {
    const ref = new URLSearchParams(window.location.search).get('ref');
    const hash = window.location.hash;
    if (!ref || (hash && hash !== '#' && hash !== '#/')) return;
    let target = '#/profile?signup=1';
    if (isFirstRunActive()) {
      target = '#/onboarding';
      noteReferralSentToOnboarding();
    }
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${target}`);
  } catch {
    /* URL unavailable -- they just land on the home screen */
  }
}

function takePendingReferral() {
  try {
    const ref = localStorage.getItem(STORAGE_KEY);
    localStorage.removeItem(STORAGE_KEY);
    return ref;
  } catch {
    return null;
  }
}

/**
 * Called right after a brand-new account is created (a new sign-up, a new
 * guest, or a guest linking), never for a sign-in to an account that
 * already existed: the server only pays for a genuinely new account (its
 * Auth creation time within 10 minutes of this doc's createdAt).
 * Best-effort -- any failure here (bad/unknown code, no referral pending,
 * offline) should never break signup itself, so every step is guarded.
 */
export async function recordReferralIfPending(newUser) {
  if (!db) return;
  const refUsername = takePendingReferral();
  if (!refUsername) return;
  try {
    const referrer = await findUserByUsername(refUsername);
    if (!referrer || referrer.uid === newUser.uid) return;
    // Doc id is the referred user's own uid -- at most one referral can
    // ever be recorded per account, so nobody can rack up bonuses by
    // "signing up" under the same referrer's link repeatedly.
    await setDoc(doc(db, 'referrals', newUser.uid), {
      referrerUid: referrer.uid,
      referrerUsername: refUsername,
      referredUid: newUser.uid,
      referredClaimed: false,
      referrerClaimed: false,
      createdAt: serverTimestamp(),
    });
  } catch {
    /* invalid/unknown code, or offline -- just skip */
  }
}

/**
 * Asks the server to pay whatever referral bonuses can pay now
 * (api/referral-claim, anti-farming item 3): the new account needs to be
 * genuinely new, with a verified phone number and a verified check-in, and
 * each referrer is capped. Resolves to { results, joined, paid }: the
 * server's per-referral results ([{ side, paid, reason }]), how many friends
 * joined through this account's link and how many of those paid (the server
 * leaves out friends still a guest; null when it couldn't tell). Empty when
 * it can't be reached. Best effort, never throws; one call at a time per uid.
 */
const claimsInFlight = new Map();
export function claimMyReferrals(uid) {
  if (!uid) return Promise.resolve({ results: [], joined: null, paid: null });
  if (claimsInFlight.has(uid)) return claimsInFlight.get(uid);
  const run = (async () => {
    try {
      const { authHeaders } = await import('./apiAuth');
      const { API_BASE } = await import('./apiBase');
      const { dayKey } = await import('./streaks');
      const r = await fetch(`${API_BASE}/api/referral-claim`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
        body: JSON.stringify({ dayId: dayKey(new Date()) }),
      });
      const data = await r.json().catch(() => null);
      const count = (n) => (Number.isFinite(n) ? n : null);
      return { results: Array.isArray(data?.results) ? data.results : [], joined: count(data?.joined), paid: count(data?.paid) };
    } catch {
      return { results: [], joined: null, paid: null };
    }
  })().finally(() => claimsInFlight.delete(uid));
  claimsInFlight.set(uid, run);
  return run;
}

/** The per-referral results only ([] when the server can't be reached).
 * Overlapping calls share one promise, like claimMyReferrals. */
const resultsOf = new WeakMap();
export function claimMyReferralBonuses(uid) {
  const run = claimMyReferrals(uid);
  if (!resultsOf.has(run)) resultsOf.set(run, run.then((r) => r.results));
  return resultsOf.get(run);
}

// What the referred side still needs, from the server's answer, in words.
export function referralNeed(results = []) {
  const mine = results.find((r) => r.side === 'referred' && !r.paid);
  if (!mine) return null;
  if (mine.reason === 'needs-phone') return 'phone';
  if (mine.reason === 'needs-verified-checkin') return 'checkin';
  if (mine.reason === 'phone-used') return 'phone-used';
  return null;
}

/** The link a friend opens to sign up under this username. */
export function referralLink(username) {
  return username ? `https://landmarkhunters.com/?ref=${encodeURIComponent(username)}` : 'https://landmarkhunters.com';
}

/**
 * How many friends signed up through this user's link, and how many of those
 * have paid out. Decided by the server (api/referral-claim): a friend who's
 * still a guest doesn't count yet. Nulls when offline or unknown, so
 * nothing shows a count it doesn't have.
 */
export async function countMyReferrals(uid) {
  if (!uid) return { joined: null, paid: null };
  const { joined, paid } = await claimMyReferrals(uid);
  return { joined, paid };
}
