import { describe, it, expect } from 'vitest';
import {
  computeStreakDays,
  computeBadges,
  closestUnearnedBadge,
  hasCheckedInToday,
  hasSecuredStreakToday,
  msUntilStreakLapse,
  todaysActionCount,
  PICKS_STREAK_THRESHOLD,
  ALL_BADGES,
  RETIRED_BADGES,
  badgesForDisplay,
  RANKS_CUTOVER,
  RANKS_CUTOVER_SECONDS,
  preCutoverCheckinCount,
  retiredBadgesEarned,
  withGrandfathered,
} from './streaks';
import { RANKS } from './ranks';

const sec = (isoDate) => Math.floor(new Date(isoDate).getTime() / 1000);
const checkin = (isoDate) => ({ createdAt: { seconds: sec(isoDate) } });
const vote = (isoDate, landmarkId) => ({ at: new Date(isoDate).getTime(), landmarkId });
// PICKS_STREAK_THRESHOLD distinct-landmark votes on the same day.
const votesOn = (isoDate, count = PICKS_STREAK_THRESHOLD) =>
  Array.from({ length: count }, (_, i) => vote(isoDate, `landmark-${i}`));

describe('computeStreakDays', () => {
  it('is zero with no check-ins', () => {
    expect(computeStreakDays([])).toBe(0);
  });

  it('counts consecutive days ending today', () => {
    const now = new Date('2026-03-10T12:00:00Z');
    const checkins = [checkin('2026-03-10T08:00:00Z'), checkin('2026-03-09T08:00:00Z'), checkin('2026-03-08T08:00:00Z')];
    expect(computeStreakDays(checkins, now)).toBe(3);
  });

  it('still counts through yesterday if today has no check-in yet', () => {
    const now = new Date('2026-03-10T23:00:00Z');
    const checkins = [checkin('2026-03-09T08:00:00Z'), checkin('2026-03-08T08:00:00Z')];
    expect(computeStreakDays(checkins, now)).toBe(2);
  });

  it('is broken by a gap', () => {
    const now = new Date('2026-03-10T12:00:00Z');
    const checkins = [checkin('2026-03-10T08:00:00Z'), checkin('2026-03-07T08:00:00Z')];
    expect(computeStreakDays(checkins, now)).toBe(1);
  });

  it('is zero if the most recent check-in was more than a day ago', () => {
    const now = new Date('2026-03-10T12:00:00Z');
    const checkins = [checkin('2026-03-05T08:00:00Z')];
    expect(computeStreakDays(checkins, now)).toBe(0);
  });

  it('counts multiple check-ins on the same day as one day', () => {
    const now = new Date('2026-03-10T12:00:00Z');
    const checkins = [checkin('2026-03-10T08:00:00Z'), checkin('2026-03-10T20:00:00Z')];
    expect(computeStreakDays(checkins, now)).toBe(1);
  });

  it('counts a day with PICKS_STREAK_THRESHOLD distinct Mapr Picks votes the same as a check-in', () => {
    const now = new Date('2026-03-10T12:00:00Z');
    const checkins = [checkin('2026-03-09T08:00:00Z')];
    const feedback = votesOn('2026-03-10T08:00:00Z');
    expect(computeStreakDays(checkins, now, feedback)).toBe(2);
  });

  it('does not count a day with fewer than PICKS_STREAK_THRESHOLD votes', () => {
    const now = new Date('2026-03-10T12:00:00Z');
    const checkins = [checkin('2026-03-09T08:00:00Z')];
    const feedback = votesOn('2026-03-10T08:00:00Z', PICKS_STREAK_THRESHOLD - 1);
    expect(computeStreakDays(checkins, now, feedback)).toBe(1);
  });

  it('does not double-count repeat votes on the same landmark toward the threshold', () => {
    const now = new Date('2026-03-10T12:00:00Z');
    const checkins = [checkin('2026-03-09T08:00:00Z')];
    // Same landmark voted on PICKS_STREAK_THRESHOLD times -- only 1 distinct id.
    const feedback = Array.from({ length: PICKS_STREAK_THRESHOLD }, () => vote('2026-03-10T08:00:00Z', 'same-landmark'));
    expect(computeStreakDays(checkins, now, feedback)).toBe(1);
  });

  it('bridges a gap in check-ins with a qualifying picks-voting day', () => {
    const now = new Date('2026-03-10T12:00:00Z');
    const checkins = [checkin('2026-03-10T08:00:00Z'), checkin('2026-03-08T08:00:00Z')];
    const feedback = votesOn('2026-03-09T08:00:00Z');
    expect(computeStreakDays(checkins, now, feedback)).toBe(3);
  });
});

