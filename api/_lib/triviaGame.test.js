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
const ME = { uid: 'me', isAnonymous: false };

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
    caller = { uid: 'zed', isAnonymous: false };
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
    // No points: nothing touches the user, the boards or a ledger of points.
    expect(db.writes.some(([, p]) => /^(users|leaderboard|bonus)/.test(p))).toBe(false);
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
