import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fakeDb, fakeFieldValue, fakeFieldPath } from './fakeDb.testutil.js';
import { TRIVIA_POINTS } from '../../src/lib/landmarkQuizScoring.js';

let db;
let caller;
vi.mock('firebase-admin/firestore', () => ({ FieldValue: fakeFieldValue, FieldPath: fakeFieldPath }));
vi.mock('./firebaseAdmin.js', () => ({ adminDb: () => db }));
vi.mock('./verifyAuth.js', async (orig) => ({ ...(await orig()), verifyIdToken: async () => caller }));
vi.mock('./appCheck.js', async (orig) => ({ ...(await orig()), pointsAppCheckGate: async () => true }));
vi.mock('./rateLimit.js', async (orig) => ({ ...(await orig()), isRateLimited: () => false }));

// Ten questions whose right answer is always choice 0.
const QUIZ = Array.from({ length: 10 }, (_, i) => ({ prompt: `Q${i + 1}?`, choices: ['a', 'b', 'c', 'd'], answerIndex: 0 }));
const LM = 'quiz-place';

const { landmarkQuizDecision, recordLandmarkQuiz, validQuizAnswers, getTriviaQuiz, triviaRegionOf, _setQuizFiles, default: handler } = await import('./landmarkQuiz.js');

// Answers right (0) on the listed questions, wrong (1) on the rest.
const rightOn = (indexes) => QUIZ.map((_, i) => (indexes.includes(i) ? 0 : 1));
const PERFECT = rightOn([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
const FORTY = rightOn([4, 6, 7]); // 10 + 15 + 15
const SEVENTY_FIVE = rightOn([0, 5, 6, 7, 8, 9]); // 2 + 13 + 15 * 4

const LINKED = { uid: 'u', email: 'a@b.co', emailVerified: true, signInProvider: 'password', isAnonymous: false };
const DAY = '2026-12-20';
const call = async (body, method = 'POST') => {
  const res = { headersSent: false, status: vi.fn(() => res), json: vi.fn(() => res), setHeader() {}, end: vi.fn(() => res) };
  await handler({ method, headers: {}, body }, res);
  return { code: res.status.mock.calls[0]?.[0], body: res.json.mock.calls[0]?.[0] };
};
const boardWrites = () => db.writes.filter(([, p]) => p.startsWith('leaderboard_entries/'));
const userWrites = () => db.writes.filter(([, p]) => p === 'users/u');

beforeEach(() => {
  _setQuizFiles({ miami: { [LM]: QUIZ }, philly: { 'philly-place': QUIZ } });
  db = fakeDb({ 'users/u': { displayName: 'Alex' } });
  caller = LINKED;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('the fixtures hit the scores they name', () => {
  it('40 and 75 add up from TRIVIA_POINTS', () => {
    expect(TRIVIA_POINTS).toEqual([2, 3, 5, 7, 10, 13, 15, 15, 15, 15]);
    expect(landmarkQuizDecision({ questions: QUIZ, answers: FORTY, previousBest: 0 }).score).toBe(40);
    expect(landmarkQuizDecision({ questions: QUIZ, answers: SEVENTY_FIVE, previousBest: 0 }).score).toBe(75);
  });
});

describe('landmarkQuizDecision: best score only', () => {
  it('perfect first run -> score 100, delta 100, best 100', () => {
    const out = landmarkQuizDecision({ questions: QUIZ, answers: PERFECT, previousBest: null });
    expect(out).toMatchObject({ score: 100, delta: 100, best: 100 });
    expect(out.results).toHaveLength(10);
    expect(out.results.every((r) => r.correct)).toBe(true);
  });

  it('second perfect run (best 100) -> score 100, delta 0, best 100', () => {
    expect(landmarkQuizDecision({ questions: QUIZ, answers: PERFECT, previousBest: 100 })).toMatchObject({ score: 100, delta: 0, best: 100 });
  });

  it('worse run after better (75 then 40) -> delta 0, best 75', () => {
    expect(landmarkQuizDecision({ questions: QUIZ, answers: FORTY, previousBest: 75 })).toMatchObject({ score: 40, delta: 0, best: 75 });
  });

  it('better run after worse (40 then 75) -> delta 35, best 75', () => {
    expect(landmarkQuizDecision({ questions: QUIZ, answers: SEVENTY_FIVE, previousBest: 40 })).toMatchObject({ score: 75, delta: 35, best: 75 });
  });
});

describe('recordLandmarkQuiz pays the improvement through bonusPoints and the boards', () => {
  it('perfect first run: bonusPoints +100, three board entries of 100, best 100', async () => {
    const out = await recordLandmarkQuiz(db, 'u', 'Alex', 'miami', LM, PERFECT, DAY);
    expect(out).toEqual({ score: 100, best: 100, delta: 100 });
    expect(db.docs['users/u'].bonusPoints).toBe(100);
    expect(boardWrites()).toHaveLength(3);
    for (const [, path] of boardWrites()) expect(db.docs[path].points).toBe(100);
    expect(db.docs[`landmark_quiz_scores/u_${LM}`]).toMatchObject({ userId: 'u', regionId: 'miami', landmarkId: LM, best: 100, lastScore: 100, runs: 1 });
    expect(db.docs[`landmark_quiz_scores/u_${LM}`].createdAt).toBeTruthy();
  });

  it('second perfect run: delta 0, no users or leaderboard write, runs 2', async () => {
    await recordLandmarkQuiz(db, 'u', 'Alex', 'miami', LM, PERFECT, DAY);
    db.writes.length = 0;
    const out = await recordLandmarkQuiz(db, 'u', 'Alex', 'miami', LM, PERFECT, DAY);
    expect(out).toEqual({ score: 100, best: 100, delta: 0 });
    expect(userWrites()).toEqual([]);
    expect(boardWrites()).toEqual([]);
    expect(db.docs['users/u'].bonusPoints).toBe(100);
    expect(db.docs[`landmark_quiz_scores/u_${LM}`]).toMatchObject({ best: 100, lastScore: 100, runs: 2 });
  });

  it('75 then 40: second run pays 0 and writes no users or leaderboard doc, best stays 75, lastScore 40', async () => {
    await recordLandmarkQuiz(db, 'u', 'Alex', 'miami', LM, SEVENTY_FIVE, DAY);
    db.writes.length = 0;
    expect(await recordLandmarkQuiz(db, 'u', 'Alex', 'miami', LM, FORTY, DAY)).toEqual({ score: 40, best: 75, delta: 0 });
    expect(userWrites()).toEqual([]);
    expect(boardWrites()).toEqual([]);
    expect(db.docs['users/u'].bonusPoints).toBe(75);
    expect(db.docs[`landmark_quiz_scores/u_${LM}`]).toMatchObject({ best: 75, lastScore: 40 });
  });

  it('40 then 75: second run pays 35 (bonusPoints increment equals delta), best 75, total 75', async () => {
    await recordLandmarkQuiz(db, 'u', 'Alex', 'miami', LM, FORTY, DAY);
    db.writes.length = 0;
    expect(await recordLandmarkQuiz(db, 'u', 'Alex', 'miami', LM, SEVENTY_FIVE, DAY)).toEqual({ score: 75, best: 75, delta: 35 });
    const [[, , data]] = userWrites();
    expect(data.bonusPoints).toEqual({ __op: 'inc', n: 35 });
    expect(boardWrites()).toHaveLength(3);
    for (const [, , w] of boardWrites()) expect(w.points).toEqual({ __op: 'inc', n: 35 });
    expect(db.docs['users/u'].bonusPoints).toBe(75);
  });

  it('a 0 first run records the score but writes no users or leaderboard doc', async () => {
    expect(await recordLandmarkQuiz(db, 'u', 'Alex', 'miami', LM, Array(10).fill(null), DAY)).toEqual({ score: 0, best: 0, delta: 0 });
    expect(userWrites()).toEqual([]);
    expect(boardWrites()).toEqual([]);
    expect(db.docs[`landmark_quiz_scores/u_${LM}`]).toMatchObject({ best: 0, lastScore: 0, runs: 1 });
  });
});

describe('POST /api/landmark-quiz', () => {
  it('a perfect run answers 200 { score 100, best 100, delta 100 }', async () => {
    expect(await call({ regionId: 'miami', landmarkId: LM, answers: PERFECT })).toEqual({ code: 200, body: { ok: true, score: 100, best: 100, delta: 100 } });
    expect(db.docs['users/u'].bonusPoints).toBe(100);
  });

  it('malformed answers are rejected with 400 and nothing is written', async () => {
    const bad = [
      undefined,
      'nope',
      PERFECT.slice(0, 9),
      [...PERFECT, 0],
      [...PERFECT.slice(0, 9), 4],
      [...PERFECT.slice(0, 9), -1],
      [...PERFECT.slice(0, 9), 1.5],
      [...PERFECT.slice(0, 9), '0'],
      [...PERFECT.slice(0, 9), undefined],
    ];
    for (const answers of bad) {
      expect(validQuizAnswers(answers)).toBe(false);
      expect((await call({ regionId: 'miami', landmarkId: LM, answers })).code).toBe(400);
    }
    expect((await call({ landmarkId: LM, answers: PERFECT })).code).toBe(400);
    expect((await call({ regionId: 'miami', landmarkId: 'bad id!', answers: PERFECT })).code).toBe(400);
    expect(validQuizAnswers([null, 0, 1, 2, 3, null, 0, 1, 2, 3])).toBe(true);
    expect(db.writes).toEqual([]);
  });

  it('unknown landmark -> 404 and nothing is written', async () => {
    expect(await call({ regionId: 'miami', landmarkId: 'no-such-place', answers: PERFECT })).toEqual({ code: 404, body: { error: 'This place has no quiz.' } });
    expect(db.writes).toEqual([]);
  });

  it('a regionId that is not the landmark\'s region -> 400 and nothing is written', async () => {
    expect(await call({ regionId: 'philly', landmarkId: LM, answers: PERFECT })).toEqual({ code: 400, body: { error: 'This place is not in that region.' } });
    expect(await call({ regionId: 'miami', landmarkId: 'philly-place', answers: PERFECT })).toEqual({ code: 400, body: { error: 'This place is not in that region.' } });
    expect((await call({ regionId: 'nowhere', landmarkId: LM, answers: PERFECT })).code).toBe(400);
    expect(db.writes).toEqual([]);
  });

  it('an old region id folded into the landmark\'s region is accepted and saved under the new one', async () => {
    expect((await call({ regionId: 'coral-gables', landmarkId: LM, answers: PERFECT })).code).toBe(200);
    expect(db.docs[`landmark_quiz_scores/u_${LM}`].regionId).toBe('miami');
  });

  it('signed out -> 401, a guest -> 403, GET -> 405', async () => {
    caller = null;
    expect((await call({ regionId: 'miami', landmarkId: LM, answers: PERFECT })).code).toBe(401);
    caller = { ...LINKED, email: '', emailVerified: false, signInProvider: 'anonymous', isAnonymous: true };
    expect((await call({ regionId: 'miami', landmarkId: LM, answers: PERFECT })).code).toBe(403);
    expect((await call({}, 'GET')).code).toBe(405);
    expect(db.writes).toEqual([]);
  });
});

describe('the server reads the shipped quiz files from disk', () => {
  it('loads Miami without the app\'s JSON import and knows each quiz\'s region', () => {
    _setQuizFiles(null);
    expect(getTriviaQuiz('wynwood-walls')).toHaveLength(10);
    expect(triviaRegionOf('wynwood-walls')).toBe('miami');
    expect(getTriviaQuiz('no-such-place')).toBeNull();
    expect(triviaRegionOf('__proto__')).toBeNull();
  });

  it('never imports src/data/landmarkQuiz/index.js (its JSON import attribute is app only)', () => {
    const src = readFileSync(fileURLToPath(new URL('./landmarkQuiz.js', import.meta.url)), 'utf8');
    expect(src).not.toMatch(/from ['"][^'"]*landmarkQuiz\/index\.js/);
    expect(src).not.toMatch(/with \{ type: 'json' \}/);
  });
});
