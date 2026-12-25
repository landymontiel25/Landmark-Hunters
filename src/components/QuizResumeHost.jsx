import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { getLandmark, subscribeCatalog } from '../data/regions';
import { clearQuizResume, peekQuizResume, pruneQuizResume } from '../lib/quizResume';

// Loaded only when there is a quiz to bring back (its questions are big).
const LandmarkQuiz = lazy(() => import('./LandmarkQuiz'));

// Brings a landmark quiz back after Ask Mapr (owner, 2026-12-25). The quiz
// is a portal owned by the page that opened it (a card's or a page's Take
// quiz, the quiz list), which went away when Mapr opened; once you are back
// on that same history entry (Back or a swipe back from Mapr: same path,
// same location.key) within 30 minutes, this reopens it on the question you
// left, answer shown (src/lib/quizResume.js). A fresh visit to the same page
// has a new key, so it never pops back there. Rendered once, inside the
// router (App.jsx). The city quiz restores itself (TriviaQuiz.jsx), since
// it is its own route.
export default function QuizResumeHost() {
  const location = useLocation();
  const path = `${location.pathname}${location.search}`;
  const { key } = location;
  // Read only (safe in a render, StrictMode renders twice); the stored copy
  // is removed by the effect below once it is on screen.
  const snap = useMemo(() => peekQuizResume({ kind: 'landmark', path, key }), [path, key]);
  // The snapshot closed with Close or Escape (its savedAt), so it stays shut.
  const [closedAt, setClosedAt] = useState(null);
  // A pack place may land after the page does: look again when it does.
  const [, setCatalog] = useState(0);
  useEffect(() => subscribeCatalog(setCatalog), []);

  useEffect(() => {
    if (snap) clearQuizResume();
    else pruneQuizResume();
  }, [snap]);

  if (!snap || snap.savedAt === closedAt) return null;
  const landmark = getLandmark(snap.regionId, snap.landmarkId);
  if (!landmark) return null;
  return (
    <Suspense fallback={null}>
      <LandmarkQuiz landmark={landmark} regionId={snap.regionId} resume={snap} onClose={() => setClosedAt(snap.savedAt)} />
    </Suspense>
  );
}