describe('hasCheckedInToday', () => {
  it('is true for a check-in earlier the same UTC day', () => {
    const now = new Date('2026-03-10T20:00:00Z');
    expect(hasCheckedInToday([checkin('2026-03-10T08:00:00Z')], now)).toBe(true);
  });

  it('is false with no check-ins today', () => {
    const now = new Date('2026-03-10T20:00:00Z');
    expect(hasCheckedInToday([checkin('2026-03-09T08:00:00Z')], now)).toBe(false);
  });
});

describe('hasSecuredStreakToday', () => {
  it('is true with a real check-in today, no votes needed', () => {
    const now = new Date('2026-03-10T20:00:00Z');
    expect(hasSecuredStreakToday([checkin('2026-03-10T08:00:00Z')], [], now)).toBe(true);
  });

  it('is true with PICKS_STREAK_THRESHOLD votes today, with no check-in at all', () => {
    const now = new Date('2026-03-10T20:00:00Z');
    expect(hasSecuredStreakToday([], votesOn('2026-03-10T08:00:00Z'), now)).toBe(true);
  });

  it('is false with neither a check-in nor enough votes today', () => {
    const now = new Date('2026-03-10T20:00:00Z');
    expect(hasSecuredStreakToday([], votesOn('2026-03-10T08:00:00Z', PICKS_STREAK_THRESHOLD - 1), now)).toBe(false);
  });

  it("ignores votes from a day other than today", () => {
    const now = new Date('2026-03-10T20:00:00Z');
    expect(hasSecuredStreakToday([], votesOn('2026-03-09T08:00:00Z'), now)).toBe(false);
  });
});

describe('todaysActionCount', () => {
  it('counts distinct landmarks voted on today', () => {
    const now = new Date('2026-03-10T20:00:00Z');
    expect(todaysActionCount([], votesOn('2026-03-10T08:00:00Z', 2), now)).toBe(2);
  });

  it('ignores votes from a day other than today', () => {
    const now = new Date('2026-03-10T20:00:00Z');
    expect(todaysActionCount([], votesOn('2026-03-09T08:00:00Z'), now)).toBe(0);
  });

  it('does not double-count repeat votes on the same landmark', () => {
    const now = new Date('2026-03-10T20:00:00Z');
    const feedback = Array.from({ length: 3 }, () => vote('2026-03-10T08:00:00Z', 'same-landmark'));
    expect(todaysActionCount([], feedback, now)).toBe(1);
  });
});

