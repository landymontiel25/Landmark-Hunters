import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { goBack } from '../lib/goBack';
import { canPlayCityTrivia, loadCityTrivia } from '../lib/triviaQuestions';
import { fetchTriviaProgress, refreshTriviaStandings, startTriviaRound, submitTriviaAnswer } from '../lib/triviaApi';
import { APP_CHECK_FAILED } from '../lib/friendlyError';
import { TRIVIA_MAX_POINTS } from '../lib/landmarkQuizScoring';
import { closeSoloToday } from '../lib/soloStreaks';
import { useMyPoints } from '../lib/useMyPoints';
import { useStagedLabel } from '../lib/useStagedLabel';
import { success } from '../lib/haptics';
import { getLandmark } from '../data/regions';
import { safeHref } from '../lib/safeHref';
import { clearQuizResume, peekQuizResume, pruneQuizResume } from '../lib/quizResume';
import LandmarkThumb from '../components/LandmarkThumb';
import QuizAskMapr from '../components/QuizAskMapr';
import { CheckIcon, CrossIcon, QuizLogo, TotalPoints } from '../components/LandmarkQuiz';
import QuizPointsCircle from '../components/QuizPointsCircle';
import QuizStandings from '../components/QuizStandings';
import '../components/LandmarkQuiz.css';
import './TriviaQuiz.css';

// City quizzes (item 21, 2026-12-18; slots, owner 2026-12-25; docs/trivia.md):
// /trivia/:cityId, or /trivia/:cityId?slot=n to open "Quiz n" directly.
//
// One regular quiz per city, no Easy or Hard: the bank splits into slots of
// ten, "Quiz 1" ... "Quiz 10" (never an empty one). The picker lists each
// slot as completed (with its best score) or new; pick any one, and after it
// keep going to the next new one. Progress is the server's record
// (trivia_progress, read-own), filled in as soon as it lands.
//
// A question reuses the landmark quiz's layout (LandmarkQuiz.jsx, its CSS
// and its logo, check and cross): the logo centered at the top, the
// question's landmark photo, the question, four answers. A tap sends the
// answer; only the server knows the right one, so nothing turns green or red
// until it answers. Then green for right, red for a wrong pick (the right
// one outlined), the fact and its source, and Next, which advances exactly
// one question. Nothing ever moves on by itself.
//
// Points (server-judged, best score only per slot, up to 100): the answer
// that completes a slot returns what it paid ({ delta, best }); the end
// screen shows it in a big circle (QuizPointsCircle, owner 2026-12-25), and "Total points" is useMyPoints, the
// same live number as the header's trophy chip (so the two always match,
// streak day included), like LandmarkQuiz. Guests play but don't earn.
// On for everyone; admin only if CITY_TRIVIA_ON is off (featureFlags.js).
//
// Ask Mapr (owner, 2026-12-25): once a question is answered, "Ask Mapr about
// {place}" opens Mapr with that question's landmark. Mapr is another route,
// so this screen goes away; the round is kept (src/lib/quizResume.js) and
// coming back (Back or a swipe, the same history entry) within 30 minutes
// puts it back on that
// question with the answer shown, and Next moves on one. The round id is
// still good then (rounds don't expire on the server), so the rest count.

const hostOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};

// The question's photo, always its landmark's catalog photo (LandmarkThumb);
// the question's own `image` leads only when it is one of that landmark's
// catalog images (owner, 2026-12-25). No landmark in the catalog: no photo.
function QuestionPhoto({ cityId, question }) {
  const landmark = question.landmarkId ? getLandmark(cityId, question.landmarkId) : null;
  if (!landmark) return null;
  const own = typeof question.image === 'string' ? question.image : question.image?.url;
  const images = landmark.images || [];
  const shown = own && images.includes(own) ? { ...landmark, images: [own, ...images.filter((i) => i !== own)] } : landmark;
  return (
    <div className="lq-photo tq-photo">
      <LandmarkThumb landmark={shown} width="100%" height="100%" creditPlacement="badge-top" priority />
    </div>
  );
}

