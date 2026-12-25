// Ask Mapr from a quiz question (owner, 2026-12-25): opening Mapr unmounts
// the quiz (plain routes, and the landmark quiz is a portal owned by the
// page that opened it), so the question you were on is kept here and put
// back when you come back. One snapshot only, in sessionStorage (it can
// throw: blocked storage, some private modes), so a new Ask Mapr replaces
// the last one. It lasts 30 minutes (a city quiz's round never expires on
// the server, api/_lib/triviaGame.js, so later answers still count) and is
// consumed once: taking it removes it.
//
// Shape: { kind: 'landmark' | 'city', path, key, savedAt, ...the quiz's
// state }. `path` is the pathname plus search the quiz was on and `key` its
// history entry's location.key: a snapshot only restores on that same
// entry, which Back (or a swipe back) from Mapr returns to with the same
// key. A fresh visit to the same page (the tab bar, a link) has a new key,
// so the quiz never pops back there.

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

// The snapshot if it is fresh, of `kind`, and saved on `path` and history
// entry `key`; else null. Only reads, so it is safe while rendering; a
// stale one is removed by pruneQuizResume, and one for another quiz, page
// or entry is left alone until it expires or is replaced.
function readSnapshot() {
  try {
    const snap = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    return snap && typeof snap === 'object' ? snap : null;
  } catch {
    return null;
  }
}

const isStale = (snap, now) => {
  const age = now - Number(snap.savedAt);
  return !Number.isFinite(age) || age < 0 || age > QUIZ_RESUME_MAX_AGE_MS;
};

// Removes a snapshot past its 30 minutes (from an effect, never a render).
export function pruneQuizResume(now = Date.now()) {
  const snap = readSnapshot();
  if (snap && isStale(snap, now)) clearQuizResume();
}

export function peekQuizResume({ kind, path, key }, now = Date.now()) {
  const snap = readSnapshot();
  if (!snap || isStale(snap, now)) return null;
  if (snap.kind !== kind || snap.path !== path || !snap.key || snap.key !== key) return null;
  return snap;
}

// What Mapr is asked: the landmark named (with its city, so Mapr picks that
// city's guides, api/plan-ai.js) and one open question, like a landmark
// page's own "Ask Mapr" (LandmarkDetail.jsx askAI).
export function quizAskText(landmarkName, cityName) {
  return `About ${landmarkName}${cityName ? ` in ${cityName}` : ''}: What is it, and what is it about?`;
}
