// The itinerary bonus (owner, item 19): +100 for making an itinerary, paid
// by the server (api/_lib/itineraryBonus.js), which also decides everything
// else: a solo itinerary pays once per city for life; a group trip pays its
// owner once per city for life, once a friend has joined, while it's under a
// day old; either needs 2 or more real places; at most 3 a day; and only a
// real account (verified email, phone, or Google/Apple) is paid: a guest's
// or an unverified account's is held until it is. This side only asks,
// after an itinerary is made, and shows what the server said: "+100 points"
// (ItineraryPointsPop.jsx) with the server's amount, a plain-words note for
// a held one or the day's limit, nothing for anything else.
export const ITINERARY_POINTS = 100;
export const ITINERARY_BONUSES_PER_DAY = 3;
// Fewer real stops than this and the server pays nothing, so the app
// doesn't ask.
export const MIN_ITINERARY_STOPS = 2;
// A group trip pays only while it's this young (the server checks too).
export const GROUP_BONUS_WINDOW_MS = 24 * 60 * 60 * 1000;
// The server's answer, for ItineraryPointsPop to show.
export const ITINERARY_BONUS_EVENT = 'lh:itinerary-bonus';

// The words (Mapr's voice: contractions, no em dashes, no exclamation marks).
export const ITINERARY_BONUS_COPY = {
  points: (n) => `+${n} points`,
  label: 'for your new itinerary',
  dailyLimit: `You've earned itinerary points ${ITINERARY_BONUSES_PER_DAY} times today. Plan more tomorrow for more points.`,
  held: `Your ${ITINERARY_POINTS} itinerary points are waiting for you. They're yours once you sign up.`,
  heldUnverified: `Your ${ITINERARY_POINTS} points are waiting. Verify your email to get them.`,
};

// What to show for an answer: { pop: n } for points paid, { note } for a
// held bonus or the day's limit, null for nothing (already paid, too few
// real stops, a failure: the traveler did nothing wrong, so no message).
export function itineraryBonusNotice(out) {
  if (!out || out.ok !== true) return null;
  const n = Number(out.awarded) || 0;
  if (n > 0) return { pop: n };
  if (out.held === true) return { note: out.holdReason === 'unverified' ? ITINERARY_BONUS_COPY.heldUnverified : ITINERARY_BONUS_COPY.held };
  if (out.reason === 'daily-limit') return { note: ITINERARY_BONUS_COPY.dailyLimit };
  return null;
}

const distinct = (ids) => [...new Set((ids || []).filter((id) => typeof id === 'string' && id))];

// Asks the server. Resolves to its answer ({ ok, awarded, held, already,
// reason }) or null. Best effort, never throws.
export async function claimItineraryBonus(ask, { fetchImpl } = {}) {
  try {
    const { authHeaders } = await import('./apiAuth');
    const { API_BASE } = await import('./apiBase');
    const r = await (fetchImpl || fetch)(`${API_BASE}/api/itinerary-bonus`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
      body: JSON.stringify(ask),
    });
    const body = await r.json().catch(() => null);
    return body && typeof body === 'object' ? body : null;
  } catch {
    return null;
  }
}

// After a paid one: the day counts toward the solo streak on the server
// (streak_activity), so ask it to close today now, like after a check-in.
// The header's badge turns green from its live streak doc.
export async function closeStreakDayAfterBonus() {
  try {
    const { closeSoloToday } = await import('./soloStreaks');
    await closeSoloToday();
  } catch {
    /* the next check-in or app start closes it */
  }
}

// Asks, then tells: the pop (or note) through ITINERARY_BONUS_EVENT, and the
// streak day after points. Resolves to the server's answer (or null).
export async function claimItineraryBonusAndTell(ask, { claim = claimItineraryBonus, closeDay = closeStreakDayAfterBonus } = {}) {
  const out = await claim(ask);
  if (out?.ok === true && Number(out.awarded) > 0) closeDay();
  if (itineraryBonusNotice(out) && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(ITINERARY_BONUS_EVENT, { detail: out }));
  return out;
}

// A solo itinerary was just made (the + planner's Start Your Visit, or
// Mapr). Skips the ask when it can't pay: signed out, or fewer than 2 stops.
export function claimSoloItineraryBonus({ uid, regionId, stopIds }, opts) {
  const ids = distinct(stopIds);
  if (!uid || !regionId || ids.length < MIN_ITINERARY_STOPS) return Promise.resolve(null);
  return claimItineraryBonusAndTell({ kind: 'solo', regionId, stopIds: ids }, opts);
}

const createdMs = (t) => (typeof t?.toMillis === 'function' ? t.toMillis() : typeof t?.seconds === 'number' ? t.seconds * 1000 : null);

// Group trips this app run already has the server's last word on (paid,
// held, already, too old, not on it), so more stops or members don't ask
// again. Too few stops, no friend yet, the day's limit or a failed owner
// lookup can still change.
const settledGroups = new Set();
const OPEN_REASONS = new Set(['too-few-stops', 'no-member', 'daily-limit', 'try-later']);
const groupSettled = (out) => out?.ok === true && !OPEN_REASONS.has(out.reason);
const members = (trip, extra) => distinct([...(Array.isArray(trip?.memberUids) ? trip.memberUids : []), ...(extra ? [extra] : [])]);

// A group trip made in the last day that you're on now has a friend who
// joined and 2 or more stops (group trips start empty, so this runs when
// stops are added and when someone accepts). The server pays the trip's
// owner, once per owner and city; asked by another member, it answers 0
// (nothing to show here). joinedUid: who just accepted, before the trip
// doc shows it.
export function claimGroupItineraryBonus({ uid, trip, landmarkIds, joinedUid = null, nowMs = Date.now() }, opts) {
  if (!uid || !trip?.id || settledGroups.has(trip.id)) return Promise.resolve(null);
  const people = members(trip, joinedUid);
  if (!people.includes(uid) || people.length < 2) return Promise.resolve(null);
  const made = createdMs(trip.createdAt);
  // A trip still saving has no server time yet: it's new.
  if (made != null && nowMs - made > GROUP_BONUS_WINDOW_MS) return Promise.resolve(null);
  if (distinct(landmarkIds ?? trip.landmarkIds).length < MIN_ITINERARY_STOPS) return Promise.resolve(null);
  return claimItineraryBonusAndTell({ kind: 'group', groupTripId: trip.id }, opts).then((out) => {
    if (groupSettled(out)) settledGroups.add(trip.id);
    return out;
  });
}
