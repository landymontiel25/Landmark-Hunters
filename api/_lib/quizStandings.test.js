import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fakeDb, fakeFieldValue, fakeFieldPath } from './fakeDb.testutil.js';

vi.mock('firebase-admin/firestore', () => ({ FieldValue: fakeFieldValue, FieldPath: fakeFieldPath }));

const { quizStandings, standingsPeriod } = await import('./quizStandings.js');
const { periodKeys, dateFromDayId } = await import('./leaderboardPoints.js');

// Month 0-based, like the server's day keys: 2026-11-20 is December 20, 2026.
const DAY = '2026-11-20';
const KEYS = periodKeys(dateFromDayId(DAY));
const entry = (uid, points, period = 'weekly', extra = {}) => ({
  [`leaderboard_entries/${period}_${KEYS[period]}_${uid}`]: { userId: uid, userName: `${uid}-board`, period, periodKey: KEYS[period], points, ...extra },
});
const friend = (uid, friendName = `${uid}-edge`) => ({
  [`friend_edges/me_${uid}`]: { owner: 'me', friend: uid, friendName },
  [`users/${uid}`]: { username: `${uid}-live` },
});

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('standingsPeriod', () => {
  it('keeps weekly, monthly and yearly, and turns anything else into weekly', () => {
    expect(standingsPeriod('monthly')).toBe('monthly');
    expect(standingsPeriod('yearly')).toBe('yearly');
    for (const bad of [undefined, null, '', 'daily', 7, {}]) expect(standingsPeriod(bad)).toBe('weekly');
  });
});

describe('quizStandings among friends', () => {
  it('ranks you against friends with entries, with competition ranks, before and after, and both neighbors', async () => {
    // After the run: ann 300, me 200 (was 140), bob 150, cy 150. dee has no entry.
    const db = fakeDb({
      ...entry('me', 200),
      ...friend('ann'), ...entry('ann', 300),
      ...friend('bob'), ...entry('bob', 150),
      ...friend('cy'), ...entry('cy', 150),
      ...friend('dee'),
    });
    const out = await quizStandings(db, 'me', { delta: 60, dayId: DAY, period: 'weekly' });
    expect(out).toEqual({
      period: 'weekly',
      scope: 'friends',
      rank: 2,
      rankBefore: 4, // 140 is under ann, bob and cy
      total: 4,
      movement: 2,
      pointsGained: 60,
      points: 200,
      pointsBefore: 140,
      above: { name: 'ann-live', points: 300, rank: 1 },
      below: { name: 'bob-live', points: 150, rank: 3 },
    });
  });

  it('ties share a rank, and you sit first among those on your points', async () => {
    const db = fakeDb({ ...entry('me', 100), ...friend('ann'), ...entry('ann', 100), ...friend('bob'), ...entry('bob', 50) });
    const out = await quizStandings(db, 'me', { delta: 50, dayId: DAY });
    expect(out).toMatchObject({ scope: 'friends', rank: 1, rankBefore: 2, movement: 1, total: 3, above: null });
    // ann ties you: same rank 1, and she is the one just below.
    expect(out.below).toEqual({ name: 'ann-live', points: 100, rank: 1 });
  });

  it('at the bottom of the board there is no one below', async () => {
    const db = fakeDb({ ...entry('me', 10), ...friend('ann'), ...entry('ann', 90), ...friend('bob'), ...entry('bob', 40) });
    const out = await quizStandings(db, 'me', { delta: 10, dayId: DAY });
    expect(out).toMatchObject({ rank: 3, rankBefore: 3, movement: 0, below: null, above: { name: 'bob-live', points: 40, rank: 2 } });
  });

  it('a run that paid nothing gives movement 0 and pointsBefore equal to points', async () => {
    const db = fakeDb({ ...entry('me', 80), ...friend('ann'), ...entry('ann', 90) });
    const out = await quizStandings(db, 'me', { delta: 0, dayId: DAY });
    expect(out).toMatchObject({ rank: 2, rankBefore: 2, movement: 0, pointsGained: 0, points: 80, pointsBefore: 80 });
  });

  it('a given pointsBefore and periodKey win over delta and dayId (the city quiz refresh)', async () => {
    const db = fakeDb({ ...entry('me', 77), ...friend('ann'), ...entry('ann', 80), ...friend('bob'), ...entry('bob', 60) });
    const out = await quizStandings(db, 'me', { delta: 17, dayId: '1999-0-1', period: 'weekly', periodKey: KEYS.weekly, pointsBefore: 40 });
    expect(out).toMatchObject({ points: 77, pointsBefore: 40, pointsGained: 37, rank: 2, rankBefore: 3, movement: 1 });
  });

  it('reads the period it is asked for', async () => {
    const db = fakeDb({ ...entry('me', 500, 'monthly'), ...friend('ann'), ...entry('ann', 900, 'monthly'), ...entry('ann', 1, 'weekly') });
    const out = await quizStandings(db, 'me', { delta: 20, dayId: DAY, period: 'monthly' });
    expect(out).toMatchObject({ period: 'monthly', scope: 'friends', rank: 2, points: 500 });
  });

  it('names a friend by live username, then the edge name, then the board name, never an email', async () => {
    const db = fakeDb({
      ...entry('me', 10),
      ...friend('ann'), 'users/ann': { username: 'ann@mail.com' }, ...entry('ann', 50),
      ...friend('bob', 'bob@mail.com'), 'users/bob': {}, ...entry('bob', 5),
    });
    const out = await quizStandings(db, 'me', { delta: 10, dayId: DAY });
    expect(out.above.name).toBe('ann-edge');
    expect(out.below.name).toBe('bob-board');
  });

  it('leaves out a friend whose account is gone, like the Profile friend list', async () => {
    const db = fakeDb({ ...entry('me', 10), ...friend('ann'), ...entry('ann', 50), 'friend_edges/me_gone': { owner: 'me', friend: 'gone' }, ...entry('gone', 99) });
    const out = await quizStandings(db, 'me', { delta: 10, dayId: DAY });
    expect(out).toMatchObject({ rank: 2, total: 2, above: { name: 'ann-live', rank: 1 } });
  });
});

