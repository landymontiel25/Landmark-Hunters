import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import PlanBuilder from '../components/planBuilder/PlanBuilder';
import { MaprLine } from '../components/NewUI';
import { MaprBubble, MaprSays } from '../components/MaprTutorial';
import OnboardingPitch from '../components/OnboardingPitch';
import HeardFromQuestion from '../components/HeardFromQuestion';
import SignInForm from '../components/SignInForm';
import CheckInButton from '../components/CheckInButton';
import { HomeAsk } from './HometownTransition';
import { useGeo } from '../lib/GeoContext';
import { useUnits, formatDistance } from '../lib/UnitsContext';
import { useCheckIn } from '../lib/useCheckIn';
import { ALL_LANDMARKS, getLandmark } from '../data/regions';
import { placesNearby } from '../lib/firstCheckIn';
import { radiusFor } from '../lib/checkinRules';
import { annotateRoute, mapsDeepLink, routeFor } from '../lib/routing';
import { legLabel, legMinutes } from '../lib/travelModes';
import { planSummary, durationLabel } from '../lib/planBuilder';
import { requestAppReview } from '../lib/appReview';
import { firstWinRanks } from '../lib/onboardingRanks';
import { HEARD_FROM, cleanHeardFromOther } from '../lib/heardFromOptions';
import { CHECKIN_POINTS, OO_TABS, PLAN_OO_IDS, PLAN_TO_OO, SAY, cityById, cityName, emphasizeEveryTime, nearestStop } from './officialOnboardingSteps';
import './OfficialOnboardingFlow.css';

// The onboarding flow (planner-first, 2026-12-06): one component for the
// real onboarding (Onboarding.jsx, mode 'real') and the Test tab's
// simulation (OfficialOnboardingLab.jsx, mode 'lab', which saves nothing).
// Steps in OO_STEPS order: the pitch, then the trip plan builder's four
// screens (city, categories, the landmarks, the plan: steps 2 to 5), the
// first check-in at the peak with the review ask, the summary, sign-up
// (guests only), hometown and "How did you hear". Location is While Using
// only (ALWAYS_LOCATION_ON is off).
//
// The host owns the step and the trip, and does the saving:
//   step            the current OO step id ('done' shows the lab's end card)
//   steps           the ids this run goes through (flowSteps)
//   onStep(id, why) move to a step
//   trip            the planner's trip once "Start Your Visit" is tapped
//   onTripStart(t)  "Start Your Visit": save it (real) or log it (lab)
//   onHome(cityId)  save the hometown; returns a promise. Only once it
//                   resolves (within HOME_SAVE_MS) does Mapr say it'll
//                   remember it (SAY.homeSaved); a rejection, a timeout or
//                   no onHome (the lab) just moves on
//   onHeard(id, text), onFinish()
//   note(text)      the lab's log (real: nothing)
//   verifyNote      a guest just signed up with an unverified email: a
//                   quiet "check your inbox" line on the steps after it

const OnboardingFirstStopMap = lazy(() => import('../components/OnboardingFirstStopMap'));
// The lab's pretend sign-up form, only loaded by the Test tab.
const LabSignUp = lazy(() => import('./SignupTutorialLab').then((m) => ({ default: m.LabSignUp })));
// The tab tour after sign-up (the Test tab's own piece), loaded when reached.
const TutorialTabs = lazy(() => import('./SignupTutorialLab').then((m) => ({ default: m.TutorialTabs })));

// Walk when the first stop is close, else drive (the directions service's
// own default split, api/directions.js).
const WALK_METERS = 1200;

// The hometown save's wait. Offline, a Firestore write only settles once the
// server answers (maybe never), so past this the flow moves on without
// "I'll remember it"; the write still syncs later, and the line never comes.
const HOME_SAVE_MS = 5000;

