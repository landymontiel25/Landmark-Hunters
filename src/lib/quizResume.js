// Ask Mapr from a quiz question (owner, 2026-12-25): opening Mapr unmounts
// the quiz (plain routes, and the landmark quiz is a portal owned by the
// page that opened it), so the question you were on is kept here and put
// back when you come back. One snapshot only, in sessionStorage (it can
// throw: blocked storage, some private modes), so a new Ask Mapr replaces
// the last one. It lasts 30 minutes (a city quiz's round never expires on
// the server, api/_lib/triviaGame.js, so later answers still count) and is
// consumed once: taking it removes it.
//
// Shape: { kind: 'landmark' | 'city', path, savedAt, ...the quiz's state }.
// `path` is the pathname plus search the quiz was on; a snapshot only
// restores on that same path.

const KEY = 'lh.quizResume';
export const QUIZ_RESUME_MAX_AGE_MS = 30 * 60 * 1000;

export function saveQuizResume(snapshot, now = Date.now()) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...snapshot, savedAt: now }));
  } catch {
    /* no storage: the quiz just won't come back */
  }
}

export function clearQuizResume() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
}

// The snapshot if it is fresh, of `kind`, and saved on `path`; else null.
// A stale one is dropped; one for another quiz or page is left alone.
export function peekQuizResume({ kind, path }, now = Date.now()) {
  let snap = null;
  try {
    snap = JSON.parse(sessionStorage.getItem(KEY) || 'null');
  } catch {
    return null;
  }
  if (!snap || typeof snap !== 'object') return null;
  const age = now - Number(snap.savedAt);
  if (!Number.isFinite(age) || age < 0 || age > QUIZ_RESUME_MAX_AGE_MS) {
    clearQuizResume();
    return null;
  }
  if (snap.kind !== kind || snap.path !== path) return null;
  return snap;
}

// peekQuizResume, and removes it when there is one (restored once).
export function takeQuizResume(match, now = Date.now()) {
  const snap = peekQuizResume(match, now);
  if (snap) clearQuizResume();
  return snap;
}

// What Mapr is asked: the landmark named (with its city, so Mapr picks that
// city's guides, api/plan-ai.js) and one open question, like a landmark
// page's own "Ask Mapr" (LandmarkDetail.jsx askAI).
export function quizAskText(landmarkName, cityName) {
  return `About ${landmarkName}${cityName ? ` in ${cityName}` : ''}: What is it, and what is it about?`;
}
