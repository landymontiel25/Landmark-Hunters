import { itineraryBonusNotice, ITINERARY_BONUS_EVENT } from './itineraryBonus';

// Sharing an achievement (item 20, owner 2026-12-18): the pieces the
// celebrations share. The image is achievementCard.js, the words
// achievementCopy.js, the celebration AchievementCelebration.jsx.

/**
 * The account's total points, read from the server after an award has
 * landed: profile.bonusPoints plus every check-in's points, the same sum as
 * leaderboard.js getUserStats (the header and Profile). Never a number made
 * on the phone. null when there is no account, it is a guest, or the read
 * fails, so nothing shows a total it does not have.
 */
export async function serverTotalPoints(user, { getStats } = {}) {
  if (!user?.uid || user.isAnonymous === true) return null;
  try {
    // Loaded on use, so this file stays light for ItineraryPointsPop.
    const stats = await (getStats || (await import('./leaderboard')).getUserStats)(user.uid);
    const total = stats?.totalPoints;
    return typeof total === 'number' && Number.isFinite(total) ? total : null;
  } catch {
    return null;
  }
}

// A new itinerary was made: ItineraryCelebrationHost (mounted once in
// App.jsx) hears this and shows the celebration with its share card.
export const ITINERARY_CELEBRATE_EVENT = 'lh:itinerary-celebrate';
// The itinerary bonus (item 19, src/lib/itineraryBonus.js) sends the
// server's answer ({ ok, awarded, held, reason }) with this event; an open
// celebration then shows the points paid and reads the total again.
export { ITINERARY_BONUS_EVENT };

/** What the server paid, from the bonus event's answer: a number over 0, or null (held, the day's limit, nothing). */
export function bonusAmount(detail) {
  const n = Number(itineraryBonusNotice(detail)?.pop);
  return Number.isFinite(n) && n > 0 ? n : null;
}

// Whether the itinerary celebration is on screen. While it is, the paid
// bonus shows in it, and ItineraryPointsPop stays quiet: one celebration,
// not two. Set by ItineraryCelebrationHost.
let celebrationOpen = false;
export function setItineraryCelebrationOpen(open) {
  celebrationOpen = !!open;
}
export function isItineraryCelebrationOpen() {
  return celebrationOpen;
}

/**
 * Celebrates a new itinerary: congratulations, the total points and a
 * share card, ready to share (never sent on its own; the person taps
 * Share). kind: 'solo' or 'group'. stops: the stops (landmarks or the
 * planner's stops; their stored photos make the collage) or just a count.
 * awarded: what the server paid for it, when known; leave it out and the
 * points line stays off until the bonus event says.
 */
export function celebrateItinerary({ kind = 'solo', regionId = null, cityName = null, stops = [], awarded } = {}) {
  if (typeof window === 'undefined') return;
  const list = Array.isArray(stops) ? stops.filter(Boolean) : [];
  const detail = {
    kind: kind === 'group' ? 'group' : 'solo',
    regionId: regionId || null,
    cityName: cityName || null,
    stops: list,
    stopCount: Array.isArray(stops) ? list.length : Number.isFinite(stops) ? stops : 0,
    awarded: typeof awarded === 'number' && Number.isFinite(awarded) ? awarded : null,
  };
  window.dispatchEvent(new CustomEvent(ITINERARY_CELEBRATE_EVENT, { detail }));
}
