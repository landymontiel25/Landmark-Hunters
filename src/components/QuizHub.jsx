import { useId, useMemo, useRef, useState } from 'react';
import { usePlacePacksVersion } from '../lib/placePacks';
import { quizEntries, foldQuizText } from '../lib/quizHub';
import LandmarkThumb from './LandmarkThumb';
import LandmarkQuiz from './LandmarkQuiz';
import './QuizHub.css';

// "Test your knowledge" (owner, 2026-12-24): the landmark quizzes as a list,
// each row a small photo, the landmark's name and where it is; a tap opens
// its quiz (LandmarkQuiz). Built from the quiz data (TRIVIA_LANDMARK_IDS), so
// a new quiz shows up here on its own, and only a landmark with a valid quiz
// that the catalog knows gets a row (no dead entries).
// landmarkIds: only these landmarks (an itinerary's stops); left out, every
// quiz in the app (the Itinerary tab). With a list and none of it quizzed,
// it renders nothing.
// Compact: the first PREVIEW rows and "Show all"; a search by name or city
// once there are more than that. A search shows every match.
const PREVIEW = 5;

export default function QuizHub({ landmarkIds = null, className = '' }) {
  const catalogVersion = usePlacePacksVersion();
  // Rebuilt when the ids change or a place pack lands in the catalog.
  const idsKey = landmarkIds ? landmarkIds.join('|') : null;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- catalogVersion: a place pack can add a quizzed landmark to the catalog
  const entries = useMemo(() => quizEntries(idsKey == null ? null : idsKey.split('|')), [idsKey, catalogVersion]);
  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [open, setOpen] = useState(null);
  const returnFocus = useRef(null);
  const headingId = useId();

  if (entries.length === 0) return null;

  const searchable = entries.length > PREVIEW;
  const q = searchable ? foldQuizText(query.trim()) : '';
  const matches = q ? entries.filter((e) => e.text.includes(q)) : entries;
  const shown = q || showAll ? matches : matches.slice(0, PREVIEW);

  const openQuiz = (e, entry) => {
    returnFocus.current = e.currentTarget;
    setOpen(entry);
  };
  const close = () => {
    setOpen(null);
    returnFocus.current?.focus?.();
  };

  return (
    <section className={`quiz-hub ${className}`.trim()} aria-labelledby={headingId}>
      <h2 id={headingId} className="quiz-hub-title">
        Test your knowledge
      </h2>
      <p className="quiz-hub-sub">Prepare for your journey</p>
      {searchable && (
        <input
          type="search"
          className="quiz-hub-search"
          aria-label="Search quizzes"
          placeholder="Search by landmark or city"
          autoComplete="off"
          enterKeyHint="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      {q && matches.length === 0 && <p className="quiz-hub-empty">No quiz matches “{query.trim()}”.</p>}
      {shown.length > 0 && (
        <ul className="quiz-hub-list" role="list">
          {shown.map((entry) => (
            <li key={entry.id}>
              <button type="button" className="quiz-hub-row" aria-haspopup="dialog" onClick={(e) => openQuiz(e, entry)}>
                <LandmarkThumb landmark={entry.landmark} size={44} />
                <span className="quiz-hub-text">
                  <span className="quiz-hub-name">{entry.landmark.name}</span>
                  {entry.where && <span className="quiz-hub-where">{entry.where}</span>}
                </span>
                <svg className="quiz-hub-chevron" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                  <path d="m9 6 6 6-6 6" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      )}
      {!q && matches.length > PREVIEW && (
        <button type="button" className="quiz-hub-more" aria-expanded={showAll} onClick={() => setShowAll((s) => !s)}>
          {showAll ? 'Show fewer' : `Show all ${matches.length}`}
        </button>
      )}
      {open && <LandmarkQuiz landmark={open.landmark} regionId={open.regionId} onClose={close} />}
    </section>
  );
}
