import { lazy, Suspense, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { getLandmark, subscribeCatalog } from '../data/regions';
import { takeQuizResume } from '../lib/quizResume';

// Loaded only when there is a quiz to bring back (its questions are big).
const LandmarkQuiz = lazy(() => import('./LandmarkQuiz'));

// Brings a landmark quiz back after Ask Mapr (owner, 2026-12-25). The quiz
// is a portal owned by the page that opened it (a card's or a page's Take
// quiz, the quiz list), which went away when Mapr opened; once you are back
// on that same page (pathname and search) within 30 minutes, this reopens it
// on the question you left, answer shown (src/lib/quizResume.js). Rendered
// once, inside the router (App.jsx). The city quiz restores itself
// (TriviaQuiz.jsx), since it is its own route.
export default function QuizResumeHost() {
  const location = useLocation();
  const path = `${location.pathname}${location.search}`;
  const [open, setOpen] = useState(null);
  // A pack place may land after the page does: look again when it does.
  const [, setCatalog] = useState(0);
  useEffect(() => subscribeCatalog(setCatalog), []);

  useEffect(() => {
    const snap = takeQuizResume({ kind: 'landmark', path });
    // Leaving the page (history back) puts the quiz away with it.
    setOpen((cur) => snap || (cur && cur.path !== path ? null : cur));
  }, [path]);

  if (!open) return null;
  const landmark = getLandmark(open.regionId, open.landmarkId);
  if (!landmark) return null;
  return (
    <Suspense fallback={null}>
      <LandmarkQuiz landmark={landmark} regionId={open.regionId} resume={open} onClose={() => setOpen(null)} />
    </Suspense>
  );
}