describe('computeBadges', () => {
  it('awards nothing below every threshold', () => {
    expect(computeBadges({ checkinsCount: 0, citiesCount: 0, streakDays: 0 })).toEqual([]);
  });

  it('awards the right milestones for a strong run', () => {
    const badges = computeBadges({ landmarksCount: 10, checkinsCount: 10, citiesCount: 3, streakDays: 7 });
    const ids = badges.map((b) => b.id);
    expect(ids).toContain('rank-1');
    expect(ids).toContain('rank-2');
    expect(ids).toContain('rank-3');
    expect(ids).not.toContain('rank-4');
    // The check-in ladder is retired: nobody earns it any more.
    expect(ids).not.toContain('checkins-1');
    expect(ids).not.toContain('checkins-10');
    expect(ids).toContain('cities-2');
    expect(ids).toContain('cities-3');
    expect(ids).toContain('streak-3');
    expect(ids).toContain('streak-7');
    expect(ids).not.toContain('streak-30');
  });

  it('only awards the welcome badge once onboarding is marked complete', () => {
    const without = computeBadges({ checkinsCount: 0, citiesCount: 0, streakDays: 0 });
    expect(without.map((b) => b.id)).not.toContain('welcome');
    const withIt = computeBadges({ checkinsCount: 0, citiesCount: 0, streakDays: 0, onboardingCompleted: true });
    expect(withIt.map((b) => b.id)).toContain('welcome');
  });

  it('ignores extra-kind badges entirely when no extra counts are given', () => {
    const badges = computeBadges({ checkinsCount: 100, citiesCount: 3, streakDays: 30 });
    expect(badges.map((b) => b.id)).not.toContain('friend-finder');
  });

  it('awards extra-kind badges (numeric and boolean) once their counts are given', () => {
    const badges = computeBadges({
      checkinsCount: 0,
      citiesCount: 0,
      streakDays: 0,
      extra: { friends: 5, photoCheckins: 3, top10: true, nightOwl: false },
    });
    const ids = badges.map((b) => b.id);
    expect(ids).toContain('friend-finder');
    expect(ids).toContain('competitor'); // boolean true counts as >= 1
    expect(ids).not.toContain('photo-contributor'); // 3 < 10
    expect(ids).not.toContain('night-owl'); // boolean false
  });

  it('rank badges stack on the landmarks kind; the retired check-in ladder is never awarded', () => {
    const ids = computeBadges({ landmarksCount: 100, checkinsCount: 100, citiesCount: 0, streakDays: 0 }).map((b) => b.id);
    expect(ids).toEqual(['rank-1', 'rank-2', 'rank-3', 'rank-4', 'rank-5', 'rank-6', 'rank-7', 'rank-8']);
    for (const id of ['checkins-25', 'expedition', 'cartographer']) expect(ids).not.toContain(id);
  });
});

describe('closestUnearnedBadge', () => {
  it('picks the smallest remaining gap across kinds', () => {
    // 4 landmarks -> 1 away from rank-2 (Wanderer); 0 cities -> 2 away from cities-2.
    const closest = closestUnearnedBadge({ landmarksCount: 4, checkinsCount: 4, citiesCount: 0, streakDays: 0 });
    expect(closest.id).toBe('rank-2');
  });

  it('never targets a retired badge', () => {
    // 4 check-ins was 1 away from the old checkins-5; it is no target now.
    const closest = closestUnearnedBadge({ landmarksCount: 1, checkinsCount: 4, citiesCount: 1, streakDays: 0 });
    expect(closest.retired).toBeUndefined();
    expect(closest.id).toBe('cities-2');
  });

  it('is null once every original-kind badge is earned', () => {
    // 10,000 landmarks is the top rank (Legendary Landmark Hunter).
    expect(closestUnearnedBadge({ landmarksCount: 10000, checkinsCount: 100, citiesCount: 3, streakDays: 30, onboardingCompleted: true })).toBeNull();
  });
});

describe('msUntilStreakLapse', () => {
  // The streak day is the LOCAL day, so these are local times (they used
  // UTC instants and failed in any zone but UTC).
  it('counts down to the next local midnight', () => {
    expect(msUntilStreakLapse(new Date(2026, 2, 10, 19, 0, 0))).toBe(5 * 60 * 60 * 1000);
    expect(msUntilStreakLapse(new Date(2026, 2, 10, 23, 59, 59))).toBe(1000);
  });

  it('is a full day right at midnight', () => {
    expect(msUntilStreakLapse(new Date(2026, 2, 10, 0, 0, 0))).toBe(24 * 60 * 60 * 1000);
  });
});

