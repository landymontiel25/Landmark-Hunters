import { lazy, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { MaprLine } from '../NewUI';
import CheckInButton from '../CheckInButton';
import CloseButton from './CloseButton';
import { GoBackRow } from '../GoBack';
import LoadPiece from '../LoadPiece';
import { useGeo } from '../../lib/GeoContext';
import { useUnits, formatDistance } from '../../lib/UnitsContext';
import { useCheckIn } from '../../lib/useCheckIn';
import { CheckInContext } from '../../lib/CheckInContext';
import { ALL_LANDMARKS, getLandmark } from '../../data/regions';
import { placesNearby } from '../../lib/firstCheckIn';
import { BLOCK_MESSAGES, checkinBlockReason, maxAccuracyFor, measureCheckin, radiusFor } from '../../lib/checkinRules';
import { checksInAnywhere } from '../../lib/admins';
import { LEAVE_EXTRA_METERS, useSteadyOrigin, useSteadyPresence } from '../../lib/steadyPresence';
import { firstStopMapChunk } from '../../lib/onboardingChunks';
import { useFitPhase } from '../../lib/useFitToScreen';
import { LOCATION_DENIED_MESSAGE } from '../../lib/geoError';
import { annotateRoute, mapsDeepLink, routeFor } from '../../lib/routing';
import { legLabel, legMinutes } from '../../lib/travelModes';
import { requestAppReview } from '../../lib/appReview';
import { firstWinRanks } from '../../lib/onboardingRanks';
import { CHECKIN_POINTS, SAY, cityName, nearestStop } from '../../screens/officialOnboardingSteps';
import '../../screens/OfficialOnboardingFlow.css';

// The trip's check-in step (2026-12-07), shared by onboarding's first
// check-in (OfficialOnboardingFlow.jsx) and the Itinerary +'s fifth step
// (PlanBuilder withCheckin): the first stop on the map with time, distance
// and directions, the check-in (real: the same Check In button as the map,
// paid by the server; lab: a pretend one), then "Checked In!" with the
// points and the city and global rank.
//
// Props:
//   trip            the planner's trip (its stops lead)
//   mode            'real' or 'lab' (the Test tab: nothing is written)
//   pretendAtPlace  lab only: put you at the nearest stop
//   uid, guest      whose ranks to show (a guest's wait for sign-up)
//   first           onboarding's words ("Your first check-in")
//   showReviewAsk   onboarding only: Apple's review prompt after the win
//   onWon(win)      the check-in landed: { place, points }
//   initialWin      onboarding's Go Back from the summary: this run's win,
//                   so the step opens on "Checked In!" again instead of
//                   asking for a second check-in
//   onDone(result)  after the win: { win, why, leaderboard }
//   onSkip(why)     "Not there yet"
//   onPlanTrip(why) no trip yet: back to the planner
//   onOpenDirections(trip)  the host's own directions (the Itinerary opens
//                   the Map); without it, a Google Maps link
//   note(text)      the lab's log
//   onGoBack()      onboarding only (owner, 2026-12-14): Go Back, left of
//                   the foot's first button, back to the planner's plan.
//                   Navigation only: the check-in itself is unchanged.
//                   The review ask's goes back to "Checked In!" instead.
//   onClose()       onboarding only: the builder's X, top right on every
//                   phase, in a bar like the builder's (the Itinerary's
//                   check-in sits under the builder's own bar instead)
//   className, titleRef  for the host's layout and focus

// The map downloads its own file. Onboarding (steady): warmed as it opens,
// and a failed download shows "Try again" in its place (LoadPiece), never
// a crash. Elsewhere (the Itinerary +): React's lazy, as before.
const OnboardingFirstStopMap = lazy(() => import('../OnboardingFirstStopMap'));

// Walk when the first stop is close, else drive (the directions service's
// own default split, api/directions.js).
const WALK_METERS = 1200;

// The words when it isn't the first check-in.
const TRIP_SAY = {
  title: 'Check in',
  head: (name) => `Head to ${name}. When you're there, check in and I'll add your points.`,
};

function Primary({ children, onClick, disabled = false, describedBy }) {
  return (
    <button type="button" className="oof-primary" disabled={disabled} aria-describedby={describedBy} onClick={onClick}>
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
// steady (onboarding): asked again only once you've really moved
// (ROUTE_AGAIN_METERS from where it was asked), never for GPS drift, and
// the line already drawn stays until the new one comes. Elsewhere: rounded
// to about 100 m, as before.
const ROUTE_AGAIN_METERS = 250;
function useFirstStopRoute(fix, stop, steady = false) {
  const [route, setRoute] = useState(null);
  const kept = useSteadyOrigin(steady ? fix : null, ROUTE_AGAIN_METERS);
  const origin = steady ? kept : fix;
  const key = !origin || !stop ? null : steady ? `${origin.lat},${origin.lng}>${stop.id}` : `${origin.lat.toFixed(3)},${origin.lng.toFixed(3)}>${stop.id}`;
  useEffect(() => {
    if (!key) {
      setRoute(null);
      return undefined;
    }
    const meters = annotateRoute(origin, [stop])[0].distanceFromPrevMeters;
    const mode = meters <= WALK_METERS ? 'walk' : 'car';
    setRoute((r) => ({ meters, minutes: legMinutes(meters, mode), mode, path: steady ? r?.path || null : null }));
    let cancelled = false;
    routeFor(origin, stop, mode)
      .then((d) => {
        if (cancelled || !d) return;
        setRoute({
          meters: Number(d.distanceMeters) || meters,
          minutes: Number.isFinite(d.durationSeconds) ? Math.max(1, Math.round(d.durationSeconds / 60)) : legMinutes(meters, mode),
          mode,
          path: Array.isArray(d.points) && (!steady || d.points.length > 1) ? d.points : null,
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

// The check-in's slot (owner, 2026-12-16): always there in the step, with
// its height kept, so nothing below or above it ever moves. Before you've
// been at a place it holds the reason line and the button's room; from the
// first time you're there it holds the place, the Check In button and the
// line, and stays: drift out and the button stays where it is, off, with
// the reason in plain words under it. The button never leaves under your
// finger.
//   place      the place you're at, or were last at (null: not yet)
//   here       you're there now (the button works)
//   why        the line under the button
function CheckinSlot({ place, why, children }) {
  return (
    <div className={`oof-checkin ${place ? '' : 'is-waiting'}`.trim()}>
      <p className="oof-checkin-place" aria-hidden={place ? undefined : 'true'}>
        {place ? place.name : '\u00a0'}
      </p>
      {place ? (
        children
      ) : (
        <span className="btn btn-sm checkin-btn btn-block oof-checkin-hold" aria-hidden="true">
          Check In
        </span>
      )}
      <p className="oof-checkin-why" id="oof-checkin-why" aria-live="polite">
        {why}
      </p>
    </div>
  );
}

// The real check-in (CheckInContext, the same Check In button as the map),
// at `target`: a trip stop you're at first, else any place you're at, as
// today. The win comes from this check-in's own result (checkIn's
// onCommitted), never from another check-in landing meanwhile, and shows
// once its post screen is closed.
function RealCheckinAction({ target, here = true, why = '', steady = false, onWin }) {
  const { user, firebaseEnabled, claimedMap, checkingIn, checkIn, justCheckedIn } = useCheckIn();
  const { coords } = useGeo();
  const [posted, setPosted] = useState(null);
  const openCheckIn = (place) =>
    checkIn(place, {
      onCommitted: (landmark, result) => {
        if (landmark?.id !== place.id || !result || !(result.claimed || result.alreadyClaimed || result.queuedOffline)) return;
        // What the server paid, or holds for a guest until sign-up (or for
        // an unverified email until it's verified: heldUnverified).
        const points = result.payout > 0 ? result.payout : result.heldPoints > 0 ? result.heldPoints : 0;
        setPosted({ place, points, ...(result.heldUnverified ? { heldUnverified: true } : {}) });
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
  if (!steady) {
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
  // At the place, but the button is off for its own reason (no account,
  // the GPS rule): the line says that reason, never "Check in now".
  const blocked = target && here ? buttonBlockWhy({ target, user, firebaseEnabled, coords }) : null;
  return (
    <CheckinSlot place={target} why={blocked || why}>
      {target && (
        <CheckInButton
          landmark={target}
          user={user}
          firebaseEnabled={firebaseEnabled}
          claimedMap={claimedMap}
          checkingIn={checkingIn}
          onCheckIn={openCheckIn}
          disabled={!here}
          describedBy={here && !blocked ? undefined : 'oof-checkin-why'}
          className="btn-block"
        />
      )}
    </CheckinSlot>
  );
}

// The lab's check-in: "Pretend I'm at the place" puts you at the nearest
// stop, and the check-in pays a pretend +100. Nothing is written.
function LabCheckinAction({ target, here = true, why = '', steady = false, onWin }) {
  if (!steady) {
    return (
      <div className="oof-checkin">
        <p className="oof-checkin-place">{target.name}</p>
        <Primary onClick={() => onWin({ place: target, points: CHECKIN_POINTS })}>Check in</Primary>
      </div>
    );
  }
  return (
    <CheckinSlot place={target} why={why}>
      {target && (
        <Primary disabled={!here} describedBy={here ? undefined : 'oof-checkin-why'} onClick={() => onWin({ place: target, points: CHECKIN_POINTS })}>
          Check in
        </Primary>
      )}
    </CheckinSlot>
  );
}

// The line under the Check In button, in plain words (owner, 2026-12-16):
// at the place, it says so; anywhere else, exactly why the button is off.
// The distance is rounded (10 m, then 50 m past 200 m, then 100 m past
// 1 km), so drift doesn't keep rewriting it.
const roundAway = (m) => (m < 200 ? Math.max(10, Math.round(m / 10) * 10) : m < 1000 ? Math.round(m / 50) * 50 : Math.round(m / 100) * 100);
function checkinWhy({ here, place, coords, units = 'metric', denied = false, lab = false }) {
  if (!place) return '';
  if (here) return SAY.checkinHere(place.name);
  if (denied && !coords) return 'Location is off. Turn it on in Settings to check in here.';
  const { distanceMeters: d, gpsAccuracyMeters: a } = measureCheckin(coords, place);
  if (d == null) return `When you're at ${place.name}, you can check in here.`;
  if (!lab && (a == null || a > maxAccuracyFor(place))) return 'Your location is too rough right now. Hold on a moment.';
  const away = formatDistance(roundAway(d), units);
  if (d > 1000) return `You're about ${away} away. Head there to check in.`;
  return `You're about ${away} away. Walk a little closer to check in.`;
}

// Why CheckInButton is off at the place, in its own terms (the same tests
// it makes: an account, Firebase, CheckInButton's checkinBlockReason), or
// null when it works.
function buttonBlockWhy({ target, user, firebaseEnabled, coords }) {
  if (!firebaseEnabled) return "Checking in isn't available right now.";
  if (!user) return 'Sign in to check in here.';
  const hasPosition = target.lat != null && target.lng != null;
  const reason = hasPosition ? checkinBlockReason(coords, target, { anywhere: checksInAnywhere(user) }) : null;
  return reason ? BLOCK_MESSAGES[reason] : null;
}

// Where the check-in puts you. Onboarding's first check-in by a guest: the
// points wait for sign-up, so it says what's next instead of a rank.
// Anywhere else (the Itinerary +, a preview) it never asks to sign up: with
// no rank to read (a guest, no account, the lab) it shows the board's own
// positive lines, and the lab never reads a rank there.
const NO_RANKS = { city: null, global: null };
function Ranks({ uid, guest, first, lab, regionId, cityLabel }) {
  const [ranks, setRanks] = useState(null);
  const guestNote = first && (guest || !uid);
  const noRead = guest || !uid || (lab && !first);
  useEffect(() => {
    if (noRead) return undefined;
    let cancelled = false;
    firstWinRanks(uid, regionId)
      .then((r) => !cancelled && setRanks(r))
      .catch(() => !cancelled && setRanks({ city: null, global: null }));
    return () => {
      cancelled = true;
    };
  }, [uid, noRead, regionId]);
  if (guestNote) return <p className="oof-ranks-note">{SAY.guestRanks}</p>;
  const shown = noRead ? NO_RANKS : ranks;
  if (!shown) return <ul className="oof-ranks" aria-busy="true" />;
  return (
    <ul className="oof-ranks" aria-label="Your rank this week">
      <li>
        <span className="oof-rank-label">{cityLabel}</span>
        <span className="oof-rank-value">{shown.city ? `#${shown.city}` : "You're on the board"}</span>
      </li>
      <li>
        <span className="oof-rank-label">Global</span>
        <span className="oof-rank-value">{shown.global ? `#${shown.global}` : 'Climbing'}</span>
      </li>
    </ul>
  );
}

export default function TripCheckinStep({
  trip,
  mode = 'real',
  pretendAtPlace = false,
  uid = null,
  guest = false,
  first = false,
  showReviewAsk = false,
  onWon,
  initialWin = null,
  onDone,
  onSkip,
  onPlanTrip,
  onOpenDirections,
  note = () => {},
  onClose,
  onGoBack = null,
  steady = false,
  className = '',
  titleRef,
}) {
  const { coords, error: geoError } = useGeo();
  const { units } = useUnits();
  // Checked-in stops are green on the map (owner, 2027-01-01). Read softly:
  // the lab's pretend check-in runs with no check-in provider.
  const claimedMap = useContext(CheckInContext)?.claimedMap || null;
  const [win, setWin] = useState(initialWin);
  const [phase, setPhase] = useState(initialWin ? 'won' : 'go');
  // Each phase is its own screen for the fit-to-screen net.
  useFitPhase(`checkin-${phase}`);
  const [reviewed, setReviewed] = useState(null);
  const stops = useMemo(() => trip?.stops || [], [trip]);
  const firstStop = stops[0] || null;
  const origin = coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lng) ? coords : null;
  const route = useFirstStopRoute(origin, firstStop, steady);
  const city = cityName({ label: trip?.cityLabel || '' }) || 'your city';
  const rootClass = `oof ${className}`.trim();
  const title = first ? SAY.checkinTitle : TRIP_SAY.title;
  // The X, where the builder's sits: its own 44 pt row, right side.
  const top = onClose ? (
    <div className="oof-top">
      <CloseButton onClick={onClose} />
    </div>
  ) : null;

  // Where you can check in. Real: a trip stop you're at, else any place
  // you're at (inside its radius with a usable fix). The lab: the trip stop
  // nearest you, when inside its radius or pretending to be.
  // Held steady (lib/steadyPresence.js): arriving takes being inside the
  // radius with a usable fix; leaving takes a clear move away that lasts
  // 3 s, so GPS drift never flips it.
  const tripPlaces = useMemo(() => stops.map((s) => getLandmark(s.regionId, s.id) || s), [stops]);
  const nearest = nearestStop(stops, origin);
  const findReal = useCallback(
    (c) => (c ? (placesNearby(c, tripPlaces, 1)[0] || placesNearby(c, ALL_LANDMARKS, 1)[0])?.landmark || null : null),
    [tripPlaces]
  );
  const findLab = (c) => {
    const n = nearestStop(stops, c && Number.isFinite(c.lat) ? c : null);
    if (!n) return null;
    return pretendAtPlace || (n.meters != null && n.meters <= radiusFor(n.place)) ? n.place : null;
  };
  const awayLab = (c, place) => {
    if (pretendAtPlace) return false;
    const { distanceMeters: d } = measureCheckin(c, place);
    return d == null || d > radiusFor(place) + LEAVE_EXTRA_METERS;
  };
  const presence = useSteadyPresence(coords, {
    find: !steady ? () => null : mode === 'lab' ? findLab : findReal,
    ...(mode === 'lab' ? { away: awayLab } : {}),
    key: `${steady}|${mode}|${pretendAtPlace}|${stops.map((s) => s.id).join(',')}`,
  });
  // Elsewhere (the Itinerary +, not steady): the hard cut, as before.
  const realTarget = useMemo(() => (mode !== 'real' || steady || !coords ? null : findReal(coords)), [mode, steady, coords, findReal]);
  const labHere = mode === 'lab' && !steady && !!nearest && (pretendAtPlace || (nearest.meters != null && nearest.meters <= radiusFor(nearest.place)));
  const target = steady ? presence.place : mode === 'lab' ? (labHere ? nearest.place : null) : realTarget;
  const here = steady ? presence.here : !!target;
  const why = checkinWhy({ here, place: target || nearest?.place || firstStop, coords, units, denied: geoError === LOCATION_DENIED_MESSAGE, lab: mode === 'lab' });

  const handleWin = (w) => {
    setWin(w);
    setPhase('won');
    onWon?.(w);
    note(`Checked in at ${w.place.name}, +${w.points}${mode === 'lab' ? ' (pretend)' : ''}`);
  };

  if (!firstStop) {
    return (
      <div className={rootClass}>
        {top}
        <h1 className="oof-title" ref={titleRef} tabIndex={-1}>
          {title}
        </h1>
        <MaprLine>Plan your first trip and I'll take you to its first stop.</MaprLine>
        <GoBackRow onBack={onGoBack}>
          <Primary onClick={() => onPlanTrip?.('No trip yet: back to the planner')}>Plan my trip</Primary>
        </GoBackRow>
      </div>
    );
  }

  if (phase === 'won') {
    return (
      <div className={`${rootClass} oof-win`}>
        {top}
        <h1 className="oof-title" ref={titleRef} tabIndex={-1}>
          {SAY.checkinWin}
        </h1>
        {win.place?.name && <p className="oof-win-place">{win.place.name}</p>}
        {win.points > 0 && <p className="oof-points">+{win.points} Points</p>}
        {win.points > 0 && win.heldUnverified && <p className="oof-ranks-note">Verify your email to collect your points.</p>}
        <Ranks uid={uid} guest={guest} first={first} lab={mode === 'lab'} regionId={win.place.regionId || win.place.region || trip.regionId} cityLabel={city} />
        <div className="oof-foot">
          <GoBackRow onBack={onGoBack}>
            <Primary
              onClick={() => {
                note('Compete on the Leaderboard');
                if (showReviewAsk) setPhase('review');
                else onDone?.({ win, why: 'Compete on the Leaderboard', leaderboard: true });
              }}
            >
              {SAY.compete}
            </Primary>
          </GoBackRow>
          {!showReviewAsk && <Secondary onClick={() => onDone?.({ win, why: 'Done', leaderboard: false })}>Done</Secondary>}
        </div>
      </div>
    );
  }

  if (phase === 'review') {
    // At the peak, right after the win (owner, 2026-11-15): Apple's own
    // review prompt, nothing of ours. Apple decides if it shows. On the web
    // there's no prompt: the lab says what would happen, the real flow
    // just goes on.
    const done = (why) => onDone?.({ win, why, leaderboard: false });
    // Go Back (onboarding): "Checked In!" again, the win kept.
    const backToWin = onGoBack
      ? () => {
          note('Go Back: Checked In!');
          setReviewed(null);
          setPhase('won');
        }
      : null;
    const ask = async () => {
      const r = await requestAppReview();
      note(r.shown ? "Asked Apple's review prompt (Apple decides if it shows)" : `Leave a review: Apple's prompt would open here (${r.reason === 'web' ? 'not on the web' : 'not available'})`);
      if (mode === 'lab' && !r.shown) setReviewed('previewed');
      else done('Asked for a review');
    };
    return (
      <div className={rootClass}>
        {top}
        <MaprLine>{reviewed ? SAY.reviewThanks : SAY.review}</MaprLine>
        {reviewed === 'previewed' && (
          <p className="oof-note" role="note">
            {SAY.reviewPreviewNote}
          </p>
        )}
        <div className="oof-foot">
          {reviewed ? (
            <GoBackRow onBack={backToWin}>
              <Primary onClick={() => done('After the review ask')}>Next</Primary>
            </GoBackRow>
          ) : (
            <>
              <GoBackRow onBack={backToWin}>
                <Primary onClick={ask}>Leave a review</Primary>
              </GoBackRow>
              <Secondary onClick={() => done('Not now on the review ask')}>Not now</Secondary>
            </>
          )}
        </div>
      </div>
    );
  }

  const meta = route && (
    <span className="oof-stop-meta">
      {legLabel(route.minutes, route.mode)} · {formatDistance(route.meters, units)}
    </span>
  );
  return (
    <div className={rootClass}>
      {top}
      <h1 className="oof-title" ref={titleRef} tabIndex={-1}>
        {title}
      </h1>
      <p className="oof-sub">{trip.name}</p>
      {/* Onboarding: Mapr's line stays put, and "You're at ..." is the
          check-in's own line. Elsewhere it changes, as before. */}
      <MaprLine>{target && !steady ? SAY.checkinHere(target.name) : first ? SAY.checkinHead(firstStop.name) : TRIP_SAY.head(firstStop.name)}</MaprLine>
      {steady ? (
        <LoadPiece chunk={firstStopMapChunk} boxClass="oof-map oof-map-loading" steady stops={stops} origin={origin} path={route?.path || null} claimedMap={claimedMap} />
      ) : (
        <Suspense fallback={<div className="oof-map oof-map-loading" aria-hidden="true" />}>
          <OnboardingFirstStopMap stops={stops} origin={origin} path={route?.path || null} claimedMap={claimedMap} />
        </Suspense>
      )}
      <div className="oof-stop">
        <span className="oof-stop-num">1</span>
        <span className="oof-stop-text">
          <span className="oof-stop-name">{firstStop.name}</span>
          {/* Onboarding: its room is kept, so the time and distance arriving
              or changing never moves anything. */}
          {steady ? <span className="oof-stop-meta-slot">{meta}</span> : meta}
        </span>
        {onOpenDirections ? (
          <button type="button" className="oof-directions" onClick={() => onOpenDirections(trip)}>
            Open directions
          </button>
        ) : (
          <a className="oof-directions" href={mapsDeepLink(firstStop.name, firstStop.lat, firstStop.lng)} target="_blank" rel="noopener noreferrer">
            Directions
          </a>
        )}
      </div>
      {mode === 'real' ? (
        <RealCheckinAction target={target} here={here} why={why} steady={steady} onWin={handleWin} />
      ) : (
        (steady || target) && <LabCheckinAction target={target} here={here} why={why} steady={steady} onWin={handleWin} />
      )}
      <div className="oof-foot">
        <GoBackRow onBack={onGoBack}>
          <Secondary onClick={() => onSkip?.(`Not there yet; ${firstStop.name} waits in the trip`)}>Not there yet</Secondary>
        </GoBackRow>
      </div>
    </div>
  );
}