function Primary({ children, onClick, disabled = false }) {
  return (
    <button type="button" className="oof-primary" disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}

function Secondary({ children, onClick }) {
  return (
    <button type="button" className="oof-secondary" onClick={onClick}>
      {children}
    </button>
  );
}

// Time and distance from where you are to the first stop: a straight-line
// estimate at once, then the road route (routing.js routeFor) when it
// comes back. A failed route keeps the estimate.
function useFirstStopRoute(origin, stop) {
  const [route, setRoute] = useState(null);
  // Rounded to about 100 m, so GPS jitter doesn't ask again.
  const key = origin && stop ? `${origin.lat.toFixed(3)},${origin.lng.toFixed(3)}>${stop.id}` : null;
  useEffect(() => {
    if (!key) {
      setRoute(null);
      return undefined;
    }
    const meters = annotateRoute(origin, [stop])[0].distanceFromPrevMeters;
    const mode = meters <= WALK_METERS ? 'walk' : 'car';
    setRoute({ meters, minutes: legMinutes(meters, mode), mode, path: null });
    let cancelled = false;
    routeFor(origin, stop, mode)
      .then((d) => {
        if (cancelled || !d) return;
        setRoute({
          meters: Number(d.distanceMeters) || meters,
          minutes: Number.isFinite(d.durationSeconds) ? Math.max(1, Math.round(d.durationSeconds / 60)) : legMinutes(meters, mode),
          mode,
          path: Array.isArray(d.points) ? d.points : null,
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return route;
}

// The real check-in (CheckInContext, the same Check In button as the map),
// at `target`: a trip stop you're at first, else any place you're at, as
// today. The win comes from this check-in's own result (checkIn's
// onCommitted), never from another check-in landing meanwhile, and shows
// once its post screen is closed.
function RealCheckinAction({ target, onWin }) {
  const { user, firebaseEnabled, claimedMap, checkingIn, checkIn, justCheckedIn } = useCheckIn();
  const [posted, setPosted] = useState(null);
  const openCheckIn = (place) =>
    checkIn(place, {
      onCommitted: (landmark, result) => {
        if (landmark?.id !== place.id || !result || !(result.claimed || result.alreadyClaimed || result.queuedOffline)) return;
        // What the server paid, or holds for a guest until sign-up.
        const points = result.payout > 0 ? result.payout : result.heldPoints > 0 ? result.heldPoints : 0;
        setPosted({ place, points });
      },
    });
  const won = useRef(false);
  useEffect(() => {
    if (won.current || !posted || justCheckedIn) return;
    won.current = true;
    onWin(posted);
  }, [posted, justCheckedIn, onWin]);

  // Stays mounted when you drift out of range, so a check-in already posted
  // still lands.
  if (!target) return null;
  return (
    <div className="oof-checkin">
      <p className="oof-checkin-place">{target.name}</p>
      <CheckInButton
        landmark={target}
        user={user}
        firebaseEnabled={firebaseEnabled}
        claimedMap={claimedMap}
        checkingIn={checkingIn}
        onCheckIn={openCheckIn}
        className="btn-block"
      />
    </div>
  );
}

// The lab's check-in: "Pretend I'm at the place" puts you at the nearest
// stop, and the check-in pays a pretend +100. Nothing is written.
function LabCheckinAction({ target, onWin }) {
  return (
    <div className="oof-checkin">
      <p className="oof-checkin-place">{target.name}</p>
      <Primary onClick={() => onWin({ place: target, points: CHECKIN_POINTS })}>Check in</Primary>
    </div>
  );
}

// Where the first check-in puts you. A guest's points wait for sign-up, so
// it says what's next instead of a rank.
function Ranks({ uid, guest, regionId, cityLabel }) {
  const [ranks, setRanks] = useState(null);
  useEffect(() => {
    if (guest || !uid) return undefined;
    let cancelled = false;
    firstWinRanks(uid, regionId)
      .then((r) => !cancelled && setRanks(r))
      .catch(() => !cancelled && setRanks({ city: null, global: null }));
    return () => {
      cancelled = true;
    };
  }, [uid, guest, regionId]);
  if (guest || !uid) return <p className="oof-ranks-note">{SAY.guestRanks}</p>;
  if (!ranks) return <ul className="oof-ranks" aria-busy="true" />;
  return (
    <ul className="oof-ranks" aria-label="Your rank this week">
      <li>
        <span className="oof-rank-label">{cityLabel}</span>
        <span className="oof-rank-value">{ranks.city ? `#${ranks.city}` : "You're on the board"}</span>
      </li>
      <li>
        <span className="oof-rank-label">Global</span>
        <span className="oof-rank-value">{ranks.global ? `#${ranks.global}` : 'Climbing'}</span>
      </li>
    </ul>
  );
}

function FirstCheckin({ mode, trip, uid, guest, pretendHere, note, onWon, onNext }) {
  const { coords } = useGeo();
  const { units } = useUnits();
  const [win, setWin] = useState(null);
  const [phase, setPhase] = useState('go');
  const [reviewed, setReviewed] = useState(null);
  const stops = useMemo(() => trip?.stops || [], [trip]);
  const first = stops[0] || null;
  const origin = coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lng) ? coords : null;
  const route = useFirstStopRoute(origin, first);
  const city = cityName({ label: trip?.cityLabel || '' }) || 'your city';

  // Where you can check in. Real: a trip stop you're at, else any place
  // you're at (inside its radius with a usable fix). The lab: the trip stop
  // nearest you, when inside its radius or pretending to be.
  const tripPlaces = useMemo(() => stops.map((s) => getLandmark(s.regionId, s.id) || s), [stops]);
  const realTarget = useMemo(() => {
    if (mode !== 'real' || !coords) return null;
    return (placesNearby(coords, tripPlaces, 1)[0] || placesNearby(coords, ALL_LANDMARKS, 1)[0])?.landmark || null;
  }, [mode, coords, tripPlaces]);
  const nearest = nearestStop(stops, origin);
  const labHere = mode === 'lab' && !!nearest && (pretendHere || (nearest.meters != null && nearest.meters <= radiusFor(nearest.place)));
  const target = mode === 'lab' ? (labHere ? nearest.place : null) : realTarget;

  const handleWin = (w) => {
    setWin(w);
    setPhase('won');
    onWon?.(w);
    note(`Checked in at ${w.place.name}, +${w.points}${mode === 'lab' ? ' (pretend)' : ''}`);
  };

  if (!first) {
    return (
      <div className="oof nav-clear">
        <h1 className="oof-title">{SAY.checkinTitle}</h1>
        <MaprLine>Plan your first trip and I'll take you to its first stop.</MaprLine>
        <Primary onClick={() => onNext('city', 'No trip yet: back to the planner')}>Plan my trip</Primary>
      </div>
    );
  }

  if (phase === 'won') {
    return (
      <div className="oof oof-win nav-clear">
        <h1 className="oof-title">{SAY.checkinWin}</h1>
        <p className="oof-win-place">{win.place.name}</p>
        {win.points > 0 && <p className="oof-points">+{win.points} Points</p>}
        <Ranks uid={uid} guest={guest} regionId={win.place.regionId || win.place.region || trip.regionId} cityLabel={city} />
        <div className="oof-foot">
          <Primary
            onClick={() => {
              note('Compete on the Leaderboard');
              setPhase('review');
            }}
          >
            {SAY.compete}
          </Primary>
        </div>
      </div>
    );
  }

  if (phase === 'review') {
    // At the peak, right after the win (owner, 2026-11-15): Apple's own
    // review prompt, nothing of ours. Apple decides if it shows. On the web
    // there's no prompt: the lab says what would happen, the real flow
    // just goes on.
    const ask = async () => {
      const r = await requestAppReview();
      note(r.shown ? "Asked Apple's review prompt (Apple decides if it shows)" : `Leave a review: Apple's prompt would open here (${r.reason === 'web' ? 'not on the web' : 'not available'})`);
      if (mode === 'lab' && !r.shown) setReviewed('previewed');
      else onNext('commit', 'Asked for a review');
    };
    return (
      <div className="oof nav-clear">
        <MaprLine>{reviewed ? SAY.reviewThanks : SAY.review}</MaprLine>
        {reviewed === 'previewed' && (
          <p className="oof-note" role="note">
            {SAY.reviewPreviewNote}
          </p>
        )}
        <div className="oof-foot">
          {reviewed ? (
            <Primary onClick={() => onNext('commit', 'After the review ask')}>Next</Primary>
          ) : (
            <>
              <Primary onClick={ask}>Leave a review</Primary>
              <Secondary onClick={() => onNext('commit', 'Not now on the review ask')}>Not now</Secondary>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="oof nav-clear">
      <h1 className="oof-title">{SAY.checkinTitle}</h1>
      <p className="oof-sub">{trip.name}</p>
      <MaprLine>{target ? SAY.checkinHere(target.name) : SAY.checkinHead(first.name)}</MaprLine>
      <Suspense fallback={<div className="oof-map oof-map-loading" aria-hidden="true" />}>
        <OnboardingFirstStopMap stops={stops} origin={origin} path={route?.path || null} />
      </Suspense>
      <div className="oof-stop">
        <span className="oof-stop-num">1</span>
        <span className="oof-stop-text">
          <span className="oof-stop-name">{first.name}</span>
          {route && (
            <span className="oof-stop-meta">
              {legLabel(route.minutes, route.mode)} · {formatDistance(route.meters, units)}
            </span>
          )}
        </span>
        <a className="oof-directions" href={mapsDeepLink(first.name, first.lat, first.lng)} target="_blank" rel="noopener noreferrer">
          Directions
        </a>
      </div>
      {mode === 'real' ? <RealCheckinAction target={target} onWin={handleWin} /> : target && <LabCheckinAction target={target} onWin={handleWin} />}
      <div className="oof-foot">
        <Secondary onClick={() => onNext('commit', `Not there yet; ${first.name} waits in the trip`)}>Not there yet</Secondary>
      </div>
    </div>
  );
}

// Step 7: the trip, named and summed up. "We", never "I built". When the
// city already had an itinerary, the stops went into it (trip.addedTo is
// its name), so it says that instead of naming a new one.
function Commit({ mode, trip, onNext }) {
  if (!trip) {
    return (
      <div className="oof nav-clear">
        <MaprLine>Plan your first trip and I'll keep it here.</MaprLine>
        <Primary onClick={() => onNext('city', 'No trip yet: back to the planner')}>Plan my trip</Primary>
      </div>
    );
  }
  const city = cityName({ label: trip.cityLabel || '' });
  return (
    <div className="oof nav-clear">
      <p className="oof-label">Summary</p>
      <h1 className="oof-title">{mode === 'real' && trip.addedTo ? trip.addedTo : trip.name}</h1>
      <p className="oof-meta">{planSummary(trip)}</p>
      <MaprLine>
        {SAY.commit(city)}
        {mode === 'real' ? ` ${trip.addedTo ? SAY.commitAdded(trip.addedTo) : SAY.commitSaved}` : ''}
      </MaprLine>
      <ol className="oof-stops" aria-label={trip.name}>
        {trip.stops.map((s, i) => (
          <li key={s.id} className="oof-stop">
            <span className="oof-stop-num">{i + 1}</span>
            <span className="oof-stop-text">
              <span className="oof-stop-name">{s.name}</span>
              {trip.schedule?.[i] && (
                <span className="oof-stop-meta">
                  {trip.schedule[i].startLabel} · {durationLabel(trip.schedule[i].minutes)}
                </span>
              )}
            </span>
          </li>
        ))}
      </ol>
      <div className="oof-foot">
        <Primary onClick={() => onNext(null, 'Saw the summary')}>Next</Primary>
      </div>
    </div>
  );
}

// The tab tour for the real flow: the Profile line only counts points this
// run actually earned or holds.
const realTabs = (points) => OO_TABS.map((t) => (t.tab === 'Profile' ? { ...t, say: SAY.profileTab(points) } : t));

// Step 8, sign-up, kept as it was (owner, 2026-12-06): Mapr's ask, the
// "every time" line, the hometown note, the form, then the tour of every
// tab and the closing photo. The real flow's form is the real SignInForm
// (it links the guest, same uid, so the check-in, the trip and the held
// points carry over; no skip); the lab's is the pretend one. An account
// that's already linked (a restart mid-tour) goes straight to the tour.
//
// The lab keeps the owner's words exactly. The real flow only says what's
// true for this run: the points line names the points earned or held (none:
// "Save your day"), the tour's Profile line too, and the lab's hometown
// note isn't shown (that notification doesn't exist, and the hometown isn't
// saved).
// The sub-step (form, tour, photo) is reported through onPhase, so the host
// can save it and a restart after linking picks up where it was.
function SignupStep({ lab, guest, verifyNote, points = 0, initialPhase = null, onPhase, onSignedUp, onSwitchedToExisting, note, onDone }) {
  const [phase, setPhaseState] = useState(() => (lab || guest ? 'form' : initialPhase && initialPhase !== 'form' ? initialPhase : 'tabs'));
  const setPhase = (next) => {
    setPhaseState(next);
    onPhase?.(next);
  };
  // Linked by any path (a Google redirect can land without the form's
  // callback): the form is done, on to the tour.
  useEffect(() => {
    if (!lab && !guest && phase === 'form') setPhase('tabs');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lab, guest, phase]);
  const [form, setForm] = useState({ name: '', email: '', password: '', age: false, via: null });
  const signupLines = lab ? SAY.signup : [SAY.signupReal(points)];
  const tabs = lab ? OO_TABS : realTabs(points);
  if (phase === 'form') {
    return (
      <div className="nav-clear">
        <MaprSays lines={signupLines} />
        <MaprBubble>{emphasizeEveryTime(SAY.everyTime[0])}</MaprBubble>
        {lab && (
          <p className="oo-verify oo-rider" role="note">
            {'\u{1F3E0}'} {SAY.homeRider}
          </p>
        )}
        {lab ? (
          <Suspense fallback={null}>
            <LabSignUp
              googleFirst
              data={form}
              set={(patch) => setForm((d) => ({ ...d, ...patch }))}
              onDone={(via) => {
                setForm((d) => ({ ...d, via }));
                note(`Signed up (${via}, pretend)`);
                setPhase('tabs');
              }}
            />
          </Suspense>
        ) : (
          <SignInForm
            initialMode="signup"
            onSignedUp={() => {
              onSignedUp?.();
              setPhase('tabs');
            }}
            onSwitchedToExisting={onSwitchedToExisting}
          />
        )}
      </div>
    );
  }
  if (phase === 'tabs') {
    const inbox = lab ? form.via === 'email' : verifyNote;
    return (
      <div>
        {inbox && (
          <p className="oo-verify" role="note">
            {'\u{1F4E7}'} {SAY.verifyInbox}
          </p>
        )}
        <Suspense fallback={null}>
          <TutorialTabs
            stops={tabs}
            onDone={() => {
              note('Finished the tab tour');
              setPhase('hook');
            }}
          />
        </Suspense>
      </div>
    );
  }
  return (
    <div className="tut nav-clear">
      {/* The owner's picture (owner, 2026-11-14): a traveler with a backpack
          and a map on the phone, gold pins down a sunset street. Full size. */}
      <figure className="oo-hook-photo">
        <img
          src="/onboarding/onboarding-see-you-tomorrow.jpg"
          alt="A traveler with a backpack looks at a map on their phone while gold pins float down a city street at sunset."
          width="820"
          height="1024"
          decoding="async"
        />
      </figure>
      <MaprSays lines={SAY.hook} />
      <button type="button" className="btn btn-primary btn-block fr-tap" onClick={onDone}>
        Finish {'\u{2192}'}
      </button>
    </div>
  );
}

// The lab's end card: what a real run would have saved. Nothing was.
function LabDone({ result, onRestart }) {
  const heard = result.heard === 'skipped' ? 'skipped' : result.heard ? `${HEARD_FROM.find((o) => o.id === result.heard.id)?.label}${result.heard.other ? ` (${result.heard.other})` : ''}` : 'None';
  return (
    <div className="oof nav-clear oof-done">
      <h1 className="oof-title">Done</h1>
      <MaprLine>{SAY.done[0]}</MaprLine>
      <ul className="oof-done-list" aria-label="What a real run saves">
        <li>
          <strong>Trip:</strong> {result.trip ? `${result.trip.name} · ${planSummary(result.trip)} (saved to the Itinerary in a real run)` : 'None'}
        </li>
        <li>
          <strong>First check-in:</strong> {result.win ? `${result.win.place.name}, +${result.win.points} (pretend)` : 'not yet'}
        </li>
        <li>
          <strong>Hometown:</strong> {cityById(result.home)?.label || 'None'}
        </li>
        <li>
          <strong>Heard about us:</strong> {heard}
        </li>
        <li>Then the map, with the Itinerary tab's coach. Nothing here was saved.</li>
      </ul>
      {onRestart && <Secondary onClick={onRestart}>Restart</Secondary>}
    </div>
  );
}

export default function OfficialOnboardingFlow({
  mode = 'real',
  step,
  steps,
  onStep,
  trip = null,
  onTripStart,
  uid = null,
  guest = false,
  pretendHere = false,
  note = () => {},
  onHaveAccount = null,
  onSignedUp,
  onSwitchedToExisting,
  onHome,
  onHeard,
  onFinish,
  onRestart,
  planKey = 0,
  verifyNote = false,
  winPoints = 0,
  signupPhase = null,
  onSignupPhase,
  onWon,
}) {
  const lab = mode === 'lab';
  // What the lab's end card lists; the real flow saves as it goes instead.
  const [result, setResult] = useState({ win: null, home: null, heard: null });
  const [home, setHome] = useState(null);
  // The hometown save: 'saving' while onHome runs (Finish is off, a second
  // tap does nothing), then the city id once it landed.
  const [homeSave, setHomeSave] = useState(null);
  const homeSaving = useRef(false);

  // The step after this one; past the last, the flow is finished.
  const next = (why, target = null) => {
    const id = target || steps[steps.indexOf(step) + 1];
    if (!id) {
      onFinish?.();
      return;
    }
    onStep(id, why);
  };
  const go = (target, why) => next(why, target);

  if (step === 'intro') {
    return (
      <div className="tut nav-clear oof-gutter">
        <OnboardingPitch onDone={() => next('Watched the intro')} onHaveAccount={onHaveAccount} />
      </div>
    );
  }

  if (PLAN_OO_IDS.includes(step)) {
    return (
      <div className="oof-plan nav-clear">
        <PlanBuilder
          key={planKey}
          mode={lab ? 'lab' : 'onboarding'}
          initialCityId={trip?.cityId}
          onStepChange={(id) => {
            const oo = PLAN_TO_OO[id];
            if (oo && oo !== step) onStep(oo, `Planner: ${id}`);
          }}
          onStart={(t) => {
            onTripStart?.(t);
            note(`Start Your Visit: ${t.name}, ${t.stops.length} stops${lab ? ' (not saved)' : ''}`);
            go('checkin', 'Started the visit');
          }}
        />
      </div>
    );
  }

  if (step === 'checkin') {
    return (
      <FirstCheckin
        mode={mode}
        trip={trip}
        uid={uid}
        guest={guest}
        pretendHere={pretendHere}
        note={note}
        onWon={(win) => {
          setResult((r) => ({ ...r, win }));
          onWon?.(win);
        }}
        onNext={(target, why) => (target ? go(target, why) : next(why))}
      />
    );
  }

  if (step === 'commit') return <Commit mode={mode} trip={trip} onNext={(target, why) => (target ? go(target, why) : next(why))} />;

  if (step === 'signup') {
    return (
      <div className="oof-gutter">
        <SignupStep
          lab={lab}
          guest={guest}
          verifyNote={verifyNote}
          points={result.win?.points || winPoints}
          initialPhase={signupPhase}
          onPhase={onSignupPhase}
          onSignedUp={onSignedUp}
          onSwitchedToExisting={onSwitchedToExisting}
          note={note}
          onDone={() => next('Finished sign-up')}
        />
      </div>
    );
  }

  // Non-blocking: a line above the step, nothing to tap.
  const inbox = verifyNote ? (
    <p className="oof-verify-note" role="status">
      {SAY.verifyInbox}
    </p>
  ) : null;

  if (step === 'home') {
    // Saved: Mapr's promise, then on.
    if (homeSave && homeSave !== 'saving') {
      return (
        <div className="oof-gutter">
          {inbox}
          <div className="tut nav-clear">
            <MaprSays lines={SAY.homeSaved} />
            <button type="button" className="btn btn-primary btn-block fr-tap" onClick={() => next(`Hometown: ${cityById(homeSave)?.label} (saved)`)}>
              Next {'\u{2192}'}
            </button>
          </div>
        </div>
      );
    }
    return (
      <div className="oof-gutter">
        {inbox}
        <HomeAsk
          data={{ home: home || '' }}
          set={(patch) => setHome(patch.home ?? null)}
          note={() => {}}
          lines={SAY.homeOnboarding}
          busy={homeSave === 'saving'}
          onNext={async () => {
            if (homeSaving.current) return;
            const picked = home;
            setResult((r) => ({ ...r, home: picked }));
            const notSaved = () => next(`Hometown: ${cityById(picked)?.label} (not saved)`);
            if (!onHome) {
              notSaved();
              return;
            }
            homeSaving.current = true;
            setHomeSave('saving');
            let timer;
            const saved = await Promise.race([
              Promise.resolve()
                .then(() => onHome(picked))
                .then(
                  () => true,
                  () => false
                ),
              new Promise((r) => {
                timer = setTimeout(() => r(false), HOME_SAVE_MS);
              }),
            ]);
            clearTimeout(timer);
            homeSaving.current = false;
            if (!saved) {
              setHomeSave(null);
              notSaved();
              return;
            }
            setHomeSave(picked);
          }}
        />
      </div>
    );
  }

  if (step === 'heard') {
    return (
      <div className="oof-gutter">
        {inbox}
        <HeardFromQuestion
          onAnswer={(id, text) => {
            onHeard?.(id, text);
            const other = id === 'other' ? cleanHeardFromOther(text) : '';
            setResult((r) => ({ ...r, heard: { id, other } }));
            next(`Heard about us: ${HEARD_FROM.find((o) => o.id === id)?.label}${other ? ` (${other})` : ''}${lab ? ' (not saved)' : ''}`);
          }}
          onSkip={() => {
            setResult((r) => ({ ...r, heard: 'skipped' }));
            next('Skipped "How did you hear"');
          }}
        />
      </div>
    );
  }

  if (step === 'done' && lab) return <LabDone result={{ ...result, trip }} onRestart={onRestart} />;
  return null;
}
