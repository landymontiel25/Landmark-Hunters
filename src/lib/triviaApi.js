import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import { authHeaders } from './apiAuth';
import { API_BASE } from './apiBase';
import { APP_CHECK_FAILED_MESSAGE, isAppCheckFailure } from './friendlyError';

// City trivia's two server calls (api/_lib/triviaGame.js). Each throws an
// Error whose userMessage is plain words for the screen, and the server's
// code (app-check-failed: the security check, not a sign-in; friendlyError.js).
async function post(path, body, fallback) {
  let r;
  let data = null;
  try {
    r = await fetch(`${API_BASE}/api/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
      body: JSON.stringify(body),
    });
    data = await r.json().catch(() => null);
  } catch {
    r = null;
  }
  if (!r) throw Object.assign(new Error('offline'), { userMessage: "Couldn't reach Landmark Hunters. Check your connection and try again." });
  if (!r.ok || !data?.ok) {
    let userMessage = data?.error || fallback;
    if (isAppCheckFailure(r.status, data)) userMessage = APP_CHECK_FAILED_MESSAGE;
    else if (r.status === 401) userMessage = 'Sign in to play.';
    else if (r.status === 429) userMessage = 'Too many answers in a row. Wait a bit and try again.';
    throw Object.assign(new Error(userMessage), { userMessage, status: r.status, code: data?.code || null, reason: data?.reason || null });
  }
  return data;
}

// { roundId, set, qids }: the server's ten questions for slot `set` ("Quiz n").
export const startTriviaRound = (cityId, set) => post('trivia-round-start', { cityId, set }, "Couldn't start the round. Try again.");

// { correct, correctIndex, choice, fact, source, answered, total, score,
//   points, complete, streakCounted, guest } once the server has recorded
// the answer; the one that completes the slot adds { delta, best } and, for
// a signed-in account, standings (api/_lib/quizStandings.js, or null) on the
// board `period` names (useMyPoints' period, so it matches Total points).
export const submitTriviaAnswer = ({ cityId, roundId, qid, choice, period }) =>
  post('trivia-answer', { cityId, roundId, qid, choice, ...(period ? { period } : {}) }, "Couldn't check your answer. Try again.");

// Standings again for your own finished round (api/_lib/triviaGame.js
// refreshStandings): recounted from your current entry, from the start the
// round's completing answer kept, so they include the streak day the quiz
// secured. Resolves the standings object or null; throws like post().
export const refreshTriviaStandings = async (roundId) => {
  const data = await post('trivia-answer', { standingsFor: roundId }, "Couldn't read your standing.");
  return data.standings && typeof data.standings === 'object' ? data.standings : null;
};

// This account's slot progress in a city (owner, 2026-12-25), read from the
// server's record trivia_progress/{uid}_{cityId} (read-own in
// firestore.rules): { "<n>": { best, completions } }, {} when there's none
// yet, or null when it couldn't be read (signed out, Firebase off, offline).
export async function fetchTriviaProgress(cityId) {
  try {
    await auth?.authStateReady?.();
    const uid = auth?.currentUser?.uid;
    if (!db || !uid || !cityId) return null;
    const snap = await getDoc(doc(db, 'trivia_progress', `${uid}_${cityId}`));
    const slots = snap.exists() ? snap.data()?.slots : null;
    return slots && typeof slots === 'object' ? slots : {};
  } catch {
    return null;
  }
}
