import { verifyIdToken, refuseGuest } from './verifyAuth.js';
import { pointsAppCheckGate } from './appCheck.js';
import { isRateLimited } from './rateLimit.js';
import { adminDb } from './firebaseAdmin.js';
import { FieldValue } from 'firebase-admin/firestore';
import { cleanUserName, leaderboardPointWrites } from './leaderboardPoints.js';
import { withCors } from './cors.js';
import { userDayKey } from './streakClock.js';
import { getTriviaQuiz, TRIVIA_QUESTION_COUNT, TRIVIA_CHOICE_COUNT } from '../../src/data/landmarkQuiz/index.js';
import { scoreAnswers, triviaImprovement } from '../../src/lib/landmarkQuizScoring.js';

// A landmark's 10-question quiz (src/data/landmarkQuiz/, up to 100 points).
// The app grades a run itself for the instant result; this re-grades it and
// pays only what it beats this account's best there by, so replaying a quiz
// (or reading its answers) can't farm points. Paid the same way as the
// landmark bonus (landmarkBonus.js): lifetime bonusPoints and the boards.
// The best is kept in landmark_quiz_scores/{uid}_{landmarkId}, server only
// (the owner reads its own).

// Pure: the run's score, the new best and what it pays.
// -> { score, best, delta, results }
export function landmarkQuizDecision({ questions, answers, previousBest }) {
  const { score, results } = scoreAnswers(questions, answers);
  const { best, delta } = triviaImprovement(previousBest, score);
  return { score, best, delta, results };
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
  // In a transaction so two quick runs can't both pay the same improvement.
  return db.runTransaction(async (t) => {
    const snap = await t.get(ref);
    const prev = snap.exists ? snap.data() : null;
    const { score, best, delta } = landmarkQuizDecision({ questions, answers, previousBest: prev?.best ?? 0 });
    const record = {
      userId: uid,
      regionId,
      landmarkId,
      best,
      lastScore: score,
      runs: FieldValue.increment(1),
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
    return { score, best, delta };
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
  try {
    const db = adminDb();
    const userSnap = await db.collection('users').doc(account.uid).get();
    const user = userSnap.exists ? userSnap.data() : null;
    const out = await recordLandmarkQuiz(db, account.uid, user?.displayName || user?.username, regionId, landmarkId, answers, await userDayKey(db, account.uid));
    res.status(200).json({ ok: true, score: out.score, best: out.best, delta: out.delta });
  } catch (e) {
    console.error('[landmark-quiz] failed', e);
    res.status(500).json({ error: 'Could not record your quiz.' });
  }
}

export default withCors(handler);