const CHECKING = [
  [0, 'Checking…'],
  [400, 'Checking your answer…'],
  [2500, 'Almost there…'],
];

// The first slot after `from` with no completion, wrapping round; 0 when
// every slot is done.
function nextNewSlot(count, progress, from = 0) {
  for (let k = 1; k <= count; k++) {
    const n = ((from + k - 1) % count) + 1;
    if (!(progress?.[n]?.completions > 0)) return n;
  }
  return 0;
}

// The screen is full screen with its own header (close, logo, points), so it
// renders onto document.body like the landmark quiz (LandmarkQuiz.jsx) and
// the app's header, tab bar and where-am-i row step aside (trivia-open,
// TriviaQuiz.css). Drawn inside <main className="app-main">, the .lq page was
// trapped in main's stacking context (its page-in opacity animation and the
// focus stage's scale, theme.css and motion-focus.css), so the sticky app
// header painted over the quiz with a Sign in chip that taps never reached.
export default function TriviaQuiz() {
  useEffect(() => {
    document.body.classList.add('trivia-open');
    return () => document.body.classList.remove('trivia-open');
  }, []);
  return createPortal(<TriviaQuizScreen />, document.body);
}

function TriviaQuizScreen() {
  const { cityId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, isGuest, loading: authLoading } = useAuth();
  // undefined while loading, null when the city has no trivia.
  const [city, setCity] = useState(undefined);
  const [loadError, setLoadError] = useState('');
  const [loadTry, setLoadTry] = useState(0);
  // { "<n>": { best, completions } } from the server; null until it lands.
  const [progress, setProgress] = useState(null);
  // picker | starting | question | summary
  const [phase, setPhase] = useState('picker');
  // { set, roundId, questions, index, results: { qid: result } }
  const [round, setRound] = useState(null);
  const [pending, setPending] = useState(null);
  const [error, setError] = useState('');
  // When the security check failed (App Check, never a sign-in): what Try
  // again repeats, { set } for a start or { choice } for an answer.
  const [retry, setRetry] = useState(null);
  const [startingSet, setStartingSet] = useState(null);
  // Which standings a finished round shows once its streak day settles:
  // { roundId, state, standings, streakPoints }, state 'waiting' (the
  // streak day call is out), 'loading' (it paid; the recount is out),
  // 'done' (the recount), 'first' (it paid nothing: the completing
  // answer's own) or 'failed'. Only 'done' and 'first' show anything: the
  // first standings could contradict the Total points line once the
  // streak day pays.
  const [standingsAfter, setStandingsAfter] = useState(null);
  // Total points: the header chip's live number (null while loading, 'error').
  const { points: totalPoints, periodLabel, period: pointsPeriod } = useMyPoints();
  const headingRef = useRef(null);
  const nextRef = useRef(null);
  // Next counts once per question: a double tap never skips one.
  const advancedRef = useRef(false);
  const autoStartedRef = useRef(false);
  // A round left for Ask Mapr, to put back once the city lands (read once;
  // taken out of storage after the first draw).
  const [resume] = useState(() => peekQuizResume({ kind: 'city', path: `${location.pathname}${location.search}`, key: location.key }));
  const resumeUsedRef = useRef(false);
  useEffect(() => {
    if (resume) clearQuizResume();
    else pruneQuizResume();
  }, [resume]);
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

  useEffect(() => {
    let live = true;
    fetchTriviaProgress(cityId).then((p) => {
      // A slot finished before the read landed keeps what it just learned.
      if (live && p) setProgress((cur) => ({ ...p, ...(cur || {}) }));
    });
    return () => {
      live = false;
    };
  }, [cityId, user?.uid]);

  // A new question or screen: VoiceOver starts at its heading, and Next can
  // count again.
  const focusKey = `${phase}:${round?.roundId || ''}:${round?.index ?? ''}`;
  useEffect(() => {
    advancedRef.current = false;
    headingRef.current?.focus({ preventScroll: true });
  }, [focusKey]);

  const slotParam = Number(params.get('slot'));

  // A finished round left for Ask Mapr brings back its standings state. A
  // settled one comes back as it was; a recount that was still out ('loading':
  // the streak day paid) is asked again; a streak day call that was still out
  // ('waiting') can't be known any more, so no standings show rather than a
  // guess, like a failed one.
  function restoreStandingsAfter(saved, roundId) {
    if (!saved || saved.roundId !== roundId) return;
    if (saved.state === 'waiting') {
      setStandingsAfter({ roundId, state: 'failed', standings: null, streakPoints: 0 });
      return;
    }
    setStandingsAfter(saved);
    if (saved.state !== 'loading') return;
    const settle = (state, standings = null) => setStandingsAfter({ roundId, state, standings, streakPoints: saved.streakPoints });
    refreshTriviaStandings(roundId).then(
      (standings) => settle(standings ? 'done' : 'failed', standings),
      () => settle('failed')
    );
  }

  // ?slot=n opens that quiz straight away, once; a round left for Ask Mapr
  // comes back instead, on its question.
  useEffect(() => {
    if (autoStartedRef.current || !city?.rounds || phase !== 'picker') return;
    if (resume && !resumeUsedRef.current) {
      resumeUsedRef.current = true;
      const byId = new Map(city.questions.map((q) => [q.id, q]));
      const questions = (resume.qids || []).map((id) => byId.get(id));
      const at = resume.index;
      if (resume.cityId === city.cityId && resume.roundId && questions.length && questions.every(Boolean) && Number.isInteger(at) && at >= 0 && at < questions.length) {
        autoStartedRef.current = true;
        setRound({ set: resume.set, roundId: resume.roundId, questions, index: at, results: resume.results || {} });
        restoreStandingsAfter(resume.standingsAfter, resume.roundId);
        setPhase('question');
        return;
      }
    }
    if (!Number.isInteger(slotParam) || slotParam < 1 || slotParam > city.rounds) return;
    autoStartedRef.current = true;
    start(slotParam);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the city lands
  }, [city]);

  const question = round?.questions[round.index];
  const result = question ? round.results[question.id] : null;

  // Focus moves to Next once it shows, since the answers are locked.
  useEffect(() => {
    if (result) nextRef.current?.focus();
  }, [result]);

  if (authLoading) return null;
  if (!canPlayCityTrivia(user)) return <Navigate to="/itinerary" replace />;

  const back = () => goBack(navigate, location, '/itinerary');
  const head = (right = null) => (
    <div className="lq-head">
      <button type="button" className="lq-close" aria-label="Close quiz" onClick={back}>
        <CrossIcon size={22} />
      </button>
      <QuizLogo />
      {right || <span className="lq-pts" />}
    </div>
  );

  if (loadError) {
    return (
      <div className="lq tq">
        {head()}
        <div className="lq-body">
          <p className="tq-error" role="alert">
            {loadError}
          </p>
          <button
            type="button"
            className="lq-btn"
            onClick={() => {
              setLoadError('');
              setLoadTry((n) => n + 1);
            }}
          >
            Try again
          </button>
        </div>
      </div>
    );
  }
  if (city === undefined) return <div className="lq tq" aria-busy="true" />;
  if (!city || !city.rounds) {
    return (
      <div className="lq tq">
        {head()}
        <div className="lq-body">
          <h1 className="tq-title">No quiz here yet</h1>
          <p className="tq-body">There's no quiz for this city yet.</p>
        </div>
      </div>
    );
  }

  const slots = city.rounds;
  const canEarn = !!user && !isGuest;

  async function start(set) {
    setError('');
    setRetry(null);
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
      setError(e.userMessage || "Couldn't start the quiz. Try again.");
      setRetry(e.code === APP_CHECK_FAILED ? { set } : null);
      setPhase('picker');
    } finally {
      setStartingSet(null);
    }
  }

  const last = round ? Object.values(round.results).find((r) => r.complete) : null;

  const answer = async (choice) => {
    if (!question || result || pending !== null) return;
    setError('');
    setRetry(null);
    setPending(choice);
    try {
      const r = await submitTriviaAnswer({ cityId: city.cityId, roundId: round.roundId, qid: question.id, choice, period: pointsPeriod });
      setRound((cur) => (cur && cur.roundId === round.roundId ? { ...cur, results: { ...cur.results, [question.id]: r } } : cur));
      if (r.correct) success();
      if (r.complete) {
        // The picker shows this slot as completed right away.
        setProgress((cur) => {
          const prev = cur?.[round.set] || {};
          return { ...(cur || {}), [round.set]: { ...prev, best: Math.max(Number(prev.best) || 0, Number(r.best) || 0), completions: (Number(prev.completions) || 0) + 1 } };
        });
        // A finished slot counted toward today: close the day like a check-in does.
        // When that pays (the server's own pointsAwarded, plus a milestone),
        // the standings are read again from the server so they match.
        if (r.streakCounted && !r.guest) {
          const roundId = round.roundId;
          const settle = (state, standings = null, streakPoints = 0) => setStandingsAfter({ roundId, state, standings, streakPoints });
          settle('waiting');
          closeSoloToday()
            .then((day) => {
              // Not knowing whether it paid: show none rather than guess.
              if (!day?.ok) return settle('failed');
              const streakPoints = day.closed && !day.already ? (Number(day.pointsAwarded) || 0) + (Number(day.milestoneAwarded) || 0) : 0;
              if (streakPoints <= 0 || !r.standings) return settle('first');
              settle('loading', null, streakPoints);
              return refreshTriviaStandings(roundId).then(
                (standings) => settle(standings ? 'done' : 'failed', standings, streakPoints),
                () => settle('failed', null, streakPoints)
              );
            })
            .catch(() => settle('failed'));
        }
      }
    } catch (e) {
      setError(e.userMessage || "Couldn't check your answer. Try again.");
      setRetry(e.code === APP_CHECK_FAILED ? { choice } : null);
      if (e.reason === 'already' || e.reason === 'no-round') setRound((cur) => (cur ? { ...cur, stuck: true } : cur));
    } finally {
      setPending(null);
    }
  };

  // Exactly one question on, and only after an answer (or a stuck round).
  const next = () => {
    if (advancedRef.current || !round || !(result || round.stuck)) return;
    advancedRef.current = true;
    setError('');
    if (last || round.index >= round.questions.length - 1) {
      setPhase('summary');
      return;
    }
    setRound((cur) => ({ ...cur, index: cur.index + 1, stuck: false }));
  };

  // The completing answer's standings, or the refreshed ones once the
  // streak day paid (nothing while the streak day or the recount is out,
  // or if either failed).
  const standingsView = () => {
    const after = standingsAfter && standingsAfter.roundId === round?.roundId ? standingsAfter : null;
    if (!after || after.state === 'first') return <QuizStandings standings={last?.standings} />;
    if (after.state !== 'done') return null;
    return <QuizStandings standings={after.standings} streak={{ points: after.streakPoints, quizDelta: Number(last?.delta) || 0 }} />;
  };

  const runningPoints = round ? Math.max(0, ...Object.values(round.results).map((r) => Number(r.points) || 0)) : 0;

  if (phase === 'question' && question) {
    const total = round.questions.length;
    const right = result ? result.correctIndex : null;
    const answered = !!result;
    const isLast = last || round.index >= total - 1;
    const feedback = !result ? '' : result.correct ? 'Correct' : 'Wrong';
    // A guest can't earn, so no running points (the picker says "Sign in to earn points").
    const earning = canEarn && !Object.values(round.results).some((r) => r.guest);
    return (
      <div className="lq tq">
        {head(earning && <p className="lq-pts">{runningPoints} pts</p>)}
        <div className="lq-meta">
          <p className="lq-name">
            {city.cityName} · Quiz {round.set}
          </p>
          <p className="lq-count">
            Question {round.index + 1} of {total}
          </p>
        </div>
        <div className="lq-progress" role="progressbar" aria-label="Quiz progress" aria-valuemin={0} aria-valuemax={total} aria-valuenow={round.index + (answered ? 1 : 0)}>
          <div className="lq-progress-fill" style={{ transform: `scaleX(${(round.index + (answered ? 1 : 0)) / total})` }} />
        </div>
        <p className="lq-sr" aria-live="assertive">
          {feedback}
        </p>
        <div className="lq-body">
          <div key={round.index} className="lq-question">
            <QuestionPhoto cityId={city.cityId} question={question} />
            <h1 className="lq-prompt" ref={headingRef} tabIndex={-1}>
              {question.question}
            </h1>
            <div className="lq-answer-area">
              <div className="lq-choices" role="group" aria-label="Answers">
                {question.options.map((opt, i) => {
                  let state = '';
                  if (answered && i === result.choice) state = result.correct ? 'is-right' : 'is-wrong';
                  else if (answered && i === right) state = 'is-answer';
                  const busy = pending === i;
                  return (
                    <button
                      key={i}
                      type="button"
                      className={`lq-choice ${state}${busy ? ' is-busy' : ''}`}
                      disabled={answered || pending !== null || round.stuck}
                      aria-busy={busy || undefined}
                      onClick={() => answer(i)}
                    >
                      <span className="lq-choice-text">{opt}</span>
                      {busy && <span className="tq-checking">{checking}</span>}
                      {state && (
                        <span className="lq-choice-icon">
                          {state === 'is-wrong' ? <CrossIcon /> : <CheckIcon />}
                          <span className="lq-sr">{state === 'is-wrong' ? 'Your answer, wrong' : state === 'is-right' ? 'Your answer, right' : 'Right answer'}</span>
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <div aria-live="polite">
                {result && (
                  <div className="tq-result">
                    <p className="tq-verdict">{result.correct ? 'Right.' : `Not quite. The answer is: ${question.options[right]}`}</p>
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
                {error && retry?.choice != null && (
                  <button type="button" className="lq-btn" onClick={() => answer(retry.choice)}>
                    Try again
                  </button>
                )}
              </div>
              {/* Ask Mapr about the question's place, only once answered
                  (owner, 2026-12-25). */}
              <QuizAskMapr
                landmark={question.landmarkId ? getLandmark(city.cityId, question.landmarkId) : null}
                regionId={city.cityId}
                answered={answered}
                snapshot={() => ({
                  kind: 'city',
                  cityId: city.cityId,
                  set: round.set,
                  roundId: round.roundId,
                  qids: round.questions.map((q) => q.id),
                  index: round.index,
                  results: round.results,
                  // A finished round's standings state (the streak day flow).
                  standingsAfter: standingsAfter?.roundId === round.roundId ? standingsAfter : null,
                })}
              />
              <div className="lq-next-slot">
                {(answered || round.stuck) && (
                  <button ref={nextRef} type="button" className="lq-btn lq-btn-primary lq-next" onClick={next}>
                    {isLast ? 'See results' : 'Next'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (phase === 'summary' && round) {
    const right = last?.score ?? Object.values(round.results).filter((r) => r.correct).length;
    const points = last?.points ?? runningPoints;
    const total = round.questions.length;
    const upNext = nextNewSlot(slots, progress, round.set);
    const guest = !canEarn || last?.guest;
    // The points circle shows the server's delta for this slot, never worked
    // out here (QuizPointsCircle; owner, 2026-12-25).
    let pointsLine = null;
    let totalLine = null;
    if (guest) pointsLine = <p className="lq-points-line">Sign in to earn points</p>;
    else if (last && typeof last.delta === 'number') {
      const delta = last.delta > 0 ? last.delta : 0;
      const zeroNote = typeof last.best === 'number' ? `No new points. Your best on this quiz is ${last.best}.` : 'No new points.';
      pointsLine = <QuizPointsCircle points={delta} zeroNote={zeroNote} />;
      totalLine = <TotalPoints points={totalPoints} periodLabel={periodLabel} />;
    }
    return (
      <div className="lq tq">
        {head()}
        <div className="lq-meta">
          <p className="lq-name">
            {city.cityName} · Quiz {round.set} of {slots}
          </p>
        </div>
        <div className="lq-body">
          <div className="lq-summary">
            {/* The points circle leads, then the score, total and streak,
                then the buttons (owner, 2026-12-25). */}
            <div className={`lq-result${totalLine ? ' has-circle' : ''}`}>
              <div aria-live="polite">{pointsLine}</div>
              <h1 className="lq-score" ref={headingRef} tabIndex={-1}>
                You scored {points} of {TRIVIA_MAX_POINTS}
              </h1>
              <p className="lq-best">
                {right} of {total} right.
              </p>
              {totalLine}
              {last?.streakCounted && !last.guest && <p className="lq-best">That counts toward today's streak.</p>}
              {last?.streakCounted && last.guest && <p className="lq-best">Sign up and today's quiz counts toward your streak.</p>}
            </div>
            {!guest && standingsView()}
            <div className="lq-actions">
              {upNext ? (
                <button type="button" className="lq-btn lq-btn-primary" onClick={() => start(upNext)}>
                  Play Quiz {upNext}
                </button>
              ) : (
                <button type="button" className="lq-btn lq-btn-primary" onClick={back}>
                  Done
                </button>
              )}
              <button type="button" className="lq-btn" onClick={() => setPhase('picker')}>
                All quizzes
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // The slot picker (and the moment a slot is starting).
  const firstNew = nextNewSlot(slots, progress);
  const main = firstNew || 1;
  return (
    <div className="lq tq">
      {head()}
      <div className="lq-body">
        <p className="tq-label">Trivia</p>
        <h1 className="tq-title" ref={headingRef} tabIndex={-1}>
          {city.cityName} quiz
        </h1>
        <p className="tq-body">
          {slots === 1 ? 'One quiz' : `${slots} quizzes`} of 10 questions. Pick any one. After each answer you'll see the right one and a fact with
          its source. Each quiz pays up to {TRIVIA_MAX_POINTS} points, best score only, and finishing one counts toward today's streak.
        </p>
        {!canEarn && <p className="tq-body">Sign in to earn points.</p>}
        {error && (
          <p className="tq-error" role="alert">
            {error}
          </p>
        )}
        {error && retry?.set && (
          <button type="button" className="lq-btn" disabled={phase === 'starting'} onClick={() => start(retry.set)}>
            Try again
          </button>
        )}
        <ul className="tq-slots" role="list" aria-label="Quizzes">
          {Array.from({ length: slots }, (_, i) => i + 1).map((n) => {
            const p = progress?.[n];
            const done = p?.completions > 0;
            return (
              <li key={n}>
                <button
                  type="button"
                  className={`tq-slot${done ? ' is-done' : ''}`}
                  disabled={phase === 'starting'}
                  aria-busy={startingSet === n || undefined}
                  onClick={() => start(n)}
                >
                  <span className="tq-slot-mark" aria-hidden="true">
                    {done ? <CheckIcon size={16} /> : n}
                  </span>
                  <span className="tq-slot-text">
                    <span className="tq-slot-name">Quiz {n}</span>
                    <span className="tq-slot-status">
                      {startingSet === n ? 'Starting…' : done ? `Completed · best ${Number(p.best) || 0} of ${TRIVIA_MAX_POINTS}` : 'New'}
                    </span>
                  </span>
                  <svg className="tq-slot-chevron" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                    <path d="m9 6 6 6-6 6" />
                  </svg>
                </button>
              </li>
            );
          })}
        </ul>
        <div className="tq-picker-action">
          <button type="button" className="lq-btn lq-btn-primary lq-next" disabled={phase === 'starting'} onClick={() => start(main)}>
            {firstNew ? `Play Quiz ${main}` : 'Play Quiz 1 again'}
          </button>
        </div>
      </div>
    </div>
  );
}