describe('quizStandings overall (no friend has an entry)', () => {
  it('counts everyone on the board, leaving your own entry out of the before rank', async () => {
    // Others: 500, 300, 120, 100, 90. You: 200 now, 80 before.
    const db = fakeDb({
      ...entry('me', 200),
      ...entry('a', 500), ...entry('b', 300), ...entry('c', 120), ...entry('d', 100), ...entry('e', 90),
      ...entry('m', 999, 'monthly'),
      ...friend('nopoints'),
    });
    const out = await quizStandings(db, 'me', { delta: 120, dayId: DAY });
    expect(out).toEqual({
      period: 'weekly',
      scope: 'overall',
      rank: 3,
      rankBefore: 6,
      total: 6,
      movement: 3,
      pointsGained: 120,
      points: 200,
      pointsBefore: 80,
      above: null,
      below: null,
    });
  });

  it('the count queries are period ==, periodKey ==, points >, ordered by points descending (the existing index)', async () => {
    const db = fakeDb({ ...entry('me', 200), ...entry('a', 500) });
    const shapes = [];
    // Records each query's chain of calls up to count().
    const record = (q, chain) => ({
      where: (...a) => record(q.where(...a), [...chain, ['where', ...a]]),
      orderBy: (...a) => record(q.orderBy(...a), [...chain, ['orderBy', ...a]]),
      count: () => {
        shapes.push(chain);
        return q.count();
      },
    });
    const realCollection = db.collection;
    db.collection = (name) => {
      const c = realCollection(name);
      return name === 'leaderboard_entries' ? { ...c, where: (...a) => record(c.where(...a), [['where', ...a]]) } : c;
    };
    const out = await quizStandings(db, 'me', { delta: 120, dayId: DAY });
    expect(out).toMatchObject({ scope: 'overall', rank: 2, rankBefore: 2, total: 2 });
    const base = [['where', 'period', '==', 'weekly'], ['where', 'periodKey', '==', KEYS.weekly]];
    expect(shapes).toEqual([
      [...base, ['where', 'points', '>', 200], ['orderBy', 'points', 'desc']],
      [...base, ['where', 'points', '>', 80], ['orderBy', 'points', 'desc']],
      base,
    ]);
  });

  it('no friends at all, a run that paid nothing: movement 0', async () => {
    const db = fakeDb({ ...entry('me', 50), ...entry('a', 50), ...entry('b', 70) });
    const out = await quizStandings(db, 'me', { delta: 0, dayId: DAY });
    expect(out).toMatchObject({ scope: 'overall', rank: 2, rankBefore: 2, movement: 0, total: 3 });
  });
});

describe('quizStandings is best effort', () => {
  it('no entry of your own for the period -> null', async () => {
    expect(await quizStandings(fakeDb({ ...entry('a', 5) }), 'me', { delta: 0, dayId: DAY })).toBeNull();
  });

  it('a failed read -> null, never a throw', async () => {
    const db = fakeDb({ ...entry('me', 10) });
    db.collection = () => {
      throw new Error('boom');
    };
    await expect(quizStandings(db, 'me', { delta: 10, dayId: DAY })).resolves.toBeNull();
  });

  it('a read slower than the timeout -> null', async () => {
    const db = fakeDb({ ...entry('me', 10) });
    db.collection = () => ({ doc: () => ({ get: () => new Promise(() => {}) }) });
    await expect(quizStandings(db, 'me', { delta: 10, dayId: DAY }, { timeoutMs: 20 })).resolves.toBeNull();
  });

  it('no db or no uid -> null', async () => {
    expect(await quizStandings(null, 'me', {})).toBeNull();
    expect(await quizStandings(fakeDb(), '', {})).toBeNull();
  });
});
