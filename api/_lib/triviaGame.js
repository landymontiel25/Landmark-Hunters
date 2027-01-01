import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyIdToken, paysPoints } from './verifyAuth.js';
import { pointsAppCheckGate } from './appCheck.js';
import { isRateLimited } from './rateLimit.js';
import { adminDb } from './firebaseAdmin.js';
import { withCors } from './cors.js';
import { userDayKey } from './streakClock.js';
import { cleanUserName, leaderboardPointWrites } from './leaderboardPoints.js';
import { quizStandings, standingsPeriod, standingsPeriodKey } from './quizStandings.js';
import { triviaQuestionsOf, triviaRoundIds, triviaSourceOf, validTriviaCityId, validTriviaQid } from '../../src/lib/trivia.js';
import { TRIVIA_POINTS, triviaImprovement } from '../../src/lib/landmarkQuizScoring.js';

// City trivia (item 21, 2026-12-18; Park City first; docs/trivia.md).
//
//   POST /api/trivia-round-start { cityId, set }  -> { roundId, qids }
//        (`set` is the slot: Quiz 1 is set 1, questions 1-10)
//   POST /api/trivia-answer { cityId, qid, choice, roundId, period? }
//        -> { correct, correctIndex, fact, source, points, ...,
//             delta, best, standings on the answer that completes the round }
//        (standings: quizStandings.js, on `period`'s board, else weekly)
//   POST /api/trivia-answer { standingsFor: roundId }
//        -> { standings } recomputed for your own finished round from the
//        base its completing answer kept (refreshStandings below)
//
// The questions are public (scripts/trivia/<cityId>.questions.json, shipped
// with these functions by vercel.json's includeFiles). The answers are not:
// they live only in Firestore, trivia_answers/{cityId} = { answers: { qid:
// index }, updatedAt }, which no app can read (firestore.rules). The right
// answer leaves the server only in the reply to an answer, after that answer
// is written to the round's ledger, trivia_rounds/{uid}_{roundId}, in the
// same transaction: one answer per question per round, so a round can't be
// retried question by question.
//
// Finishing a round (all ten answered) counts toward today's streak: the
// same transaction sets streak_activity/{uid}_{dayId}.quiz = true, and
// api/close-solo-streak-day takes any true flag there as a secured day.
//
// Slots and points (owner, 2026-12-25): a city's bank splits into slots of
// ten ("Quiz 1" ... "Quiz 10"); a round is one slot (`set`). Each right
// answer is worth the landmark quizzes' weight for its place in the round
// (TRIVIA_POINTS, 100 for a perfect slot). The answer that completes a
// round also, in the same transaction, records the slot in
// trivia_progress/{uid}_{cityId} = { userId, cityId, slots: { "<n>": {
// best, paid, completions, lastAt } } } (the app reads its own, read-only,
// firestore.rules) and pays the score's improvement over what that slot
// already paid (best score only, like landmarkQuiz.js), to
// users/{uid}.bonusPoints and the boards. It returns { delta, best }.
//
// Guests (anonymous accounts) can play. Like a guest's check-in, their
// streak day is held, not closed: close-solo-streak-day refuses a guest, and
// the day's quiz flag counts once they sign up the same day (same uid).
// A guest's slot progress is kept, but it earns no points (delta 0, `paid`
// untouched), so the same slot still pays once they sign up.

const QUESTIONS_DIR = ['scripts', 'trivia'];
let questionsRoot = null;
// Tests read their questions from a temp folder.
export function setTriviaQuestionsRootForTests(dir) {
  questionsRoot = dir;
}
const validRoundId = (id) => typeof id === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(id);

// Per function instance: a city's public questions, and its answers once
// found (an upload reaches a warm instance on its next cold start; a city
// with no answers yet is looked up again each time).
const questionCache = new Map();
const answerCache = new Map();
export function resetTriviaCachesForTests() {
  questionCache.clear();
  answerCache.clear();
}

export async function loadCityQuestions(cityId) {
  if (!validTriviaCityId(cityId)) return null;
  if (!questionCache.has(cityId)) {
    const file = path.join(questionsRoot || path.join(process.cwd(), ...QUESTIONS_DIR), `${cityId}.questions.json`);
    const p = readFile(file, 'utf8')
      .then((s) => triviaQuestionsOf(JSON.parse(s)))
      .catch(() => null);
    questionCache.set(cityId, p);
    // A missing file isn't remembered (it may ship with the next deploy anyway).
    p.then((q) => q || questionCache.delete(cityId));
  }
  return questionCache.get(cityId);
}

