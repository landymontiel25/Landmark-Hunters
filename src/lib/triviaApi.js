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

// { roundId, set, qids }: the server's ten questions for round `set` (1-3).
export const startTriviaRound = (cityId, set) => post('trivia-round-start', { cityId, set }, "Couldn't start the round. Try again.");

// { correct, correctIndex, choice, fact, source, answered, total, score,
//   complete, streakCounted, guest } once the server has recorded the answer.
export const submitTriviaAnswer = ({ cityId, roundId, qid, choice }) =>
  post('trivia-answer', { cityId, roundId, qid, choice }, "Couldn't check your answer. Try again.");
