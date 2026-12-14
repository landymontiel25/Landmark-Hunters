import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { MaprLine } from '../NewUI';
import CheckInButton from '../CheckInButton';
import CloseButton from './CloseButton';
import { GoBackRow } from '../GoBack';
import { useGeo } from '../../lib/GeoContext';
import { useUnits, formatDistance } from '../../lib/UnitsContext';
import { useCheckIn } from '../../lib/useCheckIn';
import { ALL_LANDMARKS, getLandmark } from '../../data/regions';
import { placesNearby } from '../../lib/firstCheckIn';
import { radiusFor } from '../../lib/checkinRules';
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

const OnboardingFirstStopMap = lazy(() => import('../OnboardingFirstStopMap'));

// Walk when the first stop is close, else drive (the directions service's
// own default split, api/directions.js).
const WALK_METERS = 1200;

// The words when it isn't the first check-in.
const TRIP_SAY = {
  title: 'Check in',
  head: (name) => `Head to ${name}. When you're there, check in and I'll add your points.`,
};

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
  className = '',
  titleRef,
}) {
  const { coords } = useGeo();
  const { units } = useUnits();
  const [win, setWin] = useState(initialWin);
  const [phase, setPhase] = useState(initialWin ? 'won' : 'go');
  const [reviewed, setReviewed] = useState(null);
  const stops = useMemo(() => trip?.stops || [], [trip]);
  const firstStop = stops[0] || null;
  const origin = coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lng) ? coords : null;
  const route = useFirstStopRoute(origin, firstStop);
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
  const tripPlaces = useMemo(() => stops.map((s) => getLandmark(s.regionId, s.id) || s), [stops]);
  const realTarget = useMemo(() => {
    if (mode !== 'real' || !coords) return null;
    return (placesNearby(coords, tripPlaces, 1)[0] || placesNearby(coords, ALL_LANDMARKS, 1)[0])?.landmark || null;
  }, [mode, coords, tripPlaces]);
  const nearest = nearestStop(stops, origin);
  const labHere = mode === 'lab' && !!nearest && (pretendAtPlace || (nearest.meters != null && nearest.meters <= radiusFor(nearest.place)));
  const target = mode === 'lab' ? (labHere ? nearest.place : null) : realTarget;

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

  return (
    <div className={rootClass}>
      {top}
      <h1 className="oof-title" ref={titleRef} tabIndex={-1}>
        {title}
      </h1>
      <p className="oof-sub">{trip.name}</p>
      <MaprLine>{target ? SAY.checkinHere(target.name) : first ? SAY.checkinHead(firstStop.name) : TRIP_SAY.head(firstStop.name)}</MaprLine>
      <Suspense fallback={<div className="oof-map oof-map-loading" aria-hidden="true" />}>
        <OnboardingFirstStopMap stops={stops} origin={origin} path={route?.path || null} />
      </Suspense>
      <div className="oof-stop">
        <span className="oof-stop-num">1</span>
        <span className="oof-stop-text">
          <span className="oof-stop-name">{firstStop.name}</span>
          {route && (
            <span className="oof-stop-meta">
              {legLabel(route.minutes, route.mode)} · {formatDistance(route.meters, units)}
            </span>
          )}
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
      {mode === 'real' ? <RealCheckinAction target={target} onWin={handleWin} /> : target && <LabCheckinAction target={target} onWin={handleWin} />}
      <div className="oof-foot">
        <GoBackRow onBack={onGoBack}>
          <Secondary onClick={() => onSkip?.(`Not there yet; ${firstStop.name} waits in the trip`)}>Not there yet</Secondary>
        </GoBackRow>
      </div>
    </div>
  );
}