export async function loadCityAnswers(db, cityId) {
  if (answerCache.has(cityId)) return answerCache.get(cityId);
  const snap = await db.collection('trivia_answers').doc(cityId).get();
  const answers = snap.exists ? snap.data()?.answers : null;
  if (!answers || typeof answers !== 'object') return null;
  answerCache.set(cityId, answers);
  return answers;
}

// Pure: the server's judgement of one answer in a round. `round` is the
// ledger doc (or null), `right` the stored answer index. Returns
// { error, status } when nothing may be recorded, else { record, result }.
// Nothing about the right answer is in an error.
export function judgeTriviaAnswer({ uid, cityId, round, question, qid, choice, right }) {
  if (!round || round.userId !== uid || round.cityId !== cityId) return { status: 404, error: "That round isn't open. Start the round again.", reason: 'no-round' };
  if (!Array.isArray(round.qids) || !round.qids.includes(qid) || !question) return { status: 400, error: "That question isn't in this round.", reason: 'unknown-qid' };
  if (round.answers && Object.hasOwn(round.answers, qid)) return { status: 409, error: 'You already answered that one in this round.', reason: 'already' };
  if (!Number.isInteger(choice) || choice < 0 || choice >= (question.options?.length || 0)) return { status: 400, error: 'Pick one of the four answers.', reason: 'bad-choice' };
  if (!Number.isInteger(right)) return { status: 503, error: "This quiz isn't ready yet. Try again later.", reason: 'not-ready' };
  const correct = choice === right;
  const answered = Object.keys(round.answers || {}).length + 1;
  const score = (round.score || 0) + (correct ? 1 : 0);
  // Weighted by the question's place in the round, like a landmark quiz.
  const points = (round.points || 0) + (correct ? TRIVIA_POINTS[round.qids.indexOf(qid)] || 0 : 0);
  return {
    record: { choice, correct },
    result: {
      correct,
      correctIndex: right,
      choice,
      fact: question.fact || '',
      source: triviaSourceOf(question),
      answered,
      total: round.qids.length,
      score,
      points,
      complete: answered === round.qids.length,
    },
  };
}

// Pure: a finished slot's new progress entry and what it pays. `prev` is the
// slot's entry before ({ best, paid, completions } or nothing). A guest's
// run raises `best` (the picker shows it) but pays nothing and leaves
// `paid` alone. -> { entry, delta, best }
export function triviaSlotDecision({ prev, points, guest }) {
  const best = triviaImprovement(prev?.best ?? 0, points).best;
  const pay = guest ? { best: prev?.paid ?? 0, delta: 0 } : triviaImprovement(prev?.paid ?? 0, points);
  return {
    entry: { best, paid: pay.best, completions: (Number(prev?.completions) || 0) + 1 },
    delta: pay.delta,
    best,
  };
}

export async function startTriviaRound(db, uid, cityId, set) {
  const questions = await loadCityQuestions(cityId);
  if (!questions?.length) return { status: 404, error: "There's no trivia for that city yet." };
  const qids = triviaRoundIds(questions, set);
  if (!qids) return { status: 400, error: 'That round doesn\'t exist.' };
  // Don't start a round nobody can finish: the answers must be uploaded.
  const answers = await loadCityAnswers(db, cityId);
  if (!answers || qids.some((id) => !Number.isInteger(answers[id]))) return { status: 503, error: "This quiz isn't ready yet. Try again later." };
  const roundId = randomUUID();
  await db.collection('trivia_rounds').doc(`${uid}_${roundId}`).set({
    userId: uid,
    cityId,
    set: Number(set),
    qids,
    answers: {},
    score: 0,
    points: 0,
    startedAt: FieldValue.serverTimestamp(),
    completedAt: null,
  });
  return { roundId, set: Number(set), qids };
}

