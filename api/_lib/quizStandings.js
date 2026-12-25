import { periodKeys, dateFromDayId } from './leaderboardPoints.js';

// Where a finished quiz left you on the board (owner's dad, 2026-12-25:
// "below this picture I should have my standings compared to my friends").
// Read AFTER the quiz's own transaction has paid, from the same entries the
// boards show (leaderboard_entries/{period}_{periodKey}_{uid}), so every
// number is the server's, never made up on the phone.
//
// Friends: you plus every friend (friend_edges you own) who has an entry for
// the period, ranked the way Profile's Friends board ranks them
// (src/lib/leaderboard.js getFriendsLeaderboard + rankOf): by points,
// competition rank, so people on the same points share a rank. A friend
// whose account is gone (no users doc) is left out, as Profile's friend
// list leaves them out.
//
// Overall: when no friend has an entry for the period (a board of just you
// says nothing), your place among everyone with an entry, from count
// aggregations on the existing period + periodKey + points index.
//
// "Before" is your points before the run, placed against the others'
// CURRENT points: either given (pointsBefore, which the city quiz reads in
// its paying transaction and keeps on the round, so a refresh after the
// streak day pays still counts from the same start), or your points now
// minus this run's delta (the server's own). The board as it was is not
// stored, so a friend who scored in the same moment counts at their new
// total.
//
// Best effort: any failure or a read slower than STANDINGS_TIMEOUT_MS gives
// null, and the quiz's answer goes out without standings.

export const STANDINGS_PERIODS = ['weekly', 'monthly', 'yearly'];
export const STANDINGS_TIMEOUT_MS = 1500;

// A period from a request body: one of the three, else weekly (a bad value
// never fails the quiz save; it only picks which board the standing is on).
export function standingsPeriod(value) {
  return STANDINGS_PERIODS.includes(value) ? value : 'weekly';
}

// The board key a period has on the caller's day ("y-m-d", month 0-based),
// the same one leaderboardPointWrites files points under.
export function standingsPeriodKey(period, dayId) {
  return periodKeys(dateFromDayId(dayId))[standingsPeriod(period)];
}

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

// A shown name: a short non-empty string that is not an email address.
function shownName(...candidates) {
  for (const c of candidates) {
    if (typeof c !== 'string') continue;
    const t = c.trim();
    if (t && t.length <= 200 && !t.includes('@')) return t;
  }
  return 'A friend';
}

// Competition rank of `points` among others' points: 1 + how many have more.
const rankAmong = (points, others) => 1 + others.filter((p) => p > points).length;

async function readStandings(db, uid, { delta, dayId, period, periodKey, pointsBefore: givenBefore }) {
  const key = typeof periodKey === 'string' && periodKey ? periodKey : standingsPeriodKey(period, dayId);
  const entries = db.collection('leaderboard_entries');
  const mineSnap = await entries.doc(`${period}_${key}_${uid}`).get();
  // No entry: you aren't on this board, so there is no standing to show.
  if (!mineSnap.exists) return null;
  const points = num(mineSnap.data()?.points);
  const known = Number.isFinite(givenBefore);
  const gained = known ? Math.max(0, points - givenBefore) : Math.max(0, num(delta));
  const pointsBefore = known ? givenBefore : points - gained;
  const base = { period, pointsGained: gained, points, pointsBefore };

  const edgesSnap = await db.collection('friend_edges').where('owner', '==', uid).get();
  const edges = edgesSnap.docs.map((d) => d.data()).filter((e) => typeof e?.friend === 'string' && e.friend && e.friend !== uid);
  const byUid = new Map(edges.map((e) => [e.friend, e]));
  let friends = [];
  if (byUid.size) {
    const ids = [...byUid.keys()];
    const snaps = await db.getAll(...ids.map((id) => entries.doc(`${period}_${key}_${id}`)));
    const withEntries = ids.map((id, i) => [id, snaps[i]]).filter(([, s]) => s?.exists);
    if (withEntries.length) {
      const users = await db.getAll(...withEntries.map(([id]) => db.collection('users').doc(id)));
      friends = withEntries
        .map(([id, s], i) => (users[i]?.exists ? { id, points: num(s.data()?.points), name: shownName(users[i].data()?.username, byUid.get(id)?.friendName, s.data()?.userName) } : null))
        .filter(Boolean);
    }
  }

  if (friends.length) {
    const others = friends.map((f) => f.points);
    const rank = rankAmong(points, others);
    const rankBefore = rankAmong(pointsBefore, others);
    // The after board, you first among anyone on your points, so "above" is
    // the nearest friend with more points and "below" the next one down.
    const board = [{ id: uid, points, you: true }, ...friends].sort((a, b) => b.points - a.points || (a.you ? -1 : b.you ? 1 : 0));
    const at = board.findIndex((r) => r.you);
    const row = (r) => (r ? { name: r.name, points: r.points, rank: rankAmong(r.points, board.map((x) => x.points)) } : null);
    return { ...base, scope: 'friends', rank, rankBefore, total: board.length, movement: rankBefore - rank, above: row(board[at - 1]), below: row(board[at + 1]) };
  }

  const onBoard = entries.where('period', '==', period).where('periodKey', '==', key);
  const count = async (q) => num((await q.count().get()).data()?.count);
  // Ordered by points descending so the one composite index there is
  // (period ASC, periodKey ASC, points DESC) serves the range; without the
  // orderBy the range runs ascending and needs an index that doesn't exist.
  const higherThan = (p) => onBoard.where('points', '>', p).orderBy('points', 'desc');
  const [higher, higherBefore, total] = await Promise.all([
    count(higherThan(points)),
    count(higherThan(pointsBefore)),
    count(onBoard),
  ]);
  const rank = higher + 1;
  // Your own entry (now at `points`) is counted as higher than your old
  // total whenever the run paid anything: take it back out.
  const rankBefore = higherBefore - (points > pointsBefore ? 1 : 0) + 1;
  return { ...base, scope: 'overall', rank, rankBefore, total: Math.max(total, rank), movement: rankBefore - rank, above: null, below: null };
}

// -> { period, scope: 'friends'|'overall', rank, rankBefore, total,
//      movement, pointsGained, points, pointsBefore, above, below } or null.
// above/below: { name, points, rank } (friends scope only, else null).
// periodKey and pointsBefore are optional: without them the key comes from
// dayId and "before" is your points now minus delta.
export async function quizStandings(db, uid, { delta = 0, dayId, period = 'weekly', periodKey = null, pointsBefore = null } = {}, { timeoutMs = STANDINGS_TIMEOUT_MS } = {}) {
  if (!db || !uid) return null;
  let timer = null;
  try {
    const timeout = new Promise((resolve) => {
      timer = setTimeout(() => resolve(null), timeoutMs);
    });
    return await Promise.race([readStandings(db, uid, { delta, dayId, period: standingsPeriod(period), periodKey, pointsBefore: pointsBefore == null ? NaN : Number(pointsBefore) }), timeout]);
  } catch (e) {
    console.warn('[quiz-standings] skipped', e?.message || e);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
