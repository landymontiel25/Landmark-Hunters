// The official ranking (owner's dad, 2026-12-16), the app's main progression:
// your level is how many different landmarks you've visited, the same number
// as Profile's "Landmarks" count (CheckInContext claimedMap: unique places
// with a real check-in). This list is the one source for the level on
// Profile, Full Stats, a friend's profile, the share image and the level-up
// popup, and for the rank badges in lib/streaks.js ALL_BADGES (rank-1 ..
// rank-20, kind 'landmarks'). Levels and rank badges pay no points.
export const RANKS = [
  { level: 1, name: 'Explorer', n: 1, icon: '\u{1F9ED}' },
  { level: 2, name: 'Wanderer', n: 5, icon: '\u{1F6B6}' },
  { level: 3, name: 'Discoverer', n: 10, icon: '\u{1F50E}' },
  { level: 4, name: 'Adventurer', n: 20, icon: '\u{26F0}\u{FE0F}' },
  { level: 5, name: 'Pathfinder', n: 35, icon: '\u{1F97E}' },
  { level: 6, name: 'Trailblazer', n: 50, icon: '\u{1F304}' },
  { level: 7, name: 'Voyager', n: 75, icon: '\u{26F5}' },
  { level: 8, name: 'Navigator', n: 100, icon: '\u{2693}' },
  { level: 9, name: 'Nomad', n: 150, icon: '\u{1F42A}' },
  { level: 10, name: 'Globetrotter', n: 200, icon: '\u{1F30D}' },
  { level: 11, name: 'World Traveler', n: 300, icon: '\u{1F9F3}' },
  { level: 12, name: 'Expedition Leader', n: 400, icon: '\u{1F392}' },
  { level: 13, name: 'Global Explorer', n: 500, icon: '\u{1F30F}' },
  { level: 14, name: 'Master Explorer', n: 750, icon: '\u{1F52D}' },
  { level: 15, name: 'Landmark Hunter', n: 1000, icon: '\u{1F3DB}\u{FE0F}' },
  { level: 16, name: 'Elite Landmark Hunter', n: 1500, icon: '\u{1F396}\u{FE0F}' },
  { level: 17, name: 'Grandmaster Hunter', n: 2000, icon: '\u{1F985}' },
  { level: 18, name: 'World Conqueror', n: 3000, icon: '\u{1F6A9}' },
  { level: 19, name: 'Living Legend', n: 5000, icon: '\u{1F3C6}' },
  { level: 20, name: 'Legendary Landmark Hunter', n: 10000, icon: '\u{1F451}' },
];

// Before the first visit there is no rank: level 0, "Not ranked yet", and
// Explorer (1 landmark) is the next one.
export const UNRANKED_NAME = 'Not ranked yet';

/**
 * Where `visited` unique landmarks put you: { level, name, n (this rank's
 * bar, 0 when unranked), next (the next rank or null at the top), progress
 * (0-1 from this rank's bar to the next one's; 1 at the top), toNext
 * (landmarks still needed; 0 at the top), visited }.
 */
export function rankFor(visited) {
  const v = Number.isFinite(Number(visited)) ? Math.max(0, Math.floor(Number(visited))) : 0;
  let idx = -1;
  for (let i = 0; i < RANKS.length; i += 1) if (v >= RANKS[i].n) idx = i;
  const cur = idx >= 0 ? RANKS[idx] : null;
  const next = RANKS[idx + 1] || null;
  const floor = cur ? cur.n : 0;
  return {
    level: cur ? cur.level : 0,
    name: cur ? cur.name : UNRANKED_NAME,
    icon: cur ? cur.icon : null,
    n: floor,
    next,
    progress: next ? Math.min(1, (v - floor) / (next.n - floor)) : 1,
    toNext: next ? next.n - v : 0,
    visited: v,
  };
}
