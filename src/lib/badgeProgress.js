import { ALL_BADGES } from './streaks';

// How far along each badge is, for the badge grid on a profile
// (components/profile/BadgesGrid.jsx). `counts` is BadgesContext's
// badgeCounts (or the part of it known for someone else); a badge's count
// is counts[badge.kind], where true/false count as 1/0.

export function badgeCount(badge, counts) {
  const n = Number(counts?.[badge.kind]);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

export function badgeProgress(badge, counts, earnedAt = {}) {
  const count = badgeCount(badge, counts);
  const earned = !!earnedAt?.[badge.id] || count >= badge.n;
  return { count, earned, pct: earned ? 1 : Math.min(1, count / badge.n) };
}

// The next badge of the same kind with a higher bar (5 check-ins after the
// first one), or null when this is the top one.
export function nextTier(badge, all = ALL_BADGES) {
  return all.filter((b) => b.kind === badge.kind && b.n > badge.n).sort((a, b) => a.n - b.n)[0] || null;
}

// What a count is a count of, for "3 of 5 check-ins". Kinds that are a
// yes/no (Night Owl, Reviewer) have none.
const UNITS = {
  landmarks: 'landmarks visited',
  checkins: 'check-ins',
  cities: 'cities',
  streak: 'days in a row',
  photoCheckins: 'check-ins with a photo',
  factLandmarks: 'landmarks with your facts',
  friends: 'friends',
  regionMax: 'landmarks in one region',
  states: 'states',
  countries: 'countries',
  tripLandmarks: 'places on one trip',
  cuisineTypes: 'food spots',
};

export function progressText(badge, count) {
  const unit = UNITS[badge.kind];
  if (!unit) return count >= badge.n ? 'Done' : 'Not yet';
  return `${Math.min(count, badge.n).toLocaleString()} of ${badge.n.toLocaleString()} ${unit}`;
}

// users/{uid}.badgeEarnedAt values: Firestore Timestamps ({ seconds }).
export function earnedDateText(ts) {
  const sec = ts?.seconds;
  if (!sec) return '';
  return new Date(sec * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
