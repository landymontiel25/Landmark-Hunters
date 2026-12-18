import { collection, doc, getDoc, getDocs, limit, query, where } from 'firebase/firestore';
import { API_BASE } from './apiBase';
import { authHeaders } from './apiAuth';
import { auth, db } from './firebase';

// A guest's verified check-ins are held, not paid, until the account is
// linked to a real sign-in (api/verify-checkin.js). Called right after
// linking (AuthContext's signUpEmail / signInWithGoogle): the server pays
// each held check-in once (api/release-guest-payouts.js). Never throws and
// never blocks sign-up: on any failure it resolves to null, and the points
// stay held for the next call.
//
// A per-device marker, set when this device starts a guest, keeps the
// points from being stranded if that call fails (offline at sign-up): the
// app asks again on each launch while it is set (AuthContext), and clears
// it once the server reports nothing left. Accounts that were never a
// guest here never make the call, unless their own check-ins still show one
// held (hasHeldCheckins: linked on another device, or storage cleared).
const PENDING_PREFIX = 'landmarkhunters.guestPayouts.';

export function markGuestPayoutsPending(uid) {
  try {
    if (uid) localStorage.setItem(`${PENDING_PREFIX}${uid}`, '1');
  } catch {
    /* storage off: the call right after linking still runs */
  }
}

export function guestPayoutsPending(uid) {
  try {
    return !!uid && localStorage.getItem(`${PENDING_PREFIX}${uid}`) === '1';
  } catch {
    return false;
  }
}

// Whether any of this account's own check-ins is still held: one doc at
// most (the rules let an owner list its own check-ins by userId). Or its
// first itinerary bonus (first_itinerary_bonuses/{uid}, held: true), or a
// held itinerary bonus, which the same release pays.
export async function hasHeldCheckins(uid) {
  if (!db || !uid) return false;
  try {
    const snap = await getDocs(query(collection(db, 'checkins'), where('userId', '==', uid), where('payoutHeld', '==', true), limit(1)));
    if (!snap.empty) return true;
  } catch {
    /* fall through to the bonus */
  }
  try {
    const bonus = await getDoc(doc(db, 'first_itinerary_bonuses', uid));
    if (bonus.exists() && bonus.data()?.held === true) return true;
  } catch {
    /* fall through to the itinerary bonuses */
  }
  // A held itinerary bonus (api/_lib/itineraryBonus.js: a guest's, or an
  // account's before its email was verified), which the same release pays.
  try {
    const trips = await getDocs(query(collection(db, 'itinerary_bonuses'), where('userId', '==', uid), where('held', '==', true), limit(1)));
    return !trips.empty;
  } catch {
    return false;
  }
}

export async function releaseGuestPayouts({ fetchImpl = fetch, uid = auth?.currentUser?.uid } = {}) {
  try {
    const r = await fetchImpl(`${API_BASE}/api/release-guest-payouts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
      body: '{}',
    });
    if (!r.ok) return null;
    const body = await r.json().catch(() => null);
    if (!body || typeof body.awarded !== 'number') return null;
    if (!body.more && uid) {
      try {
        localStorage.removeItem(`${PENDING_PREFIX}${uid}`);
      } catch {
        /* the next launch just asks once more */
      }
    }
    return body;
  } catch {
    return null;
  }
}
