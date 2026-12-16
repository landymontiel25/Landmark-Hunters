import { deleteField, doc, setDoc } from 'firebase/firestore';
import { db } from './firebase';

// The first itinerary bonus (owner, 2026-12-16): +100 once per account for
// planning the first trip in onboarding, paid by the server
// (api/_lib/firstItineraryBonus.js) and shown with the celebration
// (components/FirstItineraryCelebration.jsx). A guest's is held until
// sign-up (api/release-guest-payouts.js). Same number as the server's.
export const FIRST_ITINERARY_POINTS = 100;

// How long a claim may take before the app gives up on this try.
export const CLAIM_TIMEOUT_MS = 8000;
// The celebration shows only when the server said paid or held within this
// long after "Start Your Visit"; later, it's skipped (never shown late).
export const CELEBRATE_WAIT_MS = 1500;

// The server's last word: paid, held, already or not-eligible (ok: true).
// Anything else (no trip yet, offline, a timeout, a 500) means ask again.
export const isFinalBonusAnswer = (out) => out?.ok === true;
// Worth celebrating: paid now, or held for a guest. Never 'already' or
// 'not-eligible', so a celebration never shows points the server won't pay.
export const bonusCelebrates = (out) => out?.ok === true && out.already !== true && (Number(out.awarded) > 0 || out.held === true);

// Asks the server to pay (or, for a guest, hold) the bonus. Resolves to its
// answer ({ ok, awarded, held, already, reason }) or null when it can't be
// reached in CLAIM_TIMEOUT_MS. Best effort, never throws. The trip must be
// saved first: the server checks it.
export async function claimFirstItineraryBonus({ fetchImpl, timeoutMs = CLAIM_TIMEOUT_MS } = {}) {
  try {
    const { authHeaders } = await import('./apiAuth');
    const { API_BASE } = await import('./apiBase');
    const { dayKey } = await import('./streaks');
    const signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(timeoutMs) : undefined;
    const r = await (fetchImpl || fetch)(`${API_BASE}/api/first-itinerary-bonus`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
      body: JSON.stringify({ dayId: dayKey(new Date()) }),
      ...(signal ? { signal } : {}),
    });
    const body = await r.json().catch(() => null);
    return body && typeof body === 'object' ? body : null;
  } catch {
    return null;
  }
}

// Onboarding ended before the server answered: the trip was kept on the
// account (firstItineraryTrip, onboardingSave.js endOnboardingFlow) and this
// device remembers to ask again on the next launch (AuthContext). The
// server drops the kept trip on its last word.
const PENDING_PREFIX = 'landmarkhunters.firstItineraryPending.';
// The server found no trip ('no-trip': the kept trip never saved, or is
// gone) this many launches running: given up, so it never asks forever.
export const NO_TRIP_GIVE_UP = 3;

export function markFirstItineraryPending(uid) {
  try {
    if (uid) localStorage.setItem(`${PENDING_PREFIX}${uid}`, '1');
  } catch {
    /* storage off: nothing to retry from here */
  }
}

export function firstItineraryPending(uid) {
  try {
    return !!uid && localStorage.getItem(`${PENDING_PREFIX}${uid}`) !== null;
  } catch {
    return false;
  }
}

// 'no-trip' answers so far (the marker's value is 1 + that count).
const noTripCount = (uid) => Math.max(0, (Number(localStorage.getItem(`${PENDING_PREFIX}${uid}`)) || 1) - 1);

function clearPending(uid) {
  try {
    localStorage.removeItem(`${PENDING_PREFIX}${uid}`);
  } catch {
    /* asked once more next launch; the server says 'already' */
  }
}

// Once per launch, when this device has one pending: asks again. The
// server's last word (or 'no-trip' NO_TRIP_GIVE_UP launches running) ends
// it: the marker goes, and the kept trip too. Never throws.
export async function retryPendingFirstItineraryBonus(uid, { claim = claimFirstItineraryBonus } = {}) {
  if (!firstItineraryPending(uid)) return null;
  const out = await claim();
  if (!isFinalBonusAnswer(out)) {
    if (out?.reason !== 'no-trip') return out;
    try {
      const n = noTripCount(uid) + 1;
      if (n < NO_TRIP_GIVE_UP) {
        localStorage.setItem(`${PENDING_PREFIX}${uid}`, String(n + 1));
        return out;
      }
    } catch {
      return out;
    }
  }
  clearPending(uid);
  if (db) await setDoc(doc(db, 'users', uid), { firstItineraryTrip: deleteField() }, { merge: true }).catch(() => {});
  return out;
}
