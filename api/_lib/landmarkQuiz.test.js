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

const LINKED = { uid: 'u', email: 'a@b.co', emailVerified: true, signInProvider: 'password', isAnonymous: false, realAccount: true };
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
    expect(landmarkQuizDecision({ questions: QUIZ, answers: FORTY, previous: null }).score).toBe(40);
    expect(landmarkQuizDecision({ questions: QUIZ, answers: SEVENTY_FIVE, previous: null }).score).toBe(75);
  });
});

// Three paid completions, then free play (owner, 2026-12-25).
describe('landmarkQuizDecision: runs 1-3 pay their score, then 0', () => {
  const decide = (answers, previous) => landmarkQuizDecision({ questions: QUIZ, answers, previous });

  it('perfect first run -> score 100, delta 100, best 100, 2 paid runs left', () => {
    const out = decide(PERFECT, null);
    expect(out).toMatchObject({ score: 100, delta: 100, best: 100, paid: true, paidRuns: 1, paidRunsLeft: 2 });
    expect(out.results).toHaveLength(10);
    expect(out.results.every((r) => r.correct)).toBe(true);
  });

  it('runs 1, 2 and 3 each pay their whole score, even below the best', () => {
    expect(decide(SEVENTY_FIVE, null)).toMatchObject({ score: 75, delta: 75, best: 75, paidRuns: 1, paidRunsLeft: 2 });
    expect(decide(FORTY, { best: 75, runs: 1, paidRuns: 1 })).toMatchObject({ score: 40, delta: 40, best: 75, paidRuns: 2, paidRunsLeft: 1 });
    expect(decide(PERFECT, { best: 75, runs: 2, paidRuns: 2 })).toMatchObject({ score: 100, delta: 100, best: 100, paidRuns: 3, paidRunsLeft: 0 });
  });

  it('the 4th run and later pay 0 but still raise the best', () => {
    expect(decide(PERFECT, { best: 40, runs: 3, paidRuns: 3 })).toMatchObject({ score: 100, delta: 0, best: 100, paid: false, paidRuns: 3, paidRunsLeft: 0 });
    expect(decide(PERFECT, { best: 100, runs: 9, paidRuns: 3 })).toMatchObject({ delta: 0, paidRuns: 3, paidRunsLeft: 0 });
  });

  it('an all-wrong paid run pays 0 and still uses a paid run', () => {
    expect(decide(Array(10).fill(null), null)).toMatchObject({ score: 0, delta: 0, paid: true, paidRuns: 1, paidRunsLeft: 2 });
  });

  it('a legacy record with runs 5 and no paidRuns pays 0', () => {
    expect(decide(PERFECT, { best: 75, runs: 5 })).toMatchObject({ score: 100, delta: 0, paid: false, paidRuns: 3, paidRunsLeft: 0 });
  });

  it('a legacy record with runs 1 and no paidRuns pays twice more, then 0', () => {
    const second = decide(FORTY, { best: 75, runs: 1 });
    expect(second).toMatchObject({ delta: 40, paidRuns: 2, paidRunsLeft: 1 });
    const third = decide(FORTY, { best: 75, runs: 2, paidRuns: second.paidRuns });
    expect(third).toMatchObject({ delta: 40, paidRuns: 3, paidRunsLeft: 0 });
    expect(decide(FORTY, { best: 75, runs: 3, paidRuns: third.paidRuns })).toMatchObject({ delta: 0, paidRunsLeft: 0 });
  });
});

