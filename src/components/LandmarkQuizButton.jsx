import { useRef, useState } from 'react';
import { hasTriviaQuiz } from '../data/landmarkQuiz/index.js';
import LandmarkQuiz from './LandmarkQuiz';

// A question mark in a speech bubble: this place has a trivia quiz.
export function TriviaIcon({ size = 20 }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
      <path
        d="M12 3.5c4.7 0 8.5 3.2 8.5 7.3s-3.8 7.2-8.5 7.2c-.9 0-1.8-.1-2.6-.3L5 20.5l1-3.7c-1.6-1.3-2.5-3.1-2.5-5.1C3.5 6.7 7.3 3.5 12 3.5z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M9.9 9.1a2.2 2.2 0 1 1 3 2c-.6.3-.9.7-.9 1.3v.4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="12" cy="15.4" r="1.1" fill="currentColor" />
    </svg>
  );
}

// The trivia icon on a place's card and page, beside Save and Share. Only
// places with a quiz show it; a tap opens the quiz at once (no lazy load).
export default function LandmarkQuizButton({ landmark, regionId, className = 'share-icon-btn' }) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef(null);
  if (!landmark || !hasTriviaQuiz(landmark.id)) return null;

  const close = () => {
    setOpen(false);
    btnRef.current?.focus();
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={className}
        aria-haspopup="dialog"
        aria-label={`Play trivia for ${landmark.name}`}
        title="Trivia"
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          setOpen(true);
        }}
      >
        <TriviaIcon />
      </button>
      {open && <LandmarkQuiz landmark={landmark} regionId={regionId ?? landmark.regionId} onClose={close} />}
    </>
  );
}
