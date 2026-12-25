import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import { authHeaders } from './apiAuth';
import { API_BASE } from './apiBase';

// City trivia's two server calls (api/_lib/triviaGame.js). Each throws an
// Error whose userMessage is plain words for the screen.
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
    const userMessage =
      r.status === 401 ? 'Sign in to play.' : r.status === 429 ? 'Too many answers in a row. Wait a bit and try again.' : data?.error || fallback;
    throw Object.assign(new Error(userMessage), { userMessage, status: r.status, reason: data?.reason || null });
  }
  return data;
}

// { roundId, set, qids }: the server's ten questions for slot `set` ("Quiz n").
export const startTriviaRound = (cityId, set) => post('trivia-round-start', { cityId, set }, "Couldn't start the round. Try again.");

// { correct, correctIndex, choice, fact, source, answered, total, score,
//   points, complete, streakCounted, guest } once the server has recorded
// the answer; the one that completes the slot adds { delta, best }.
export const submitTriviaAnswer = ({ cityId, roundId, qid, choice }) =>
  post('trivia-answer', { cityId, roundId, qid, choice }, "Couldn't check your answer. Try again.");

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
