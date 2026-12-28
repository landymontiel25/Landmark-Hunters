import { createHash, timingSafeEqual } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from './_lib/firebaseAdmin.js';
import { isBlocked, recordFailure } from './_lib/rateLimit.js';
import { loadCityQuestions } from './_lib/triviaGame.js';
import { triviaAnswerProblems } from '../src/lib/trivia.js';

// One-time setup route (2026-12-27): uploads the Park City category quiz
// answers to Firestore trivia_answers/park-city-categories using the
// production service account, because no local Firebase credentials exist
// for scripts/trivia/upload-answers.mjs. Guarded by a 256-bit token whose
// SHA-256 hash is below (the token itself is never in the repo), one city
// only, answers validated against the public questions, expires
// 2026-12-28. Remove this route once the upload is confirmed.
const TOKEN_SHA256 = '8778442c1b0a738a4467d1c12b439f486652641fe08948404395fb34981d2649';
const CITY_ID = 'park-city-categories';
const EXPIRES_AT = Date.parse('2026-12-28T12:00:00Z');
const FAILURES = { limit: 20, windowMs: 10 * 60 * 1000 };

function secretOk(header) {
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return false;
  const hash = createHash('sha256').update(header.slice(7)).digest('hex');
  const a = Buffer.from(hash);
  const b = Buffer.from(TOKEN_SHA256);
  return a.length === b.length && timingSafeEqual(a, b);
}

export default async function handler(req, res) {
  if (Date.now() > EXPIRES_AT) {
    res.status(410).json({ error: 'This one-time upload route has expired.' });
    return;
  }
  if (isBlocked(req, 'trivia-answers-upload', FAILURES)) {
    res.status(429).json({ error: 'Too many failed attempts. Wait a bit and try again.' });
    return;
  }
  if (!secretOk(req.headers?.authorization)) {
    recordFailure(req, 'trivia-answers-upload', FAILURES);
    res.status(401).json({ error: 'Unauthorized.' });
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  let body;
  try {
    body = (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body) || {};
  } catch {
    res.status(400).json({ error: 'Body must be JSON.' });
    return;
  }
  if (body.cityId !== CITY_ID) {
    res.status(400).json({ error: `Only ${CITY_ID} can be uploaded here.` });
    return;
  }
  const questions = await loadCityQuestions(CITY_ID);
  if (!questions?.length) {
    res.status(503).json({ error: 'Questions are not available on the server.' });
    return;
  }
  const problems = triviaAnswerProblems(questions, body.answers);
  if (problems.length) {
    res.status(400).json({ error: 'Answers do not match the public questions.', problems });
    return;
  }
  await adminDb().collection('trivia_answers').doc(CITY_ID).set({
    answers: body.answers,
    updatedAt: FieldValue.serverTimestamp(),
  });
  res.status(200).json({ ok: true, cityId: CITY_ID, count: questions.length });
}