describe('displayStreakCount (lapsed stored streaks)', () => {
  const now = new Date(2026, 5, 10, 15, 0, 0);
  const key = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  it('keeps the count when completed today or yesterday', async () => {
    const { displayStreakCount } = await import('./streaks');
    expect(displayStreakCount({ count: 7, lastCompletedDay: key(now) }, now)).toBe(7);
    expect(displayStreakCount({ count: 7, lastCompletedDay: key(new Date(2026, 5, 9)) }, now)).toBe(7);
  });
  it('shows 0 once a day has been missed with no freeze', async () => {
    const { displayStreakCount } = await import('./streaks');
    expect(displayStreakCount({ count: 7, lastCompletedDay: key(new Date(2026, 5, 8)) }, now)).toBe(0);
  });
  it('keeps the count when today is frozen even if yesterday was missed', async () => {
    const { displayStreakCount } = await import('./streaks');
    const streak = { count: 7, lastCompletedDay: key(new Date(2026, 5, 8)), frozenDays: [key(now)] };
    expect(displayStreakCount(streak, now)).toBe(7);
  });
  it('keeps the count when yesterday was frozen', async () => {
    const { displayStreakCount } = await import('./streaks');
    const streak = { count: 7, lastCompletedDay: key(new Date(2026, 5, 8)), frozenDays: [key(new Date(2026, 5, 9))] };
    expect(displayStreakCount(streak, now)).toBe(7);
  });
});

describe('badge catalog: ranks, extras, retired', () => {
  const names = (list) => list.map((b) => b.label);

  it('has one rank badge per level, from RANKS, kind landmarks', () => {
    const ranks = ALL_BADGES.filter((b) => b.kind === 'landmarks');
    expect(ranks.map((b) => b.id)).toEqual(RANKS.map((r) => `rank-${r.level}`));
    expect(ranks.map((b) => [b.label, b.n])).toEqual(RANKS.map((r) => [r.name, r.n]));
    expect(ranks[0]).toMatchObject({ id: 'rank-1', label: 'Explorer', n: 1 });
    expect(ranks[3]).toMatchObject({ id: 'rank-4', label: 'Adventurer', n: 20 });
    expect(ranks[9]).toMatchObject({ id: 'rank-10', label: 'Globetrotter', n: 200 });
  });

  it('no two badges share a name, retired ones included', () => {
    const all = names([...ALL_BADGES, ...RETIRED_BADGES]);
    expect(new Set(all).size).toBe(all.length);
  });

  it('cities-3 is City Collector, same bar as before', () => {
    expect(ALL_BADGES.find((b) => b.id === 'cities-3')).toMatchObject({ kind: 'cities', n: 3, label: 'City Collector' });
  });

  it('the six check-in ladder badges are retired, not in the active catalog', () => {
    const ids = ['checkins-1', 'checkins-5', 'checkins-10', 'checkins-25', 'expedition', 'cartographer'];
    expect(RETIRED_BADGES.map((b) => b.id)).toEqual(ids);
    expect(RETIRED_BADGES.every((b) => b.retired)).toBe(true);
    for (const id of ids) expect(ALL_BADGES.some((b) => b.id === id)).toBe(false);
  });

  it('a retired badge shows only for someone who earned it', () => {
    const shown = badgesForDisplay({ 'checkins-1': { seconds: 1 }, cartographer: { seconds: 2 } }).map((b) => b.id);
    expect(shown).toContain('checkins-1');
    expect(shown).toContain('cartographer');
    expect(shown).not.toContain('checkins-5');
    const none = badgesForDisplay({}).map((b) => b.id);
    for (const b of RETIRED_BADGES) expect(none).not.toContain(b.id);
    expect(none).toHaveLength(ALL_BADGES.length);
  });

  it('every other badge is unchanged', () => {
    const extras = [
      ['cities-2', 'cities', 2, 'City Hopper'],
      ['streak-3', 'streak', 3, '3-Day Streak'],
      ['streak-7', 'streak', 7, '7-Day Streak'],
      ['streak-30', 'streak', 30, '30-Day Streak'],
      ['welcome', 'milestone', 1, 'Welcome'],
      ['photo-contributor', 'photoCheckins', 10, 'Photo Contributor'],
      ['reviewer', 'fiveStarReview', 1, 'Reviewer'],
      ['describer', 'factLandmarks', 3, 'Describer'],
      ['friend-finder', 'friends', 5, 'Friend Finder'],
      ['competitor', 'top10', 1, 'Competitor'],
      ['tag-team', 'tagTeam', 1, 'Tag Team'],
      ['regional-master', 'regionMax', 20, 'Regional Master'],
      ['cross-country', 'states', 5, 'Cross-Country'],
      ['continent-hopper', 'countries', 3, 'Continent Hopper'],
      ['planner', 'tripLandmarks', 1, 'Planner'],
      ['route-optimizer', 'tripLandmarks', 5, 'Route Optimizer'],
      ['all-star', 'allStarWeek', 1, 'All-Star'],
      ['cuisine-explorer', 'cuisineTypes', 5, 'Cuisine Explorer'],
      ['night-owl', 'nightOwl', 1, 'Night Owl'],
      ['golden-hour', 'goldenHour', 1, 'Golden Hour'],
    ];
    for (const [id, kind, n, label] of extras) expect(ALL_BADGES.find((b) => b.id === id)).toMatchObject({ kind, n, label });
    // Ranks + City Collector + these, nothing else.
    expect(ALL_BADGES).toHaveLength(RANKS.length + 1 + extras.length);
  });
});