describe('recordLandmarkQuiz pays the first 3 runs through bonusPoints and the boards', () => {
  const doc = () => db.docs[`landmark_quiz_scores/u_${LM}`];

  it('perfect first run: bonusPoints +100, three board entries of 100, best 100, paidRuns 1', async () => {
    const out = await recordLandmarkQuiz(db, 'u', 'Alex', 'miami', LM, PERFECT, DAY);
    expect(out).toEqual({ score: 100, best: 100, delta: 100, paidRuns: 1, paidRunsLeft: 2 });
    expect(db.docs['users/u'].bonusPoints).toBe(100);
    expect(boardWrites()).toHaveLength(3);
    for (const [, path] of boardWrites()) expect(db.docs[path].points).toBe(100);
    expect(doc()).toMatchObject({ userId: 'u', regionId: 'miami', landmarkId: LM, best: 100, lastScore: 100, runs: 1, paidRuns: 1 });
    expect(doc().createdAt).toBeTruthy();
  });

  it('runs 1-3 each add their score to bonusPoints; the 4th writes no users or leaderboard doc', async () => {
    await recordLandmarkQuiz(db, 'u', 'Alex', 'miami', LM, SEVENTY_FIVE, DAY);
    db.writes.length = 0;
    expect(await recordLandmarkQuiz(db, 'u', 'Alex', 'miami', LM, FORTY, DAY)).toEqual({ score: 40, best: 75, delta: 40, paidRuns: 2, paidRunsLeft: 1 });
    const [[, , data]] = userWrites();
    expect(data.bonusPoints).toEqual({ __op: 'inc', n: 40 });
    expect(boardWrites()).toHaveLength(3);
    for (const [, , w] of boardWrites()) expect(w.points).toEqual({ __op: 'inc', n: 40 });
    expect(await recordLandmarkQuiz(db, 'u', 'Alex', 'miami', LM, PERFECT, DAY)).toEqual({ score: 100, best: 100, delta: 100, paidRuns: 3, paidRunsLeft: 0 });
    expect(db.docs['users/u'].bonusPoints).toBe(215);
    db.writes.length = 0;
    expect(await recordLandmarkQuiz(db, 'u', 'Alex', 'miami', LM, PERFECT, DAY)).toEqual({ score: 100, best: 100, delta: 0, paidRuns: 3, paidRunsLeft: 0 });
    expect(userWrites()).toEqual([]);
    expect(boardWrites()).toEqual([]);
    expect(db.docs['users/u'].bonusPoints).toBe(215);
    expect(doc()).toMatchObject({ best: 100, lastScore: 100, runs: 4, paidRuns: 3 });
  });

  it('a 0 first run records the score, uses a paid run, and writes no users or leaderboard doc', async () => {
    expect(await recordLandmarkQuiz(db, 'u', 'Alex', 'miami', LM, Array(10).fill(null), DAY)).toEqual({ score: 0, best: 0, delta: 0, paidRuns: 1, paidRunsLeft: 2 });
    expect(userWrites()).toEqual([]);
    expect(boardWrites()).toEqual([]);
    expect(doc()).toMatchObject({ best: 0, lastScore: 0, runs: 1, paidRuns: 1 });
  });

  it('two runs at once with one paid run left: exactly one pays, paidRuns ends 3', async () => {
    db = fakeDb({
      'users/u': { displayName: 'Alex', bonusPoints: 50 },
      [`landmark_quiz_scores/u_${LM}`]: { userId: 'u', regionId: 'miami', landmarkId: LM, best: 40, lastScore: 40, runs: 2, paidRuns: 2 },
    }, { serialTransactions: true });
    const outs = await Promise.all([
      recordLandmarkQuiz(db, 'u', 'Alex', 'miami', LM, SEVENTY_FIVE, DAY),
      recordLandmarkQuiz(db, 'u', 'Alex', 'miami', LM, SEVENTY_FIVE, DAY),
    ]);
    expect(outs.filter((o) => o.delta > 0)).toHaveLength(1);
    expect(outs.map((o) => o.delta).sort((a, b) => a - b)).toEqual([0, 75]);
    expect(db.docs['users/u'].bonusPoints).toBe(125);
    expect(doc()).toMatchObject({ runs: 4, paidRuns: 3 });
  });

  it('a legacy record (runs 5, no paidRuns) pays 0 and stores paidRuns 3', async () => {
    db.docs[`landmark_quiz_scores/u_${LM}`] = { userId: 'u', regionId: 'miami', landmarkId: LM, best: 40, lastScore: 40, runs: 5 };
    expect(await recordLandmarkQuiz(db, 'u', 'Alex', 'miami', LM, PERFECT, DAY)).toEqual({ score: 100, best: 100, delta: 0, paidRuns: 3, paidRunsLeft: 0 });
    expect(userWrites()).toEqual([]);
    expect(boardWrites()).toEqual([]);
    expect(doc()).toMatchObject({ best: 100, runs: 6, paidRuns: 3 });
  });

  it('a legacy record (runs 1, no paidRuns) pays twice more, then 0', async () => {
    db.docs[`landmark_quiz_scores/u_${LM}`] = { userId: 'u', regionId: 'miami', landmarkId: LM, best: 40, lastScore: 40, runs: 1 };
    db.docs['users/u'].bonusPoints = 40;
    expect((await recordLandmarkQuiz(db, 'u', 'Alex', 'miami', LM, FORTY, DAY)).delta).toBe(40);
    expect((await recordLandmarkQuiz(db, 'u', 'Alex', 'miami', LM, FORTY, DAY)).delta).toBe(40);
    expect((await recordLandmarkQuiz(db, 'u', 'Alex', 'miami', LM, FORTY, DAY)).delta).toBe(0);
    expect(db.docs['users/u'].bonusPoints).toBe(120);
    expect(doc()).toMatchObject({ runs: 4, paidRuns: 3 });
  });
});

