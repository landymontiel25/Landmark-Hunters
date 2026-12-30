import { useRef, useState } from 'react';
import { hasTriviaQuiz } from '../data/landmarkQuiz/index.js';
import LandmarkQuiz from './LandmarkQuiz';
import { QUIZZES_ON } from '../lib/featureFlags';
import './LandmarkQuizButton.css';

// "Take quiz" on a place's card and page: a gold pill with words, never a
// question-mark icon (owner, 2026-12-24). Only places with a quiz show it;
// a tap opens the quiz at once (no lazy load) and stops there, so it never
// opens the page or toggles the trip. Nothing while QUIZZES_ON is off
// (featureFlags.js, owner 2026-12-29).
export default function LandmarkQuizButton({ landmark, regionId, className = '' }) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef(null);
  if (!QUIZZES_ON || !landmark || !hasTriviaQuiz(landmark.id)) return null;

  const close = () => {
    setOpen(false);
    btnRef.current?.focus();
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`take-quiz-btn ${className}`.trim()}
        aria-haspopup="dialog"
        aria-label={`Take quiz for ${landmark.name}`}
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          setOpen(true);
        }}
      >
        Take quiz
      </button>
      {open && <LandmarkQuiz landmark={landmark} regionId={regionId ?? landmark.regionId} onClose={close} />}
    </>
  );
}