// opts.guest: an anonymous or unverified account (plays, earns no points).
// opts.period: the board the standing is on (weekly | monthly | yearly).
// The completing answer also keeps the standings base on the round,
// round.standingsBase = { period, periodKey, pointsBefore, delta }:
// pointsBefore is your entry on that board read inside this transaction,
// before this run pays, so a later refresh (after the streak day this
// quiz secures pays too) still counts from the same start. Returned as
// out.standingsBase (never sent to the app as is).
export async function answerTrivia(db, uid, { cityId, qid, choice, roundId }, dayId, { guest = false, period = 'weekly' } = {}) {
  const questions = await loadCityQuestions(cityId);
  if (!questions?.length) return { status: 404, error: "There's no trivia for that city yet." };
  const question = questions.find((q) => q.id === qid) || null;
  const answers = await loadCityAnswers(db, cityId);
  const roundRef = db.collection('trivia_rounds').doc(`${uid}_${roundId}`);
  const activityRef = db.collection('streak_activity').doc(`${uid}_${dayId}`);
  const progressRef = db.collection('trivia_progress').doc(`${uid}_${cityId}`);
  const userRef = db.collection('users').doc(uid);
  // In a transaction so two quick taps (or two tabs) can't both answer, and
  // two finished runs of one slot can't both pay the same improvement.
  return db.runTransaction(async (t) => {
    const snap = await t.get(roundRef);
    const round = snap.exists ? snap.data() : null;
    const out = judgeTriviaAnswer({ uid, cityId, round, question, qid, choice, right: answers?.[qid] });
    if (out.error) return out;
    const complete = out.result.complete;
    // Every read before any write (Firestore transactions).
    const activity = complete ? await t.get(activityRef) : null;
    const progress = complete ? await t.get(progressRef) : null;
    const userSnap = complete && !guest ? await t.get(userRef) : null;
    const boardPeriod = standingsPeriod(period);
    const boardKey = standingsPeriodKey(boardPeriod, dayId);
    const entrySnap = complete && !guest ? await t.get(db.collection('leaderboard_entries').doc(`${boardPeriod}_${boardKey}_${uid}`)) : null;
    t.update(roundRef, {
      [`answers.${qid}`]: out.record,
      score: out.result.score,
      points: out.result.points,
      ...(complete ? { completedAt: FieldValue.serverTimestamp() } : {}),
    });
    if (complete) {
      // Once a day is enough: the flag is already there after the first round.
      if (activity?.data()?.quiz !== true) {
        t.set(activityRef, { userId: uid, dayId, quiz: true, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      }
      out.result.streakCounted = true;
      // The slot's progress and its points (owner, 2026-12-25).
      const slot = String(Number(round.set) || 0);
      const prev = progress?.exists ? progress.data()?.slots?.[slot] : null;
      const { entry, delta, best } = triviaSlotDecision({ prev, points: out.result.points, guest });
      t.set(progressRef, { userId: uid, cityId, slots: { [slot]: { ...entry, lastAt: FieldValue.serverTimestamp() } }, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      if (delta > 0) {
        // Lifetime totals and levels (getUserStats adds bonusPoints) ...
        t.set(userRef, { bonusPoints: FieldValue.increment(delta) }, { merge: true });
        // ... and the weekly, monthly and yearly boards, on the caller's day.
        const user = userSnap?.exists ? userSnap.data() : null;
        for (const [r, data] of leaderboardPointWrites(db, uid, cleanUserName(user?.displayName || user?.username), delta, dayId)) t.set(r, data, { merge: true });
      }
      out.result.delta = delta;
      out.result.best = best;
      if (!guest) {
        const before = Number(entrySnap?.exists ? entrySnap.data()?.points : 0);
        out.standingsBase = { period: boardPeriod, periodKey: boardKey, pointsBefore: Number.isFinite(before) ? before : 0, delta };
        t.update(roundRef, { standingsBase: out.standingsBase });
      }
    }
    return out;
  });
}

async function guard(req, res, key, limit) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return null;
  }
  // App Check like every other endpoint the streak trusts.
  if (!(await pointsAppCheckGate(req, res, key))) return null;
  const account = await verifyIdToken(req);
  if (!account) {
    res.status(401).json({ error: 'Sign in first.' });
    return null;
  }
  if (isRateLimited(req, key, { limit, windowMs: 10 * 60 * 1000, id: account.uid })) {
    res.status(429).json({ error: 'Too many answers in a row. Wait a bit and try again.' });
    return null;
  }
  return account;
}

async function roundStartHandler(req, res) {
  const account = await guard(req, res, 'trivia-round-start', 30);
  if (!account) return;
  const { cityId, set } = req.body || {};
  if (!validTriviaCityId(cityId) || !Number.isInteger(set)) {
    res.status(400).json({ error: 'cityId and set are required.' });
    return;
  }
  try {
    const out = await startTriviaRound(adminDb(), account.uid, cityId, set);
    if (out.error) {
      res.status(out.status).json({ error: out.error });
      return;
    }
    res.status(200).json({ ok: true, ...out });
  } catch (e) {
    console.error('[trivia-round-start] failed', e);
    res.status(500).json({ error: "Couldn't start the round. Try again." });
  }
}

// Standings again for your own finished round (owner's dad's screen,
// 2026-12-25): the streak day a city quiz secures pays right after the
// quiz, so the first standings can be behind the Total points line. This
// recomputes them from your CURRENT entry against friends' current points,
// with "before" taken from the base the completing answer stored, so
// pointsGained is everything since the quiz started. Nothing from the app
// is trusted but the round id: it must be your round, and finished.
// -> { status, error } or { standings } (null when it can't be read).
export async function refreshStandings(db, uid, roundId) {
  const snap = await db.collection('trivia_rounds').doc(`${uid}_${roundId}`).get();
  const round = snap.exists ? snap.data() : null;
  if (!round || round.userId !== uid) return { status: 404, error: "That round isn't yours." };
  if (!round.completedAt) return { status: 409, error: "That round isn't finished." };
  const base = round.standingsBase;
  if (!base || !Number.isFinite(Number(base.pointsBefore))) return { standings: null };
  const standings = await quizStandings(db, uid, { period: base.period, periodKey: base.periodKey, pointsBefore: Number(base.pointsBefore), delta: base.delta });
  return { standings };
}

async function answerHandler(req, res) {
  const account = await guard(req, res, 'trivia-answer', 120);
  if (!account) return;
  if (req.body && Object.hasOwn(req.body, 'standingsFor')) {
    const roundId = req.body.standingsFor;
    if (!validRoundId(roundId)) {
      res.status(400).json({ error: 'standingsFor must be a round id.' });
      return;
    }
    if (!paysPoints(account)) {
      res.status(200).json({ ok: true, standings: null });
      return;
    }
    try {
      const out = await refreshStandings(adminDb(), account.uid, roundId);
      if (out.error) {
        res.status(out.status).json({ error: out.error });
        return;
      }
      res.status(200).json({ ok: true, standings: out.standings });
    } catch (e) {
      console.error('[trivia-answer] standings failed', e);
      res.status(500).json({ error: "Couldn't read your standing." });
    }
    return;
  }
  const { cityId, qid, choice, roundId } = req.body || {};
  if (!validTriviaCityId(cityId) || !validTriviaQid(qid) || !Number.isInteger(choice) || !validRoundId(roundId)) {
    res.status(400).json({ error: 'cityId, qid, choice and roundId are required.' });
    return;
  }
  try {
    const db = adminDb();
    const guest = account.isAnonymous === true;
    // A guest, or an account whose email nobody verified (a script can make
    // those by the thousand), plays and secures the streak day but earns 0
    // and has no standing (verifyAuth.js paysPoints; D6, 2026-12-31).
    const unpaid = !paysPoints(account);
    const dayId = await userDayKey(db, account.uid);
    const period = standingsPeriod(req.body?.period);
    const out = await answerTrivia(db, account.uid, { cityId, qid, choice, roundId }, dayId, { guest: unpaid, period });
    if (out.error) {
      res.status(out.status).json({ error: out.error, reason: out.reason || null });
      return;
    }
    // The answer that completes the slot also says where it left you
    // (quizStandings.js), on the body's period (else weekly). Not for a
    // guest (no board entry) and best effort: null when it can't be read.
    const extra = {};
    if (out.result.complete && !unpaid) {
      const base = out.standingsBase;
      extra.standings = await quizStandings(db, account.uid, base ? { period: base.period, periodKey: base.periodKey, pointsBefore: base.pointsBefore, delta: base.delta } : { delta: out.result.delta, dayId, period });
    }
    res.status(200).json({ ok: true, guest, ...(unpaid && !guest ? { noPoints: 'unverified' } : {}), streakCounted: false, ...out.result, ...extra });
  } catch (e) {
    console.error('[trivia-answer] failed', e);
    res.status(500).json({ error: "Couldn't check your answer. Try again." });
  }
}

export const triviaRoundStart = withCors(roundStartHandler);
export const triviaAnswer = withCors(answerHandler);