describe('POST /api/landmark-quiz', () => {
  it('a perfect run answers 200 { score 100, best 100, delta 100, paidRuns 1, paidRunsLeft 2 }', async () => {
    const standings = { period: 'weekly', scope: 'overall', rank: 1, rankBefore: 1, total: 1, movement: 0, pointsGained: 100, points: 100, pointsBefore: 0, above: null, below: null };
    expect(await call({ regionId: 'miami', landmarkId: LM, answers: PERFECT })).toEqual({ code: 200, body: { ok: true, score: 100, best: 100, delta: 100, paidRuns: 1, paidRunsLeft: 2, standings } });
    expect(db.docs['users/u'].bonusPoints).toBe(100);
  });

  // Standings (quizStandings.js) on the board the body's period names.
  it('carries standings among friends, on the period the body asks for', async () => {
    db.docs['friend_edges/u_f'] = { owner: 'u', friend: 'f', friendName: 'Fran' };
    db.docs['users/f'] = { username: 'fran' };
    // Fran's entries on whatever month and week the server files the run under.
    await call({ regionId: 'miami', landmarkId: LM, answers: FORTY });
    for (const k of Object.keys(db.docs).filter((p) => p.startsWith('leaderboard_entries/'))) {
      db.docs[k.replace(/_u$/, '_f')] = { ...db.docs[k], userId: 'f', userName: 'fran', points: 60 };
    }
    const { code, body } = await call({ regionId: 'miami', landmarkId: LM, answers: PERFECT, period: 'monthly' });
    expect(code).toBe(200);
    expect(body.standings).toEqual({
      period: 'monthly',
      scope: 'friends',
      rank: 1,
      rankBefore: 2,
      total: 2,
      movement: 1,
      pointsGained: 100,
      points: 140,
      pointsBefore: 40,
      above: null,
      below: { name: 'fran', points: 60, rank: 2 },
    });
  });

  it('an unknown period falls back to weekly and never fails the save', async () => {
    for (const period of ['daily', 5, { x: 1 }]) {
      const { code, body } = await call({ regionId: 'miami', landmarkId: LM, answers: PERFECT, period });
      expect(code).toBe(200);
      expect(body.standings.period).toBe('weekly');
    }
  });

  it('standings that fail to read come back null and the score still saves', async () => {
    db.collection = ((orig) => (name) => (name === 'friend_edges' ? { where: () => ({ get: async () => { throw new Error('down'); } }) } : orig(name)))(db.collection);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { code, body } = await call({ regionId: 'miami', landmarkId: LM, answers: PERFECT });
    expect(code).toBe(200);
    expect(body).toMatchObject({ ok: true, score: 100, delta: 100, standings: null });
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
