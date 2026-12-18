import { useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { goBack } from '../lib/goBack';
import { canPlayCityTrivia, loadCityTrivia } from '../lib/triviaQuestions';
import { startTriviaRound, submitTriviaAnswer } from '../lib/triviaApi';
import { triviaRoundQuestions, difficultyWord } from '../lib/trivia';
import { closeSoloToday } from '../lib/soloStreaks';
import { useStagedLabel } from '../lib/useStagedLabel';
import { success } from '../lib/haptics';
import { getLandmark } from '../data/regions';
import { safeHref } from '../lib/safeHref';
import CommonsCredit, { commonsCreditFor } from '../components/CommonsCredit';
import LandmarkThumb from '../components/LandmarkThumb';
import './TriviaQuiz.css';

// City trivia (item 21, 2026-12-18; docs/trivia.md): /trivia/:cityId.
// Intro (three rounds of 10, easy to hard), then one question at a time:
// the place's photo, the question and four big answers. A tap sends the
// answer; only the server knows the right one and sends it back once the
// answer is recorded, so nothing shows as right or wrong before it answers.
// Then the right answer is marked, with a fact and its source, and Next.
// After ten, the score, and "That counts toward today's streak" when the
// server says the finished round counted. No points.
// Admin only while CITY_TRIVIA_ON is off (featureFlags.js).

const ORDER = ['easy', 'medium', 'hard'];
const NAMES = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

// "Easy", "Easy to medium": the round's difficulties, easiest first.
function roundDifficulty(questions) {
  const ds = ORDER.filter((w) => (questions || []).some((q) => difficultyWord(q.difficulty) === w));
  if (!ds.length) return '';
  if (ds.length === 1) return NAMES[ds[0]];
  return `${NAMES[ds[0]]} to ${ds[ds.length - 1]}`;
}

const hostOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};

// The question's picture: its own image (a Wikimedia Commons file, credited
// with the (c) badge), else its landmark's photo, else nothing.
function QuestionPhoto({ cityId, question }) {
  // The photo that failed to load, if any (a new question's photo starts fresh).
  const [failedSrc, setFailedSrc] = useState('');
  const landmark = question.landmarkId ? getLandmark(cityId, question.landmarkId) : null;
  const src = typeof question.image === 'string' ? question.image : typeof question.image?.url === 'string' ? question.image.url : '';
  if (src && failedSrc !== src) {
    const credit =
      (question.image && typeof question.image === 'object' && question.image.author ? question.image : null) ||
      question.imageCredit ||
      commonsCreditFor(landmark, src);
    return (
      <div className="tq-photo">
        <img src={src} alt={landmark?.name || ''} onError={() => setFailedSrc(src)} decoding="async" />
        {credit && <CommonsCredit credit={credit} compact className="tq-photo-credit" />}
      </div>
    );
  }
  if (landmark) {
    return (
      <div className="tq-photo tq-photo-thumb">
        <LandmarkThumb landmark={landmark} width="100%" height="100%" creditPlacement="badge-top" />
      </div>
    );
  }
  return null;
}

