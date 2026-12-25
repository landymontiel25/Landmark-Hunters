import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../lib/AuthContext';
import { getTriviaQuiz } from '../data/landmarkQuiz/index.js';
import { LANDMARK_QUIZ_PAID_RUNS, scoreAnswers, TRIVIA_MAX_POINTS, TRIVIA_POINTS } from '../lib/landmarkQuizScoring.js';
import { fetchLandmarkQuizBest, submitLandmarkQuiz } from '../lib/landmarkQuizApi.js';
import { APP_CHECK_FAILED } from '../lib/friendlyError';
import { useMyPoints } from '../lib/useMyPoints';
import { photoFromPlace } from '../lib/photoFrom';
import LandmarkThumb from './LandmarkThumb';
import QuizAskMapr from './QuizAskMapr';
import QuizPointsCircle from './QuizPointsCircle';
import QuizStandings from './QuizStandings';
import './LandmarkQuiz.css';

// The place's catalog photo over each question (owner, 2026-12-24): the same
// LandmarkThumb the Landmarks tab card shows, only when the place (or the
// lift it borrows from) has a stored photo, so a place with none shows
// nothing there, never a blank box.
function hasStoredPhoto(landmark) {
  const source = photoFromPlace(landmark) || landmark;
  return (source?.images || []).some(Boolean);
}

// Shared with the city quiz screen (src/screens/TriviaQuiz.jsx; owner,
// 2026-12-25), which reuses this layout.
export function CheckIcon({ size = 20 }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
      <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function CrossIcon({ size = 20 }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
      <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

// The Landmark Hunters logo, centered at the top of every question and the
// summary (owner, 2026-12-24): the same wordmark files the onboarding logo
// shows (public/brand/landmark-hunters-logo.png and its dark twin, pinned in
// onboardingLogo.test.js). The light file has a white background and the
// dark one a black background, matching the page in each theme, and the
// theme on <html data-theme> picks one, so it switches live. Hidden from
// VoiceOver, so it isn't read out on every question.
const LOGO_SRC = '/brand/landmark-hunters-logo.png';
const LOGO_DARK_SRC = '/brand/landmark-hunters-logo-dark.png';

export function QuizLogo() {
  return (
    <span className="lq-logo" aria-hidden="true">
      <img className="lq-logo-mark lq-logo-light" src={LOGO_SRC} alt="Landmark Hunters" width="272" height="90" decoding="async" />
      <img className="lq-logo-mark lq-logo-dark" src={LOGO_DARK_SRC} alt="" width="272" height="90" decoding="async" />
    </span>
  );
}

// "Total points this week: 1,234" under the score, the header chip's live
// number (useMyPoints). Shared with the city quiz (TriviaQuiz.jsx). The
// dl/dt/dd keep the summary's old hooks; the colon is drawn by the CSS.
export function TotalPoints({ points, periodLabel }) {
  let text = '...';
  if (typeof points === 'number') text = points.toLocaleString('en-US');
  else if (points === 'error') text = 'Not available';
  return (
    <dl className="lq-stats lq-total">
      <div className="lq-stat">
        <dt>Total points this {periodLabel.toLowerCase()}</dt>
        <dd className={points == null ? 'is-loading' : undefined}>{text}</dd>
      </div>
    </dl>
  );
}

// Paid runs left only ever go down, so a late read never raises the count.
const lowerTo = (n) => (cur) => (cur == null ? n : Math.min(cur, n));

// What Tab can land on inside the dialog, in order.
const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])';

