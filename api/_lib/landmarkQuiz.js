import { readFileSync } from 'node:fs';
import { verifyIdToken, refuseGuest, refuseUnverified } from './verifyAuth.js';
import { pointsAppCheckGate } from './appCheck.js';
import { isRateLimited } from './rateLimit.js';
import { adminDb } from './firebaseAdmin.js';
import { FieldValue } from 'firebase-admin/firestore';
import { cleanUserName, leaderboardPointWrites } from './leaderboardPoints.js';
import { withCors } from './cors.js';
import { quizStandings, standingsPeriod } from './quizStandings.js';
import { userDayKey } from './streakClock.js';
import { buildTriviaRegionIndex, TRIVIA_REGION_FILES, TRIVIA_QUESTION_COUNT, TRIVIA_CHOICE_COUNT } from '../../src/data/landmarkQuiz/build.js';
import { canonicalRegionId } from '../../src/data/regions.js';
import { scoreAnswers, triviaImprovement, paidRunsUsed, LANDMARK_QUIZ_PAID_RUNS } from '../../src/lib/landmarkQuizScoring.js';

// A landmark's 10-question quiz (src/data/landmarkQuiz/, up to 100 points).
// The app grades a run itself for the instant result; this re-grades it and
// pays each of the account's first 3 completions there its score; the 4th
// and later pay 0, so replaying a quiz (or reading its answers) can't farm
// points (owner, 2026-12-25). Paid the same way as the landmark bonus
// (landmarkBonus.js): lifetime bonusPoints and the boards. The best, runs
// and paidRuns are kept in landmark_quiz_scores/{uid}_{landmarkId}, server
// only (the owner reads its own).

// The quizzes, read from disk once per instance (vercel.json includeFiles
// ships src/data/landmarkQuiz/*.json). Not imported from
// src/data/landmarkQuiz/index.js: that bundles the JSON with an import
// attribute, which the api/ functions don't use anywhere else.
let quizIndex = null;
function triviaIndex() {
  if (!quizIndex) {
    const entries = Object.entries(TRIVIA_REGION_FILES).map(([regionId, file]) => {
      try {
        return [regionId, JSON.parse(readFileSync(new URL(`../../src/data/landmarkQuiz/${file}`, import.meta.url), 'utf8'))];
      } catch (e) {
        console.warn(`landmark-quiz: no quiz file for ${regionId} (${e?.message || e})`);
        return [regionId, null];
      }
    });
    quizIndex = buildTriviaRegionIndex(entries);
  }
  return quizIndex;
}
// Tests only: { regionId: { landmarkId: questions } }, or null to read the files again.
export const _setQuizFiles = (byRegion) => {
  quizIndex = byRegion ? buildTriviaRegionIndex(Object.entries(byRegion)) : null;
};

// The landmark's ten questions, or null when it has no (valid) quiz.
export const getTriviaQuiz = (landmarkId) => {
  const { quizzes } = triviaIndex();
  return Object.hasOwn(quizzes, String(landmarkId)) ? quizzes[String(landmarkId)] : null;
};

// The region whose quiz file lists the landmark, or null.
export const triviaRegionOf = (landmarkId) => {
  const { regions } = triviaIndex();
  return Object.hasOwn(regions, String(landmarkId)) ? regions[String(landmarkId)] : null;
};

// Pure: the run's score, the new best and what it pays. previous is the
// stored record ({ best, runs, paidRuns }) or null. While fewer than 3 paid
// completions are used, the run pays its whole score (0 when all wrong,
// still a paid completion) and uses one; after that it pays 0. A legacy
// record with no paidRuns counts its runs, capped at 3 (paidRunsUsed)
// (owner, 2026-12-25).
// -> { score, best, delta, paid, paidRuns, paidRunsLeft, results }
export function landmarkQuizDecision({ questions, answers, previous }) {
  const { score, results } = scoreAnswers(questions, answers);
  const { best } = triviaImprovement(previous?.best, score);
  const used = paidRunsUsed(previous);
  const paid = used < LANDMARK_QUIZ_PAID_RUNS;
  const paidRuns = paid ? used + 1 : used;
  return { score, best, delta: paid ? score : 0, paid, paidRuns, paidRunsLeft: LANDMARK_QUIZ_PAID_RUNS - paidRuns, results };
}

const validId = (id) => typeof id === 'string' && /^[A-Za-z0-9_.-]{1,100}$/.test(id);