function OptionMark({ kind }) {
  if (kind === 'right') {
    return (
      <svg className="tq-mark" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg className="tq-mark" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path d="M7 7l10 10M17 7 7 17" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

const CHECKING = [
  [0, 'Checking…'],
  [400, 'Checking your answer…'],
  [2500, 'Almost there…'],
];

export default function TriviaQuiz() {
  const { cityId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, loading: authLoading } = useAuth();
  // undefined while loading, null when the city has no trivia.
  const [city, setCity] = useState(undefined);
  const [loadError, setLoadError] = useState('');
  const [loadTry, setLoadTry] = useState(0);
  // intro | starting | question | summary
  const [phase, setPhase] = useState('intro');
  // { set, roundId, questions, index, results: { qid: result } }
  const [round, setRound] = useState(null);
  const [pending, setPending] = useState(null);
  const [error, setError] = useState('');
  const [startingSet, setStartingSet] = useState(null);
  const headingRef = useRef(null);
  const checking = useStagedLabel(pending !== null, CHECKING);

  useEffect(() => {
    let live = true;
    loadCityTrivia(cityId)
      .then((c) => live && setCity(c))
      .catch(() => live && setLoadError("Couldn't load the questions. Check your connection and try again."));
    return () => {
      live = false;
    };
  }, [cityId, loadTry]);

  // A new question or screen: VoiceOver starts at its heading.
  const focusKey = `${phase}:${round?.roundId || ''}:${round?.index ?? ''}`;
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
    if (typeof window !== 'undefined' && phase !== 'intro') window.scrollTo?.(0, 0);
  }, [focusKey, phase]);

  if (authLoading) return null;
  if (!canPlayCityTrivia(user)) return <Navigate to="/itinerary" replace />;

  const back = () => goBack(navigate, location, '/itinerary');
  const backBar = (
    <button type="button" className="tq-back" onClick={back}>
      {'\u{2190}'} Back
    </button>
  );

  if (loadError) {
    return (
      <div className="tq">
        {backBar}
        <p className="tq-error" role="alert">
          {loadError}
        </p>
        <button type="button" className="tq-btn" onClick={() => {
            setLoadError('');
            setLoadTry((n) => n + 1);
          }}>
          Try again
        </button>
      </div>
    );
  }
  if (city === undefined) return <div className="tq" aria-busy="true" />;
  if (!city || !city.rounds) {
    return (
      <div className="tq">
        {backBar}
        <h1 className="tq-title">No trivia here yet</h1>
        <p className="tq-body">There's no quiz for this city yet.</p>
      </div>
    );
  }

  const start = async (set) => {
    setError('');
    setStartingSet(set);
    setPhase('starting');
    try {
      const r = await startTriviaRound(city.cityId, set);
      const byId = new Map(city.questions.map((q) => [q.id, q]));
      const questions = r.qids.map((id) => byId.get(id));
      if (questions.some((q) => !q)) throw Object.assign(new Error('stale'), { userMessage: 'This quiz was updated. Close the app and open it again to get the new questions.' });
      setRound({ set, roundId: r.roundId, questions, index: 0, results: {} });
      setPhase('question');
    } catch (e) {
      setError(e.userMessage || "Couldn't start the round. Try again.");
      setPhase('intro');
    } finally {
      setStartingSet(null);
    }
  };

  const question = round?.questions[round.index];
  const result = question ? round.results[question.id] : null;
  const last = round ? Object.values(round.results).find((r) => r.complete) : null;

  const answer = async (choice) => {
    if (!question || result || pending !== null) return;
    setError('');
    setPending(choice);
    try {
      const r = await submitTriviaAnswer({ cityId: city.cityId, roundId: round.roundId, qid: question.id, choice });
      setRound((cur) => (cur && cur.roundId === round.roundId ? { ...cur, results: { ...cur.results, [question.id]: r } } : cur));
      if (r.correct) success();
      // A finished round counted toward today: close the day like a check-in does.
      if (r.complete && r.streakCounted && !r.guest) closeSoloToday().catch(() => {});
    } catch (e) {
      setError(e.userMessage || "Couldn't check your answer. Try again.");
      if (e.reason === 'already' || e.reason === 'no-round') setRound((cur) => (cur ? { ...cur, stuck: true } : cur));
    } finally {
      setPending(null);
    }
  };

  const next = () => {
    setError('');
    if (last || round.index >= round.questions.length - 1) {
      setPhase('summary');
      return;
    }
    setRound((cur) => ({ ...cur, index: cur.index + 1, stuck: false }));
  };

  if (phase === 'question' && question) {
    const total = round.questions.length;
    const right = result ? result.correctIndex : null;
    return (
      <div className="tq">
        {backBar}
        <p className="tq-label">
          Round {round.set} · Question {round.index + 1} of {total}
        </p>
        <div className="tq-progress" role="progressbar" aria-label="Round progress" aria-valuemin={0} aria-valuemax={total} aria-valuenow={round.index + (result ? 1 : 0)}>
          <span style={{ transform: `scaleX(${(round.index + (result ? 1 : 0)) / total})` }} />
        </div>
        <QuestionPhoto cityId={city.cityId} question={question} />
        <h1 className="tq-question" ref={headingRef} tabIndex={-1}>
          {question.question}
        </h1>
        <div className="tq-options" role="group" aria-label="Answers">
          {question.options.map((opt, i) => {
            const isRight = result && i === right;
            const isWrongPick = result && i === result.choice && !result.correct;
            const busy = pending === i;
            return (
              <button
                key={i}
                type="button"
                className={`tq-option${isRight ? ' is-right' : ''}${isWrongPick ? ' is-wrong' : ''}${busy ? ' is-busy' : ''}`}
                disabled={!!result || pending !== null || round.stuck}
                aria-busy={busy || undefined}
                onClick={() => answer(i)}
              >
                <span className="tq-option-text">{opt}</span>
                {busy && <span className="tq-option-tag">{checking}</span>}
                {isRight && (
                  <span className="tq-option-tag">
                    <OptionMark kind="right" />
                    {result.choice === i ? 'Your answer, right' : 'Right answer'}
                  </span>
                )}
                {isWrongPick && (
                  <span className="tq-option-tag">
                    <OptionMark kind="wrong" />
                    Your answer
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div aria-live="polite">
          {result && (
            <div className="tq-result">
              <p className="tq-verdict">{result.correct ? 'Right.' : `Not quite. It's ${question.options[right]}.`}</p>
              {result.fact && <p className="tq-body">{result.fact}</p>}
              {result.source?.url && (
                <a className="tq-source" href={safeHref(result.source.url)} target="_blank" rel="noopener noreferrer">
                  Source: {result.source.title || hostOf(result.source.url)}
                </a>
              )}
            </div>
          )}
          {error && (
            <p className="tq-error" role="alert">
              {error}
            </p>
          )}
        </div>
        {(result || round.stuck) && (
          <button type="button" className="tq-btn tq-btn-primary" onClick={next}>
            {last || round.index >= total - 1 ? 'See your score' : 'Next'}
          </button>
        )}
      </div>
    );
  }

  if (phase === 'summary' && round) {
    const score = last?.score ?? Object.values(round.results).filter((r) => r.correct).length;
    const total = round.questions.length;
    const hasNext = round.set < city.rounds;
    return (
      <div className="tq">
        {backBar}
        <p className="tq-label">
          Round {round.set} of {city.rounds}
        </p>
        <h1 className="tq-title" ref={headingRef} tabIndex={-1}>
          {score} of {total}
        </h1>
        <p className="tq-body">
          You got {score} of {total} right.
        </p>
        {last?.streakCounted && !last.guest && <p className="tq-streak">That counts toward today's streak.</p>}
        {last?.streakCounted && last.guest && <p className="tq-body">Sign up and today's quiz counts toward your streak.</p>}
        <div className="tq-actions">
          {hasNext ? (
            <button type="button" className="tq-btn tq-btn-primary" onClick={() => start(round.set + 1)}>
              Play round {round.set + 1}
            </button>
          ) : (
            <button type="button" className="tq-btn tq-btn-primary" onClick={back}>
              Done
            </button>
          )}
          <button type="button" className="tq-btn" onClick={() => setPhase('intro')}>
            All rounds
          </button>
        </div>
      </div>
    );
  }

  // Intro (and the moment a round is starting).
  const sets = Array.from({ length: city.rounds }, (_, i) => i + 1);
  return (
    <div className="tq">
      {backBar}
      <p className="tq-label">Trivia</p>
      <h1 className="tq-title" ref={headingRef} tabIndex={-1}>
        {city.cityName} trivia
      </h1>
      <p className="tq-body">
        {city.rounds === 1 ? 'One round' : `${city.rounds === 3 ? 'Three' : city.rounds} rounds`} of 10 questions, easy to hard. After each
        answer you'll see the right one and a fact with its source. Finish a round and it counts toward today's streak.
      </p>
      {error && (
        <p className="tq-error" role="alert">
          {error}
        </p>
      )}
      <div className="tq-actions">
        {sets.map((set) => {
          const diff = roundDifficulty(triviaRoundQuestions(city.questions, set));
          return (
            <button
              key={set}
              type="button"
              className={`tq-btn${set === 1 ? ' tq-btn-primary' : ''}`}
              disabled={phase === 'starting'}
              aria-busy={startingSet === set || undefined}
              onClick={() => start(set)}
            >
              {startingSet === set ? 'Starting…' : `Play round ${set}${diff ? ` · ${diff}` : ''}`}
            </button>
          );
        })}
      </div>
    </div>
  );
}
