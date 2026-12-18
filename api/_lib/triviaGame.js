import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyIdToken } from './verifyAuth.js';
import { pointsAppCheckGate } from './appCheck.js';
import { isRateLimited } from './rateLimit.js';
import { adminDb } from './firebaseAdmin.js';
import { withCors } from './cors.js';
import { userDayKey } from './streakClock.js';
import { triviaQuestionsOf, triviaRoundIds, triviaSourceOf, validTriviaCityId, validTriviaQid } from '../../src/lib/trivia.js';

// City trivia (item 21, 2026-12-18; Park City first; docs/trivia.md).
//
//   POST /api/trivia-round-start { cityId, set }  -> { roundId, qids }
//   POST /api/trivia-answer { cityId, qid, choice, roundId }
//        -> { correct, correctIndex, fact, source, ... }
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
// No points (the owner asked only for the streak). Finishing a round (all
// ten answered) counts toward today's streak: the same transaction sets
// streak_activity/{uid}_{dayId}.quiz = true, and api/close-solo-streak-day
// takes any true flag there as a secured day.
//
// Guests (anonymous accounts) can play. Like a guest's check-in, their
// streak day is held, not closed: close-solo-streak-day refuses a guest, and
// the day's quiz flag counts once they sign up the same day (same uid).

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
      complete: answered === round.qids.length,
    },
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
    startedAt: FieldValue.serverTimestamp(),
    completedAt: null,
  });
  return { roundId, set: Number(set), qids };
}

export async function answerTrivia(db, uid, { cityId, qid, choice, roundId }, dayId) {
  const questions = await loadCityQuestions(cityId);
  if (!questions?.length) return { status: 404, error: "There's no trivia for that city yet." };
  const question = questions.find((q) => q.id === qid) || null;
  const answers = await loadCityAnswers(db, cityId);
  const roundRef = db.collection('trivia_rounds').doc(`${uid}_${roundId}`);
  const activityRef = db.collection('streak_activity').doc(`${uid}_${dayId}`);
  // In a transaction so two quick taps (or two tabs) can't both answer.
  return db.runTransaction(async (t) => {
    const snap = await t.get(roundRef);
    const round = snap.exists ? snap.data() : null;
    const out = judgeTriviaAnswer({ uid, cityId, round, question, qid, choice, right: answers?.[qid] });
    if (out.error) return out;
    const activity = out.result.complete ? await t.get(activityRef) : null;
    t.update(roundRef, {
      [`answers.${qid}`]: out.record,
      score: out.result.score,
      ...(out.result.complete ? { completedAt: FieldValue.serverTimestamp() } : {}),
    });
    if (out.result.complete) {
      // Once a day is enough: the flag is already there after the first round.
      if (activity?.data()?.quiz !== true) {
        t.set(activityRef, { userId: uid, dayId, quiz: true, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      }
      out.result.streakCounted = true;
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

async function answerHandler(req, res) {
  const account = await guard(req, res, 'trivia-answer', 120);
  if (!account) return;
  const { cityId, qid, choice, roundId } = req.body || {};
  if (!validTriviaCityId(cityId) || !validTriviaQid(qid) || !Number.isInteger(choice) || !validRoundId(roundId)) {
    res.status(400).json({ error: 'cityId, qid, choice and roundId are required.' });
    return;
  }
  try {
    const db = adminDb();
    const out = await answerTrivia(db, account.uid, { cityId, qid, choice, roundId }, await userDayKey(db, account.uid));
    if (out.error) {
      res.status(out.status).json({ error: out.error, reason: out.reason || null });
      return;
    }
    res.status(200).json({ ok: true, guest: account.isAnonymous === true, streakCounted: false, ...out.result });
  } catch (e) {
    console.error('[trivia-answer] failed', e);
    res.status(500).json({ error: "Couldn't check your answer. Try again." });
  }
}

export const triviaRoundStart = withCors(roundStartHandler);
export const triviaAnswer = withCors(answerHandler);
