import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fakeDb, fakeFieldValue, fakeFieldPath } from './fakeDb.testutil.js';

// City trivia's server (item 21): the right answer only ever leaves the
// server in the reply to an answer that was just recorded; one answer per
// question per round; a finished round marks today's streak activity once.
let db;
let caller;
vi.mock('firebase-admin/firestore', () => ({ FieldValue: fakeFieldValue, FieldPath: fakeFieldPath }));
vi.mock('./verifyAuth.js', async (orig) => ({ ...(await orig()), verifyIdToken: async () => caller }));
vi.mock('./rateLimit.js', () => ({ isRateLimited: () => false, clientIp: () => 'ip' }));
vi.mock('./appCheck.js', async (orig) => ({ ...(await orig()), pointsAppCheckGate: async () => true }));
vi.mock('./firebaseAdmin.js', () => ({ adminDb: () => db }));
vi.mock('./streakClock.js', async (orig) => ({ ...(await orig()), userDayKey: async () => '2026-11-18' }));

const game = await import('./triviaGame.js');
const { triviaAnswer, triviaRoundStart, judgeTriviaAnswer, setTriviaQuestionsRootForTests, resetTriviaCachesForTests } = game;

const CITY = 'test-city';
const DIFF = (i) => (i < 10 ? 'easy' : i < 20 ? 'medium' : 'hard');
const QUESTIONS = Array.from({ length: 30 }, (_, i) => ({
  id: `tc-${String(i + 1).padStart(2, '0')}`,
  difficulty: DIFF(i),
  landmarkId: 'x',
  image: '',
  question: `Question ${i + 1}?`,
  options: ['a', 'b', 'c', 'd'],
  fact: `Fact ${i + 1}.`,
  source: `https://example.org/${i + 1}`,
}));
// The answer key, as it sits in Firestore only.
const ANSWERS = Object.fromEntries(QUESTIONS.map((q, i) => [q.id, i % 4]));
const ME = { uid: 'me', isAnonymous: false, realAccount: true };

let dir;
beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'trivia-'));
  writeFileSync(path.join(dir, `${CITY}.questions.json`), JSON.stringify({ cityId: CITY, questions: QUESTIONS }));
  setTriviaQuestionsRootForTests(dir);
});
afterAll(() => {
  setTriviaQuestionsRootForTests(null);
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  resetTriviaCachesForTests();
  db = fakeDb({ [`trivia_answers/${CITY}`]: { answers: ANSWERS } });
  caller = ME;
});

const call = async (handler, body) => {
  const res = { headersSent: false, status: vi.fn(() => res), json: vi.fn(() => res), setHeader() {}, end: vi.fn(() => res) };
  await handler({ method: 'POST', headers: {}, body }, res);
  return { code: res.status.mock.calls[0]?.[0], body: res.json.mock.calls[0]?.[0] };
};
const start = (set = 1) => call(triviaRoundStart, { cityId: CITY, set });
const answer = (roundId, qid, choice) => call(triviaAnswer, { cityId: CITY, roundId, qid, choice });
const right = (qid) => ANSWERS[qid];
const wrong = (qid) => (ANSWERS[qid] + 1) % 4;
// Nothing in a reply may name the right answer unless it judged an answer.
const leaks = (body) => ['correctIndex', 'correct', 'fact', 'source', 'answers'].some((k) => Object.hasOwn(body ?? {}, k));

describe('trivia-round-start', () => {
  it('gives the 10 question ids of each set in order, easy to hard, and never an answer', async () => {
    const sets = [];
    for (const set of [1, 2, 3]) {
      const { code, body } = await start(set);
      expect(code).toBe(200);
      expect(body.qids).toEqual(QUESTIONS.slice((set - 1) * 10, set * 10).map((q) => q.id));
      expect(leaks(body)).toBe(false);
      sets.push(body.qids.map((id) => QUESTIONS.find((q) => q.id === id).difficulty));
    }
    expect(sets.map((d) => [...new Set(d)])).toEqual([['easy'], ['medium'], ['hard']]);
  });

  it('refuses a set that does not exist, an unknown city, and a city whose answers are not uploaded', async () => {
    expect((await start(4)).code).toBe(400);
    expect((await start(0)).code).toBe(400);
    expect((await call(triviaRoundStart, { cityId: 'nowhere', set: 1 })).code).toBe(404);
    delete db.docs[`trivia_answers/${CITY}`];
    const r = await start(1);
    expect(r.code).toBe(503);
    expect(r.body.error).toBe("This quiz isn't ready yet. Try again later.");
  });

  it('needs a signed-in account; a guest may play', async () => {
    caller = null;
    expect((await start(1)).code).toBe(401);
    caller = { uid: 'g', isAnonymous: true };
    expect((await start(1)).code).toBe(200);
  });
});