// A landmark's ten-question quiz, full screen. Grading is local and instant
// (the answers ship with the quiz data): a tap turns the answer green or
// red at once and locks the question, and Next (it shows only once you've
// answered) brings the next one; no timer moves you on (owner, 2026-12-24).
// No network and no spinner between questions. Next on the tenth ("See
// results") shows the summary at once and sends the run to the server in
// the background, which re-grades it and pays your first 3 completions
// their score, then 0; the first question says beforehand whether this run
// will pay (owner, 2026-12-25).
// The summary then shows what the server credited in a big circle
// (QuizPointsCircle, owner 2026-12-25) and "Total points" from useMyPoints, the same live number as the header's
// trophy chip, so the two always match (owner, 2026-12-24).
// `resume` (QuizResumeHost.jsx, src/lib/quizResume.js) reopens it on the
// question you left for Ask Mapr, with your answer still shown; without it
// the quiz opens on question 1 as always.
export default function LandmarkQuiz({ landmark, regionId, onClose, resume = null }) {
  const { user, isGuest, firebaseEnabled } = useAuth();
  const questions = getTriviaQuiz(landmark.id);
  const canEarn = !!user && !isGuest && firebaseEnabled !== false;

  const [index, setIndex] = useState(() => resume?.index ?? 0);
  const [answers, setAnswers] = useState(() => resume?.answers ?? []);
  // The answer tapped on the current question, shown until Next.
  const [picked, setPicked] = useState(() => resume?.picked ?? null);
  const [done, setDone] = useState(false);
  // idle | saving | saved | error | signedOut
  const [save, setSave] = useState('idle');
  // What the error line says: the security check's own words when App
  // Check failed (never "Sign in"), else null for "Couldn't save your score."
  const [saveError, setSaveError] = useState(null);
  const [result, setResult] = useState(null);
  const [best, setBest] = useState(() => resume?.best ?? null);
  // Paid completions left on this quiz (0-3), from your record and then the
  // server's answer to each run; null until known (owner, 2026-12-25).
  const [paidLeft, setPaidLeft] = useState(() => resume?.paidLeft ?? null);
  // Total points: the header chip's live number (null while loading, 'error').
  const { points: totalPoints, periodLabel, period: pointsPeriod } = useMyPoints();

  const dialogRef = useRef(null);
  const promptRef = useRef(null);
  const summaryTitleRef = useRef(null);
  const nextRef = useRef(null);
  // What choose() and next() read. The state above only draws the screen: a
  // tap that lands after Next but before React draws the next question
  // would otherwise see the old question and answers.
  const indexRef = useRef(resume?.index ?? 0);
  const answersRef = useRef(resume?.answers ?? []);
  const doneRef = useRef(false);
  // Taps are ignored from a tap until the next question is on screen (the
  // effect on [index, done] lets go once React has drawn it).
  // A resumed question was already answered, so it starts locked.
  const lockedRef = useRef(resume?.picked != null);
  // Next counts once per question: a double tap never skips one.
  const advancedRef = useRef(false);
  // A run is sent once on its own; only Try again sends it again.
  const submittedRef = useRef(false);
  // Each run's save answers only its own run (Play again starts a new one).
  const runRef = useRef(0);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    dialogRef.current?.focus();
    let live = true;
    // Never blocks the quiz: the best score and paid runs left fill in
    // when they land.
    if (canEarn) {
      fetchLandmarkQuizBest(landmark.id).then((rec) => {
        if (!live || !rec) return;
        const b = rec.best;
        if (typeof b === 'number') setBest((cur) => (cur == null ? b : Math.max(cur, b)));
        if (typeof rec.paidRunsLeft === 'number') setPaidLeft(lowerTo(rec.paidRunsLeft));
      });
    }
    return () => {
      live = false;
    };
    // Once per open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The new question (or the summary) is on screen: taps count again, and
  // focus moves to its heading, since the answer buttons it was on are gone.
  // A question resumed with its answer shown stays locked (picked is only
  // set then; a new question always arrives with none).
  useEffect(() => {
    lockedRef.current = picked !== null && !done;
    advancedRef.current = false;
    if (done) summaryTitleRef.current?.focus();
    else if (index > 0) promptRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- picked is read, not watched
  }, [index, done]);

  const submit = useCallback(
    (runAnswers) => {
      if (!canEarn) {
        setSave('signedOut');
        return;
      }
      const run = runRef.current;
      setSave('saving');
      submitLandmarkQuiz({ regionId, landmarkId: landmark.id, answers: runAnswers, period: pointsPeriod }).then(
        (res) => {
          if (typeof res?.best === 'number') setBest((cur) => (cur == null ? res.best : Math.max(cur, res.best)));
          if (typeof res?.paidRunsLeft === 'number') setPaidLeft(lowerTo(res.paidRunsLeft));
          if (run !== runRef.current) return;
          setResult(res);
          setSave('saved');
        },
        (err) => {
          if (run !== runRef.current) return;
          setSaveError(err?.code === APP_CHECK_FAILED ? err.userMessage : null);
          setSave('error');
        }
      );
    },
    [canEarn, regionId, landmark.id, pointsPeriod]
  );

  const choose = (choiceIndex) => {
    if (lockedRef.current || doneRef.current) return;
    lockedRef.current = true;
    const at = indexRef.current;
    const picks = [...answersRef.current];
    picks[at] = choiceIndex;
    answersRef.current = picks;
    setAnswers(picks);
    setPicked(choiceIndex);
  };

  // Focus goes to Next once it's on screen, since the answer just tapped is
  // now locked.
  useEffect(() => {
    if (picked !== null) nextRef.current?.focus();
  }, [picked]);

  const next = () => {
    if (!lockedRef.current || advancedRef.current || doneRef.current) return;
    advancedRef.current = true;
    const at = indexRef.current;
    setPicked(null);
    if (at + 1 >= questions.length) {
      doneRef.current = true;
      setDone(true);
      if (!submittedRef.current) {
        submittedRef.current = true;
        submit(answersRef.current);
      }
    } else {
      indexRef.current = at + 1;
      setIndex(at + 1);
    }
  };

  const playAgain = () => {
    runRef.current += 1;
    indexRef.current = 0;
    answersRef.current = [];
    doneRef.current = false;
    submittedRef.current = false;
    setIndex(0);
    setAnswers([]);
    setPicked(null);
    setDone(false);
    setSave('idle');
    setResult(null);
    dialogRef.current?.focus();
  };

  if (!questions) return null;

  // A click inside this portal still bubbles through React to whatever
  // holds the button (a list card opens its page on click), so it stops here.
  const stop = (e) => e.stopPropagation();

  // Escape closes, and Tab stays inside the dialog (it wraps at either end).
  // Handled here, not on document: stopping the key here keeps it from
  // reaching a document listener at all.
  const onKeyDown = (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      closeRef.current?.();
      return;
    }
    if (e.key !== 'Tab' || !dialogRef.current) return;
    const items = [...dialogRef.current.querySelectorAll(FOCUSABLE)];
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === dialogRef.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || active === dialogRef.current)) {
      e.preventDefault();
      first.focus();
    }
  };

  const total = questions.length;
  const runningPoints = answers.reduce((sum, a, i) => sum + (a === questions[i]?.answerIndex ? TRIVIA_POINTS[i] : 0), 0);

  let body;
  if (!done) {
    const q = questions[index];
    const answered = picked !== null;
    const right = answered && picked === q.answerIndex;
    const last = index + 1 >= total;
    body = (
      <div key={index} className="lq-question">
        {hasStoredPhoto(landmark) && (
          <div className="lq-photo">
            <LandmarkThumb landmark={landmark} width="100%" height="100%" creditPlacement="badge-top" priority />
          </div>
        )}
        <h2 ref={promptRef} tabIndex={-1} className="lq-prompt">
          {q.prompt}
        </h2>
        {/* Answers and Next sit at the bottom, in thumb reach; the photo
            above takes the spare height (owner, 2026-12-24). */}
        <div className="lq-answer-area">
          <div className="lq-choices">
            {q.choices.map((choice, i) => {
              let state = '';
              if (answered && i === picked) state = right ? 'is-right' : 'is-wrong';
              else if (answered && i === q.answerIndex) state = 'is-answer';
              return (
                <button
                  key={i}
                  type="button"
                  className={`lq-choice ${state}`}
                  aria-disabled={answered || undefined}
                  // Click, not pointerdown: a scroll that starts on an answer
                  // mustn't pick it. Click still fires the moment a tap lifts,
                  // and :active shows the press until then.
                  onClick={() => choose(i)}
                >
                  <span className="lq-choice-text">{choice}</span>
                  {state && <span className="lq-choice-icon">{state === 'is-wrong' ? <CrossIcon /> : <CheckIcon />}</span>}
                </button>
              );
            })}
          </div>
          {/* Ask Mapr about the place, only once answered (owner,
              2026-12-25). */}
          <QuizAskMapr
            landmark={landmark}
            regionId={regionId}
            answered={answered}
            snapshot={() => ({ kind: 'landmark', regionId, landmarkId: landmark.id, index: indexRef.current, answers: answersRef.current, picked, paidLeft, best })}
          />
          {/* Next's room is kept before an answer, so nothing jumps when it
              shows (owner, 2026-12-24). */}
          <div className="lq-next-slot">
            {answered && (
              <button ref={nextRef} type="button" className="lq-btn lq-btn-primary lq-next" onClick={next}>
                {last ? 'See results' : 'Next'}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  } else {
    const { score, results } = scoreAnswers(questions, answers);
    // The best we know: the saved best, raised by this run once it's saved.
    // Until a best is known (still loading, or a first run that couldn't
    // save) it says nothing, or that this run isn't saved yet.
    let bestLine = null;
    if (canEarn) {
      const known = save === 'saved' ? Math.max(best ?? 0, result?.best ?? 0, score) : best;
      if (known != null) bestLine = `Best score: ${known}`;
      else if (save === 'error') bestLine = 'Best score: not saved yet';
    }
    // The points circle shows the server's delta for this run, never worked
    // out here (QuizPointsCircle; owner, 2026-12-25); Total points is
    // useMyPoints, live, like the header chip.
    let pointsLine = null;
    let totalLine = null;
    if (save === 'saving') pointsLine = <QuizPointsCircle points={null} />;
    else if (save === 'signedOut') pointsLine = <p className="lq-points-line">Sign in to earn points</p>;
    else if (save === 'saved' && result) {
      const delta = typeof result.delta === 'number' && result.delta > 0 ? result.delta : 0;
      // A paid run that scored 0 says only that; after the paid runs, why.
      const zeroNote =
        result.paidRunsLeft === 0
          ? `No points this time. You've earned points on this quiz ${LANDMARK_QUIZ_PAID_RUNS} times.`
          : 'No points this time.';
      pointsLine = <QuizPointsCircle points={delta} zeroNote={zeroNote} />;
      totalLine = <TotalPoints points={totalPoints} periodLabel={periodLabel} />;
    } else if (save === 'error') {
      pointsLine = (
        <div className="lq-points-line lq-save-error">
          <p>{saveError || "Couldn't save your score."}</p>
          <button type="button" className="lq-btn" onClick={() => submit(answers)}>
            Try again
          </button>
        </div>
      );
    }
    const hasCircle = save === 'saving' || (save === 'saved' && !!result);
    body = (
      <div className="lq-summary">
        {/* The points circle leads, then the score, total and best, then
            the buttons, all on the first screen (owner, 2026-12-25). */}
        <div className={`lq-result${hasCircle ? ' has-circle' : ''}`}>
          <div aria-live="polite">{pointsLine}</div>
          <h2 ref={summaryTitleRef} tabIndex={-1} className="lq-score">
            You scored {score} of {TRIVIA_MAX_POINTS}
          </h2>
          {totalLine}
          {bestLine && <p className="lq-best">{bestLine}</p>}
        </div>
        {save === 'saved' && <QuizStandings standings={result?.standings} onLeave={() => onClose?.()} />}
        {/* Play again and Close under the score, on the first screen,
            above the long review list (owner, 2026-12-24). */}
        <div className="lq-actions">
          <button type="button" className="lq-btn lq-btn-primary" onClick={playAgain}>
            Play again
          </button>
          <button type="button" className="lq-btn" onClick={() => onClose?.()}>
            Close
          </button>
        </div>
        <ol className="lq-review">
          {questions.map((q, i) => {
            const r = results[i];
            return (
              <li key={i} className={`lq-review-row ${r.correct ? 'is-right' : 'is-wrong'}`}>
                <span className="lq-review-icon">
                  {r.correct ? <CheckIcon /> : <CrossIcon />}
                  <span className="lq-sr">{r.correct ? 'Right' : 'Wrong'}</span>
                </span>
                <div className="lq-review-text">
                  <p className="lq-review-prompt">{q.prompt}</p>
                  <p className="lq-review-answer">Answer: {q.choices[q.answerIndex]}</p>
                  {!r.correct && r.chosenIndex != null && <p className="lq-review-answer">You picked: {q.choices[r.chosenIndex]}</p>}
                  {q.explanation && <p className="lq-review-why">{q.explanation}</p>}
                  {q.source && (
                    <a className="lq-review-source" href={q.source} target="_blank" rel="noopener noreferrer">
                      Source
                    </a>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    );
  }

  // Before question 1, whether this run will earn points (owner,
  // 2026-12-25). Nothing while your record is still loading.
  let earnLine = null;
  if (!done && index === 0) {
    if (!canEarn) earnLine = 'Sign in to earn points';
    else if (paidLeft === 0) earnLine = `You've earned points on this quiz ${LANDMARK_QUIZ_PAID_RUNS} times. This run won't earn points.`;
    else if (paidLeft != null) earnLine = `Earns points (${paidLeft} of ${LANDMARK_QUIZ_PAID_RUNS} left)`;
  }

  const feedback = picked === null || done ? '' : picked === questions[index].answerIndex ? 'Correct' : 'Wrong';

  return createPortal(
    <div
      ref={dialogRef}
      className="lq"
      role="dialog"
      aria-modal="true"
      aria-label={`${landmark.name} trivia`}
      tabIndex={-1}
      onClick={stop}
      onPointerDown={stop}
      onKeyDown={onKeyDown}
    >
      {/* Close on the left, the logo centered, your points on the right;
          the place and the question count on the line below, then the
          progress bar (owner, 2026-12-24). */}
      <div className="lq-head">
        <button type="button" className="lq-close" aria-label="Close trivia" onClick={() => onClose?.()}>
          <CrossIcon size={22} />
        </button>
        <QuizLogo />
        {done ? <span className="lq-pts" /> : <p className="lq-pts">{runningPoints} pts</p>}
      </div>
      <div className="lq-meta">
        <p className="lq-name">{landmark.name}</p>
        {!done && (
          <p className="lq-count">
            Question {index + 1} of {total}
          </p>
        )}
      </div>
      {earnLine && <p className={`lq-earn${paidLeft === 0 && canEarn ? ' is-unpaid' : ''}`}>{earnLine}</p>}
      <div className="lq-progress" aria-hidden="true">
        <div className="lq-progress-fill" style={{ transform: `scaleX(${done ? 1 : (index + (picked !== null ? 1 : 0)) / total})` }} />
      </div>
      <p className="lq-sr" aria-live="assertive">
        {feedback}
      </p>
      <div className="lq-body">{body}</div>
    </div>,
    document.body
  );
}
