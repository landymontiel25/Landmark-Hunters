import { getRegionalLeaderboard, rankOf, subscribeLeaderboard } from './leaderboard';

// Where the first check-in puts you (onboarding, 2026-12-06): your rank in
// the trip's city and worldwide, this week, from the same boards Profile
// and the header read. Each is null when you're past the top of that board
// or it couldn't load; the screen then says something true and positive
// instead, never "no data".
const PERIOD = 'weekly';

function rankIn(entries, uid) {
  const idx = (entries || []).findIndex((e) => e.userId === uid);
  return idx >= 0 ? rankOf(entries, idx) : null;
}

// The weekly top 50 once, like the header's live board, then let go.
function globalBoard(topN = 50) {
  return new Promise((resolve) => {
    let unsub = null;
    let done = false;
    const finish = (entries) => {
      if (done) return;
      done = true;
      resolve(entries);
      // The first snapshot can land before subscribeLeaderboard returns.
      if (unsub) unsub();
    };
    try {
      unsub = subscribeLeaderboard(PERIOD, finish, topN, () => finish([]));
      if (done) unsub();
    } catch {
      finish([]);
    }
  });
}

export async function firstWinRanks(uid, regionId) {
  if (!uid) return { city: null, global: null };
  const [regional, global] = await Promise.all([
    regionId ? getRegionalLeaderboard(PERIOD, regionId).catch(() => []) : Promise.resolve([]),
    globalBoard().catch(() => []),
  ]);
  return { city: rankIn(regional, uid), global: rankIn(global, uid) };
}