describe('retired badges are grandfathered from check-ins before the cutover', () => {
  const before = RANKS_CUTOVER_SECONDS - 3 * 86400;
  const after = RANKS_CUTOVER_SECONDS + 3600;
  // n real check-ins at different places, each at `at` (+1 min apiece).
  const visits = (n, at, extra = {}) => Array.from({ length: n }, (_, i) => ({ id: `${at}-${i}`, landmarkId: `p${i}`, visited: true, createdAt: { seconds: at + i * 60 }, ...extra }));
  const ids = (list) => list.map((b) => b.id);

  it('cuts over at the start of 2026-12-17, Eastern', () => {
    expect(RANKS_CUTOVER.toISOString()).toBe('2026-12-17T05:00:00.000Z');
  });

  it('counts only real check-ins before the cutover, one per place per day', () => {
    const rows = [
      ...visits(5, before),
      { id: 'same-day', landmarkId: 'p0', visited: true, createdAt: { seconds: before + 600 } }, // repeat of p0 that day
      { id: 'rated', landmarkId: 'r', ratingOnly: true, createdAt: { seconds: before } },
      { id: 'pending', landmarkId: 'q', visited: true, createdAt: null },
      ...visits(20, after),
    ];
    expect(preCutoverCheckinCount(rows)).toBe(5);
  });

  it('earned before the cutover (never saved): shown', () => {
    const pre = preCutoverCheckinCount(visits(12, before));
    expect(ids(retiredBadgesEarned({}, pre))).toEqual(['checkins-1', 'checkins-5', 'checkins-10']);
    const shown = ids(badgesForDisplay({}, pre));
    expect(shown).toContain('checkins-10');
    expect(shown).not.toContain('checkins-25');
    const marked = withGrandfathered({}, pre);
    expect(marked['checkins-5']).toEqual({ grandfathered: true });
    expect(marked['checkins-25']).toBeUndefined();
  });

  it('check-ins only after the cutover: hidden', () => {
    const pre = preCutoverCheckinCount(visits(150, after));
    expect(pre).toBe(0);
    expect(retiredBadgesEarned({}, pre)).toEqual([]);
    for (const b of RETIRED_BADGES) expect(ids(badgesForDisplay({}, pre))).not.toContain(b.id);
    expect(withGrandfathered({}, pre)).toEqual({});
  });

  it('only the check-ins before the cutover count toward the bar', () => {
    const pre = preCutoverCheckinCount([...visits(4, before), ...visits(30, after)]);
    expect(ids(retiredBadgesEarned({}, pre))).toEqual(['checkins-1']);
  });

  it('already saved: shown, with its saved date kept', () => {
    const saved = { cartographer: { seconds: 5 } };
    expect(ids(retiredBadgesEarned(saved, 0))).toEqual(['cartographer']);
    expect(ids(badgesForDisplay(saved, 0))).toContain('cartographer');
    expect(withGrandfathered(saved, 200).cartographer).toEqual({ seconds: 5 });
  });
});
