import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import { authHeaders } from './apiAuth';
import { API_BASE } from './apiBase';
import { APP_CHECK_FAILED_MESSAGE, isAppCheckFailure } from './friendlyError';
import { paidRunsLeft, paidRunsUsed } from './landmarkQuizScoring.js';

// A landmark's 10-question quiz (src/data/landmarkQuiz/). The server scores
// it (api/_lib/landmarkQuiz.js) and pays each of this account's first 3
// completions there its score, then 0 (owner, 2026-12-25). answers: 10
// entries, each 0-3 or null.
// period: the board for the standing (useMyPoints' Week / Month / Year id,
// weekly | monthly | yearly), so it matches the Total points on screen.
// Resolves { score, best, delta, paidRuns, paidRunsLeft, standings }
// (paidRuns and paidRunsLeft null if the server didn't send them; standings
// is the server's quizStandings.js object or null); throws an Error with .status (0 when the
// request never got an answer), .code (the server's, e.g. app-check-failed:
// the security check, not a sign-in; friendlyError.js) and .userMessage.
export async function submitLandmarkQuiz({ regionId, landmarkId, answers, period }) {
  let r = null;
  let data = null;
  try {
    r = await fetch(`${API_BASE}/api/landmark-quiz`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
      body: JSON.stringify({ regionId, landmarkId, answers, ...(period ? { period } : {}) }),
    });
    data = await r.json().catch(() => null);
  } catch {
    r = null;
  }
  if (!r?.ok || !data?.ok) {
    const appCheck = isAppCheckFailure(r?.status, data);
    const err = new Error(appCheck ? APP_CHECK_FAILED_MESSAGE : data?.error || "Couldn't score your quiz. Try again.");
    err.status = r?.status || 0;
    err.code = data?.code || null;
    err.userMessage = err.message;
    throw err;
  }
  const count = (n) => (Number.isInteger(n) && n >= 0 ? n : null);
  return {
    score: Number(data.score) || 0,
    best: Number(data.best) || 0,
    delta: Number(data.delta) || 0,
    paidRuns: count(data.paidRuns),
    paidRunsLeft: count(data.paidRunsLeft),
    standings: data.standings && typeof data.standings === 'object' ? data.standings : null,
  };
}

// This account's record on a landmark's quiz, from the server's doc:
// { best, runs, paidRuns, paidRunsLeft }, best null before a first run and
// paidRunsLeft 3 then (a legacy doc's paid runs come from its runs, as on
// the server; owner, 2026-12-25). null when signed out, Firebase is off,
// or the read failed.
export async function fetchLandmarkQuizBest(landmarkId) {
  try {
    await auth?.authStateReady?.();
    const uid = auth?.currentUser?.uid;
    if (!db || !uid || !landmarkId) return null;
    const snap = await getDoc(doc(db, 'landmark_quiz_scores', `${uid}_${landmarkId}`));
    const data = snap.exists() ? snap.data() : null;
    const best = Number(data?.best);
    return {
      best: data && Number.isFinite(best) ? best : null,
      runs: Math.max(0, Math.trunc(Number(data?.runs)) || 0),
      paidRuns: paidRunsUsed(data),
      paidRunsLeft: paidRunsLeft(data),
    };
  } catch {
    return null;
  }
}
