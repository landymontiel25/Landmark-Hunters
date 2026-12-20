import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import { authHeaders } from './apiAuth';
import { API_BASE } from './apiBase';

// A landmark's 10-question quiz (src/data/landmarkQuiz/). The server scores
// it (api/_lib/landmarkQuiz.js) and pays only the improvement over this
// account's best score there. answers: 10 entries, each 0-3 or null.
// Resolves { score, best, delta }; throws an Error with .status (0 when the
// request never got an answer) and .userMessage.
export async function submitLandmarkQuiz({ regionId, landmarkId, answers }) {
  let r = null;
  let data = null;
  try {
    r = await fetch(`${API_BASE}/api/landmark-quiz`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
      body: JSON.stringify({ regionId, landmarkId, answers }),
    });
    data = await r.json().catch(() => null);
  } catch {
    r = null;
  }
  if (!r?.ok || !data?.ok) {
    const err = new Error(data?.error || "Couldn't score your quiz. Try again.");
    err.status = r?.status || 0;
    err.userMessage = err.message;
    throw err;
  }
  return { score: Number(data.score) || 0, best: Number(data.best) || 0, delta: Number(data.delta) || 0 };
}

// This account's best score on a landmark's quiz, from the server's record,
// or null (none yet, signed out, Firebase off, or the read failed).
export async function fetchLandmarkQuizBest(landmarkId) {
  try {
    await auth?.authStateReady?.();
    const uid = auth?.currentUser?.uid;
    if (!db || !uid || !landmarkId) return null;
    const snap = await getDoc(doc(db, 'landmark_quiz_scores', `${uid}_${landmarkId}`));
    if (!snap.exists()) return null;
    const best = Number(snap.data().best);
    return Number.isFinite(best) ? best : null;
  } catch {
    return null;
  }
}