describe('trivia-answer', () => {
  it('judges a right answer and a wrong one, and only then sends the right answer with the fact and source', async () => {
    const { body: r } = await start(1);
    const [q1, q2] = r.qids;
    const a = await answer(r.roundId, q1, right(q1));
    expect(a.code).toBe(200);
    expect(a.body).toMatchObject({ correct: true, correctIndex: right(q1), choice: right(q1), fact: 'Fact 1.', source: { url: 'https://example.org/1' }, answered: 1, total: 10, score: 1, complete: false });
    const b = await answer(r.roundId, q2, wrong(q2));
    expect(b.body).toMatchObject({ correct: false, correctIndex: right(q2), choice: wrong(q2), answered: 2, score: 1 });
    expect(db.docs[`trivia_rounds/me_${r.roundId}`].answers).toEqual({ [q1]: { choice: right(q1), correct: true }, [q2]: { choice: wrong(q2), correct: false } });
  });

  it("can't answer the same question twice in a round, right or wrong; the first answer stands", async () => {
    const { body: r } = await start(1);
    const q = r.qids[0];
    await answer(r.roundId, q, wrong(q));
    const again = await answer(r.roundId, q, right(q));
    expect(again.code).toBe(409);
    expect(leaks(again.body)).toBe(false);
    expect(db.docs[`trivia_rounds/me_${r.roundId}`].answers[q]).toEqual({ choice: wrong(q), correct: false });
    expect(db.docs[`trivia_rounds/me_${r.roundId}`].score).toBe(0);
  });

  it('refuses an unknown question, one from another round, a bad choice, someone else\'s round or a made-up round, and says nothing about the answer', async () => {
    const { body: r } = await start(1);
    const { body: other } = await start(2);
    const cases = [
      [r.roundId, 'tc-99', 0, 400],
      [r.roundId, other.qids[0], 0, 400],
      [r.roundId, r.qids[0], 4, 400],
      [r.roundId, r.qids[0], -1, 400],
      ['00000000-0000-0000-0000-000000000000', r.qids[0], 0, 404],
    ];
    for (const [roundId, qid, choice, code] of cases) {
      const out = await answer(roundId, qid, choice);
      expect(out.code, `${qid} ${choice}`).toBe(code);
      expect(leaks(out.body)).toBe(false);
    }
    caller = { uid: 'zed', isAnonymous: false, realAccount: true };
    const theirs = await answer(r.roundId, r.qids[0], 0);
    expect(theirs.code).toBe(404);
    expect(leaks(theirs.body)).toBe(false);
    expect(db.docs[`trivia_rounds/me_${r.roundId}`].answers).toEqual({});
    // A qid with a dot (a field path in the ledger) is refused before anything runs.
    caller = ME;
    expect((await answer(r.roundId, 'tc.01', 0)).code).toBe(400);
  });

  it('finishing a round marks today\'s streak activity, once a day however many rounds', async () => {
    const play = async (set) => {
      const { body: r } = await start(set);
      let last;
      for (const [i, q] of r.qids.entries()) {
        last = (await answer(r.roundId, q, i < 7 ? right(q) : wrong(q))).body;
        if (i < 9 && set === 1) expect(db.docs['streak_activity/me_2026-11-18']).toBeUndefined();
      }
      return last;
    };
    const end = await play(1);
    expect(end).toMatchObject({ complete: true, score: 7, total: 10, streakCounted: true, guest: false });
    expect(db.docs['streak_activity/me_2026-11-18']).toMatchObject({ userId: 'me', dayId: '2026-11-18', quiz: true });
    expect((await play(2)).streakCounted).toBe(true);
    expect(db.writes.filter(([, p]) => p === 'streak_activity/me_2026-11-18')).toHaveLength(1);
  });

  it('a half-played round never marks the streak', async () => {
    const { body: r } = await start(3);
    for (const q of r.qids.slice(0, 9)) await answer(r.roundId, q, right(q));
    expect(db.docs['streak_activity/me_2026-11-18']).toBeUndefined();
  });

  it('a guest plays and the round is marked, flagged as a guest\'s', async () => {
    caller = { uid: 'g', isAnonymous: true };
    const { body: r } = await start(1);
    let last;
    for (const q of r.qids) last = (await answer(r.roundId, q, right(q))).body;
    expect(last).toMatchObject({ complete: true, score: 10, streakCounted: true, guest: true });
    expect(db.docs['streak_activity/g_2026-11-18'].quiz).toBe(true);
  });
});