// Exactly ten answers, each a choice index (0-3) or null for unanswered.
export const validQuizAnswers = (answers) =>
  Array.isArray(answers)
  && answers.length === TRIVIA_QUESTION_COUNT
  && answers.every((a) => a === null || (Number.isInteger(a) && a >= 0 && a < TRIVIA_CHOICE_COUNT));

export async function recordLandmarkQuiz(db, uid, userName, regionId, landmarkId, answers, dayId) {
  const questions = getTriviaQuiz(landmarkId);
  if (!questions) throw new Error('No quiz for this landmark.');
  const ref = db.collection('landmark_quiz_scores').doc(`${uid}_${landmarkId}`);
  // In a transaction so two quick runs can't both use the same paid run.
  return db.runTransaction(async (t) => {
    const snap = await t.get(ref);
    const prev = snap.exists ? snap.data() : null;
    const { score, best, delta, paidRuns, paidRunsLeft } = landmarkQuizDecision({ questions, answers, previous: prev });
    const record = {
      userId: uid,
      regionId,
      landmarkId,
      best,
      lastScore: score,
      runs: FieldValue.increment(1),
      // Written outright (not incremented) so a legacy record gets its
      // derived count stored on its next run (owner, 2026-12-25).
      paidRuns,
      updatedAt: FieldValue.serverTimestamp(),
    };
    if (!prev) record.createdAt = FieldValue.serverTimestamp();
    t.set(ref, record, { merge: true });
    if (delta > 0) {
      // Lifetime totals and levels (getUserStats adds bonusPoints) ...
      t.set(db.collection('users').doc(uid), { bonusPoints: FieldValue.increment(delta) }, { merge: true });
      // ... and the weekly, monthly and yearly boards, on the caller's day.
      for (const [r, data] of leaderboardPointWrites(db, uid, cleanUserName(userName), delta, dayId)) t.set(r, data, { merge: true });
    }
    return { score, best, delta, paidRuns, paidRunsLeft };
  });
}

async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  // App Check on every endpoint that pays points (item 5; APP_CHECK_POINTS_MODE).
  if (!(await pointsAppCheckGate(req, res, 'landmark-quiz'))) return;
  const account = await verifyIdToken(req);
  if (!account) {
    res.status(401).json({ error: 'Sign in first.' });
    return;
  }
  if (refuseGuest(account, res)) return;
  if (refuseUnverified(account, res)) return;
  if (isRateLimited(req, 'landmark-quiz', { limit: 30, windowMs: 10 * 60 * 1000, id: account.uid })) {
    res.status(429).json({ error: 'Too many requests -- wait a bit and try again.' });
    return;
  }
  const { regionId, landmarkId, answers } = req.body || {};
  if (!validId(regionId) || !validId(landmarkId) || !validQuizAnswers(answers)) {
    res.status(400).json({ error: 'regionId, landmarkId and 10 answers are required.' });
    return;
  }
  if (!getTriviaQuiz(landmarkId)) {
    res.status(404).json({ error: 'This place has no quiz.' });
    return;
  }
  // The quiz's own region (old region ids like coral-gables map to the one
  // that absorbed them), so a run can't be filed under another city.
  if (canonicalRegionId(regionId) !== triviaRegionOf(landmarkId)) {
    res.status(400).json({ error: 'This place is not in that region.' });
    return;
  }
  try {
    const db = adminDb();
    const userSnap = await db.collection('users').doc(account.uid).get();
    const user = userSnap.exists ? userSnap.data() : null;
    const dayId = await userDayKey(db, account.uid);
    const out = await recordLandmarkQuiz(db, account.uid, user?.displayName || user?.username, canonicalRegionId(regionId), landmarkId, answers, dayId);
    // Where the run left you (quizStandings.js), on the board the app's Total
    // points shows (the body's period, else weekly). Best effort: null when
    // it can't be read in time, and the score still goes out.
    const standings = await quizStandings(db, account.uid, { delta: out.delta, dayId, period: standingsPeriod(req.body?.period) });
    res.status(200).json({ ok: true, score: out.score, best: out.best, delta: out.delta, paidRuns: out.paidRuns, paidRunsLeft: out.paidRunsLeft, standings });
  } catch (e) {
    console.error('[landmark-quiz] failed', e);
    res.status(500).json({ error: 'Could not record your quiz.' });
  }
}

export default withCors(handler);