// Slots of ten, progress and points (owner, 2026-12-25).
describe('slot progress and points', () => {
  // Plays slot `set`, right on the questions whose place in the round is in `rightAt`.
  const playSlot = async (set, rightAt) => {
    const { body: r } = await start(set);
    let last;
    for (const [i, q] of r.qids.entries()) last = (await answer(r.roundId, q, rightAt.includes(i) ? right(q) : wrong(q))).body;
    return last;
  };
  const weight = (idxs) => idxs.reduce((n, i) => n + [2, 3, 5, 7, 10, 13, 15, 15, 15, 15][i], 0);

  it('each right answer is worth its place in the round; only the last answer carries delta and best', async () => {
    const { body: r } = await start(1);
    const a = (await answer(r.roundId, r.qids[0], right(r.qids[0]))).body;
    expect(a).toMatchObject({ points: 2, complete: false });
    expect(a).not.toHaveProperty('delta');
    expect(db.docs['trivia_progress/me_test-city']).toBeUndefined();
    expect(db.writes.some(([, p]) => /^(users|leaderboard)/.test(p))).toBe(false);
  });

  it('completing a slot pays its score, writes the progress, and a replay pays only the improvement', async () => {
    db.docs['users/me'] = { displayName: 'Me', bonusPoints: 5 };
    const first = await playSlot(2, [0, 1, 2]);
    expect(first).toMatchObject({ complete: true, points: 10, delta: 10, best: 10 });
    expect(db.docs['users/me'].bonusPoints).toBe(15);
    expect(db.docs['trivia_progress/me_test-city']).toMatchObject({ userId: 'me', cityId: CITY, slots: { 2: { best: 10, paid: 10, completions: 1 } } });
    expect(db.docs['trivia_progress/me_test-city'].slots['2'].lastAt).toBeTruthy();
    const boards = Object.keys(db.docs).filter((k) => k.startsWith('leaderboard_entries/'));
    expect(boards).toHaveLength(3);
    for (const k of boards) expect(db.docs[k]).toMatchObject({ userId: 'me', userName: 'Me', points: 10 });

    // Better: pays only the difference.
    const better = await playSlot(2, [0, 1, 2, 9]);
    expect(better).toMatchObject({ points: 25, delta: 15, best: 25 });
    expect(db.docs['users/me'].bonusPoints).toBe(30);
    // Worse: nothing, the best stands, the completion counts.
    const worse = await playSlot(2, [0]);
    expect(worse).toMatchObject({ points: 2, delta: 0, best: 25 });
    expect(db.docs['users/me'].bonusPoints).toBe(30);
    expect(db.docs['trivia_progress/me_test-city'].slots['2']).toMatchObject({ best: 25, paid: 25, completions: 3 });

    // Another slot is its own: a perfect slot 1 pays 100 and leaves slot 2 alone.
    const perfect = await playSlot(1, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(perfect).toMatchObject({ points: 100, delta: 100, best: 100 });
    expect(weight([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])).toBe(100);
    expect(db.docs['users/me'].bonusPoints).toBe(130);
    expect(db.docs['trivia_progress/me_test-city'].slots).toMatchObject({ 1: { best: 100, completions: 1 }, 2: { best: 25, completions: 3 } });
  });

  it('a guest keeps slot progress but earns no points; signing up, the same slot still pays', async () => {
    caller = { uid: 'g', isAnonymous: true };
    const out = await playSlot(1, [0, 1, 2, 3]);
    expect(out).toMatchObject({ complete: true, guest: true, points: 17, delta: 0, best: 17 });
    expect(db.docs['trivia_progress/g_test-city'].slots['1']).toMatchObject({ best: 17, paid: 0, completions: 1 });
    expect(db.writes.some(([, p]) => /^(users|leaderboard)/.test(p))).toBe(false);
    caller = { uid: 'g', isAnonymous: false, realAccount: true };
    const later = await playSlot(1, [0, 1, 2, 3]);
    expect(later).toMatchObject({ delta: 17, best: 17 });
    expect(db.docs['users/g'].bonusPoints).toBe(17);
  });

  it('D6: a scripted account whose email nobody verified plays, secures the day, and earns 0; verified, the slot still pays', async () => {
    caller = { uid: 'bot', isAnonymous: false, emailVerified: false, realAccount: false };
    const out = await playSlot(1, [0, 1, 2, 3]);
    expect(out).toMatchObject({ complete: true, guest: false, noPoints: 'unverified', points: 17, delta: 0 });
    expect(out).not.toHaveProperty('standings');
    expect(db.docs['streak_activity/bot_2026-11-18']).toMatchObject({ quiz: true });
    expect(db.writes.some(([, p]) => /^(users|leaderboard)/.test(p))).toBe(false);
    caller = { uid: 'bot', isAnonymous: false, emailVerified: true, realAccount: true };
    const later = await playSlot(1, [0, 1, 2, 3]);
    expect(later).toMatchObject({ delta: 17 });
    expect(later).not.toHaveProperty('noPoints');
  });
});

// Standings (quizStandings.js) ride on the completing answer only.
describe('trivia-answer standings', () => {
  const playSlot = async (set, body = {}) => {
    const { body: r } = await start(set);
    const replies = [];
    for (const q of r.qids) replies.push((await call(triviaAnswer, { cityId: CITY, roundId: r.roundId, qid: q, choice: right(q), ...body })).body);
    return replies;
  };

  it('only the completing answer carries standings, on the period the body asks for', async () => {
    db.docs['users/me'] = { displayName: 'Me' };
    db.docs['friend_edges/me_f'] = { owner: 'me', friend: 'f', friendName: 'Fran' };
    db.docs['users/f'] = { username: 'fran' };
    // 2026-11-18 (userDayKey above) is in December 2026.
    db.docs['leaderboard_entries/monthly_2026-12_f'] = { userId: 'f', userName: 'fran', period: 'monthly', periodKey: '2026-12', points: 150 };
    const replies = await playSlot(1, { period: 'monthly' });
    for (const r of replies.slice(0, -1)) expect(r).not.toHaveProperty('standings');
    expect(replies.at(-1).standings).toEqual({
      period: 'monthly',
      scope: 'friends',
      rank: 2,
      rankBefore: 2,
      total: 2,
      movement: 0,
      pointsGained: 100,
      points: 100,
      pointsBefore: 0,
      above: { name: 'fran', points: 150, rank: 1 },
      below: null,
    });
  });

  // The recorded live run (2026-12-25): weekly 40, friends 150 / 80 / 60.
  // The quiz pays 22, then the streak day it secured pays 20.
  const liveBoard = () => {
    db.docs['users/me'] = { displayName: 'Me' };
    const week = 'weekly_2026-W51';
    db.docs[`leaderboard_entries/${week}_me`] = { userId: 'me', period: 'weekly', periodKey: '2026-W51', points: 40 };
    for (const [uid, pts] of [['ana', 150], ['ben', 80], ['cy', 60]]) {
      db.docs[`friend_edges/me_${uid}`] = { owner: 'me', friend: uid, friendName: uid };
      db.docs[`users/${uid}`] = { username: `friend_${uid}` };
      db.docs[`leaderboard_entries/${week}_${uid}`] = { userId: uid, period: 'weekly', periodKey: '2026-W51', points: pts };
    }
    return week;
  };
  // Right on the first four questions: 2 + 3 + 5 + 7 = 17 points.
  const playFour = async () => {
    const { body: r } = await start(1);
    const replies = [];
    for (const [i, q] of r.qids.entries()) replies.push((await call(triviaAnswer, { cityId: CITY, roundId: r.roundId, qid: q, choice: i < 4 ? right(q) : wrong(q) })).body);
    return { roundId: r.roundId, last: replies.at(-1) };
  };
  const refresh = (roundId, extra = {}) => call(triviaAnswer, { standingsFor: roundId, ...extra });

  it('the completing answer keeps the standings base on the round, read before the run paid', async () => {
    liveBoard();
    const { roundId, last } = await playFour();
    expect(last.delta).toBe(17);
    expect(db.docs[`trivia_rounds/me_${roundId}`].standingsBase).toEqual({ period: 'weekly', periodKey: '2026-W51', pointsBefore: 40, delta: 17 });
    expect(last.standings).toMatchObject({ points: 57, pointsBefore: 40, pointsGained: 17, rank: 4, rankBefore: 4, above: { name: 'friend_cy', points: 60, rank: 3 } });
    expect(last).not.toHaveProperty('standingsBase');
  });

  it('a refresh after the streak day paid recounts from the stored base: gained includes the streak, the rank moves', async () => {
    const week = liveBoard();
    const { roundId } = await playFour();
    db.docs[`leaderboard_entries/${week}_me`].points += 20; // the streak day, paid by close-solo-streak-day
    const { code, body } = await refresh(roundId);
    expect(code).toBe(200);
    expect(body.standings).toEqual({
      period: 'weekly',
      scope: 'friends',
      rank: 3,
      rankBefore: 4,
      total: 4,
      movement: 1,
      pointsGained: 37,
      points: 77,
      pointsBefore: 40,
      above: { name: 'friend_ben', points: 80, rank: 2 },
      below: { name: 'friend_cy', points: 60, rank: 4 },
    });
  });

  it('a refresh is refused for an unfinished round, someone else\'s round, or a bad id', async () => {
    liveBoard();
    const { body: r } = await start(1);
    await answer(r.roundId, r.qids[0], right(r.qids[0]));
    expect((await refresh(r.roundId)).code).toBe(409);
    caller = { uid: 'zed', isAnonymous: false, realAccount: true };
    expect(await refresh(r.roundId)).toEqual({ code: 404, body: { error: "That round isn't yours." } });
    caller = ME;
    expect((await refresh('bad id!')).code).toBe(400);
    expect((await refresh(undefined)).code).toBe(400);
  });

  it('a finished round with no base (a guest\'s) refreshes to null', async () => {
    caller = { uid: 'g', isAnonymous: true };
    const { roundId } = await playFour();
    expect((await refresh(roundId)).body).toEqual({ ok: true, standings: null });
    caller = { uid: 'g', isAnonymous: false, realAccount: true };
    expect((await refresh(roundId)).body).toEqual({ ok: true, standings: null });
  });

  it('an unknown period falls back to weekly', async () => {
    const replies = await playSlot(1, { period: 'hourly' });
    expect(replies.at(-1).standings).toMatchObject({ period: 'weekly', scope: 'overall', rank: 1, total: 1 });
  });

  it('a guest gets no standings', async () => {
    caller = { uid: 'g', isAnonymous: true };
    const replies = await playSlot(1);
    expect(replies.at(-1)).toMatchObject({ complete: true, guest: true });
    expect(replies.at(-1)).not.toHaveProperty('standings');
  });
});

describe('judgeTriviaAnswer (pure)', () => {
  const round = { userId: 'me', cityId: CITY, qids: ['a', 'b'], answers: {}, score: 0 };
  const question = QUESTIONS[0];
  it('needs the stored answer: none uploaded is not-ready, with nothing recorded', () => {
    expect(judgeTriviaAnswer({ uid: 'me', cityId: CITY, round, question, qid: 'a', choice: 1, right: undefined })).toMatchObject({ status: 503, reason: 'not-ready' });
  });
  it('an error never carries the right answer', () => {
    for (const out of [
      judgeTriviaAnswer({ uid: 'me', cityId: CITY, round: null, question, qid: 'a', choice: 1, right: 2 }),
      judgeTriviaAnswer({ uid: 'me', cityId: CITY, round, question: null, qid: 'z', choice: 1, right: 2 }),
      judgeTriviaAnswer({ uid: 'me', cityId: CITY, round: { ...round, answers: { a: { choice: 0, correct: false } } }, question, qid: 'a', choice: 2, right: 2 }),
      judgeTriviaAnswer({ uid: 'me', cityId: 'other', round, question, qid: 'a', choice: 2, right: 2 }),
    ]) {
      expect(out.error).toBeTruthy();
      expect(out).not.toHaveProperty('result');
    }
  });
});
