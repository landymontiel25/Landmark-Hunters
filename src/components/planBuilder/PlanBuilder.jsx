import { Fragment, lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import RegionSearch from '../RegionSearch';
import LandmarkThumb from '../LandmarkThumb';
import LocationAutocomplete from '../LocationAutocomplete';
import { MaprLine } from '../NewUI';
import TripCheckinStep from './TripCheckinStep';
import CloseButton from './CloseButton';
import LandmarkSummarySheet from './LandmarkSummarySheet';
import { GoBackButton, GoBackRow } from '../GoBack';
import GoogleRatingLine from '../ratings/GoogleRatingLine';
import LoadPiece from '../LoadPiece';
import ForwardReason from '../ForwardReason';
import { useGeo } from '../../lib/GeoContext';
import { usePlacePacksVersion } from '../../lib/placePacks';
import { usePageRatings, ratingKey } from '../../lib/usePageRatings';
import { TOP_WAIT_MS } from '../../lib/useTopRatings';
import { LOOKUP_DELAY_MS } from '../../lib/landmarkRatings';
import { RATINGS_FLAGS, googleAnswerProps } from '../../lib/ratingSources';
import { filterPicker } from '../../lib/pickerSearch';
import { useReopenKey } from '../../lib/glassMotion';
import { success as hapticSuccess } from '../../lib/haptics';
import { usePulseOnChange } from '../../lib/pulse';
import { planMapChunk } from '../../lib/onboardingChunks';
import { useSteadyOrigin } from '../../lib/steadyPresence';
import { legLabel } from '../../lib/travelModes';
import { cityById } from '../../screens/officialOnboardingSteps';
import {
  PLAN_CITIES,
  PLAN_STEPS,
  buildTrip,
  categoriesFor,
  cityCover,
  durationLabel,
  isNearTrip,
  nextStartTime,
  planCityFor,
  planStops,
  planSummary,
  recommendedLandmarks,
} from '../../lib/planBuilder';
import './PlanBuilder.css';

// The trip plan builder (owner's dad's design, 2026-12-06), in the app's own
// design language (docs/design-language.md): where you're going, what you
// want to explore, the landmarks, then the plan. One builder for onboarding,
// the Itinerary and the Test tab. It never saves or navigates: "Start Your
// Visit" hands the trip to the host (onStart). The words live here.
//
// withCheckin (the Itinerary +, 2026-12-07): a fifth step after "Start Your
// Visit", the check-in at the first stop (TripCheckinStep, given the trip
// and checkinProps). Back from it returns to the plan. Onboarding keeps the
// four screens: it has its own check-in step.
//
// onGoBack (onboarding, 2026-12-11): Go Back, left of the foot's button on
// every step (the city step has only Go Back). It goes to the builder's
// previous step, the same as Back up top; on the city step it calls
// onGoBack, the host's previous screen. Without it, no Go Back.
//
// initialState, onStateChange (onboarding, 2026-12-14): the builder's
// choices (city, step, categories, picks, start time, start place) are
// reported as they change, and a builder opened again with them picks up
// where it was. Onboarding's Go Back from the pitch or the check-in
// unmounts it, and the traveler's picks must survive that.
//
// lead (the Itinerary, 2026-12-07): an optional short line above "Where are
// you going?" on the city screen.
//
// onClose (owner, 2026-12-08): the X, top right on every step (the check-in
// too), opposite Back. It quits at once; nothing is saved unless "Start Your
// Visit" already handed the trip over.
//
// The plan's first stop is the pick nearest you (GeoContext's fix). With no
// fix (denied or unavailable), or one more than 50 km from every pick, the
// plan asks where you're starting from and orders from there; until then it
// keeps the usual order. It never asks for location permission itself.
// While the fix is still loading the question waits, but only for a few
// seconds on the plan: an unanswered location prompt can keep it loading for
// good. A near fix that lands later still wins unless you've picked a start.
// A start you picked is stop 1 of the plan, in the list and on the map
// (owner, 2026-12-14), and the stops count on from 2; the fix never is.

// Leaflet only loads once someone reaches the plan. Onboarding (steady)
// warms it as it opens, and a failed download shows its own "Try again" in
// the map's place (LoadPiece), never a crash. Elsewhere: React's lazy.
const PlanMap = lazy(() => import('./PlanMap'));

const MAPR = {
  city: "Tell me where you're headed and I'll help you plan it.",
  categories: "Pick what you're into and I'll find the places that fit.",
  pick: "I put the places I'd start with at the top.",
  plan: "I put your stops in an order that keeps the travel short.",
};

const startCity = (id) => (id ? cityById(id) || planCityFor(id) : null);

function Chevron() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Check() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CityCard({ city, onPick }) {
  const catalog = usePlacePacksVersion();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const cover = useMemo(() => cityCover(city), [city, catalog]);
  return (
    <button type="button" className="pb-city" onClick={() => onPick(city)}>
      <span className="pb-city-photo" aria-hidden="true">
        {/* The city's name sits on the photo's bottom edge, so its Commons
            credit is the (c) badge, top-right (theme.css). */}
        {cover && <LandmarkThumb landmark={cover} width="100%" height={112} creditPlacement="badge-top" />}
      </span>
      <span className="pb-city-name">{city.label}</span>
    </button>
  );
}

const CHECKIN_STEPS = [...PLAN_STEPS, 'checkin'];

// GPS jitter must not rebuild the plan: about 100 m is close enough. In
// onboarding (steady) the fix is also kept until you've moved more than
// this (useSteadyOrigin).
const STEADY_ORIGIN_METERS = 250;
const roundCoord = (n) => Math.round(n * 1000) / 1000;

// Why Next is off, in plain words, beside it (owner, 2026-12-16).
const NEXT_WHY = {
  categories: 'Choose at least one to go on.',
  pick: 'Pick at least one landmark to go on.',
};

// How long the plan waits on a loading fix before asking where you start.
const START_GRACE_MS = 4000;

// The pick step (owner, 2026-12-16): every landmark for the city and the
// categories, the recommended ones first, with a search under Mapr's line
// that narrows them by name as you type (lib/pickerSearch.js). A city can
// have over a thousand, so the cards come PICK_PAGE at a time as you near
// the end, and Google's line is looked up only for the cards that have come
// near the screen, each once (usePageRatings), never the whole list. The
// cards that come near together are one batch, and a batch's lines show
// together (owner, 2026-12-08: not tile by tile), once every one is
// answered or TOP_WAIT_MS has passed, as useListGoogleRatings does for a
// whole list; after that a late answer still lands. Picks
// are kept by id: a search never drops one, and the trip takes them in the
// list's order, whatever was searched.
const PICK_PAGE = 24;
// How far ahead of the screen a card counts as near (its line is looked
// up) and the next page is added.
const PICK_AHEAD = '600px';
// Onboarding's card photo height, the same on every phone (never scaled):
// 3 rows of cards fit a 390x844 screen once the title scrolls away
// (PlanBuilder.css has the sums).
const PICK_PHOTO_H = 90;
// No IntersectionObserver (old browsers, tests): every card shown counts as
// near, and "Show more places" adds the next page.
const NO_IO = typeof IntersectionObserver === 'undefined';
const LINE_OFF = { status: 'off', google: null };
const LINE_LOADING = { status: 'loading', google: null };
const NO_PLACES = [];

// What the pick list scrolls in: its nearest scrolling ancestor (the step's
// body in onboarding), else the page (null).
function scrollParent(node) {
  for (let el = node?.parentElement; el && el !== document.body; el = el.parentElement) {
    const { overflowY } = getComputedStyle(el);
    if (overflowY === 'auto' || overflowY === 'scroll') return el;
  }
  return null;
}

function ClearIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="currentColor" opacity="0.35" />
      <path d="M8.5 8.5l7 7M15.5 8.5l-7 7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export default function PlanBuilder({
  mode = 'onboarding',
  initialCityId,
  initialState = null,
  onStateChange,
  onStart,
  onClose,
  onGoBack,
  onStepChange,
  withCheckin = false,
  checkinProps = {},
  lead,
  // Onboarding only (owner, 2026-12-16): a steady origin, Next's reason
  // line, a map that retries, and big photo cards on the pick step. The
  // Itinerary's planner is as before.
  steady = false,
}) {
  const catalog = usePlacePacksVersion();
  const { coords, loading: locating } = useGeo();
  const steps = withCheckin ? CHECKIN_STEPS : PLAN_STEPS;
  // Opened again with its earlier choices (initialState): as it was left,
  // on the step the host asks for. Never past the plan.
  const kept = initialState;
  const [city, setCity] = useState(() => (kept ? kept.city || null : startCity(initialCityId)));
  const [step, setStep] = useState(() =>
    kept ? (kept.city ? Math.min(Math.max(0, kept.step || 0), PLAN_STEPS.length - 1) : 0) : startCity(initialCityId) ? 1 : 0
  );
  const [categoryIds, setCategoryIds] = useState(() => kept?.categoryIds || []);
  const [pickedIds, setPickedIds] = useState(() => kept?.pickedIds || []);
  const [startAt, setStartAt] = useState(() => kept?.startAt || null);
  // The landmark whose quick summary is open (pick step).
  const [peekId, setPeekId] = useState(null);
  // The pick step's search (not kept: Back or Next clears it), how many
  // pages of cards show for this list, and the cards that have come near
  // the screen (their Google line is looked up), in batches: byId is the
  // card's batch, batches[n] { ids, at } its cards and when they came.
  const [query, setQuery] = useState('');
  const [pageCount, setPageCount] = useState({ key: '', n: 1 });
  const [near, setNear] = useState(() => ({ byId: new Map(), batches: [] }));
  // The batches whose wait (TOP_WAIT_MS) ran out.
  const [lateBatches, setLateBatches] = useState(() => new Set());
  const addNear = (ids) =>
    setNear((cur) => {
      const fresh = [...new Set(ids.map(String))].filter((id) => !cur.byId.has(id));
      if (!fresh.length) return cur;
      const n = cur.batches.length;
      const byId = new Map(cur.byId);
      for (const id of fresh) byId.set(id, n);
      return { byId, batches: [...cur.batches, { ids: fresh, at: Date.now() }] };
    });
  // A fresh summary sheet on every open, so a tap during the last one's
  // slide-out opens it instead of being lost (lib/glassMotion.js).
  const [peekKey, reopenPeek] = useReopenKey();
  // With no location: where you said you're starting from.
  const [startText, setStartText] = useState(() => kept?.startText || '');
  const [startFrom, setStartFrom] = useState(() => kept?.startFrom || null);
  // The plan waited out the grace period with the fix still loading.
  const [waitedForFix, setWaitedForFix] = useState(false);
  // The trip "Start Your Visit" handed over, for the check-in step.
  const [started, setStarted] = useState(null);
  const stepId = steps[step];

  const titleRef = useRef(null);
  const rootRef = useRef(null);
  const searchRef = useRef(null);
  const bodyRef = useRef(null);
  const listRef = useRef(null);
  const moreRef = useRef(null);
  const pickSearchRef = useRef(null);
  const mounted = useRef(false);
  // Each "Start Your Visit" (the trip is saved): the check-in step's title
  // pulses once as it shows. Not on a Back and forward without a new start.
  const [startedAt, setStartedAt] = useState(null);
  usePulseOnChange(titleRef, startedAt);
  const stepChange = useRef(onStepChange);
  stepChange.current = onStepChange;
  const stateChange = useRef(onStateChange);
  stateChange.current = onStateChange;

  // The choices, for the host to keep (initialState next time). Only the
  // builder's own four steps: the Itinerary's check-in isn't a choice.
  useEffect(() => {
    if (step >= PLAN_STEPS.length) return;
    stateChange.current?.({ city, step, categoryIds, pickedIds, startAt, startText, startFrom });
  }, [city, step, categoryIds, pickedIds, startAt, startText, startFrom]);

  useEffect(() => {
    stepChange.current?.(stepId);
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    // A new screen starts at its top, and VoiceOver lands on its title.
    rootRef.current?.scrollTo?.(0, 0);
    bodyRef.current?.scrollTo?.(0, 0);
    titleRef.current?.focus({ preventScroll: true });
  }, [stepId]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const categories = useMemo(() => categoriesFor(city), [city, catalog]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const options = useMemo(() => recommendedLandmarks(city, categoryIds, { limit: Infinity }), [city, categoryIds, catalog]);
  const pickedSet = useMemo(() => new Set(pickedIds), [pickedIds]);
  const picks = useMemo(() => options.filter((l) => pickedSet.has(l.id)), [options, pickedSet]);
  const peek = peekId ? options.find((l) => l.id === peekId) : null;
  // The cards the search leaves, a page at a time (PICK_PAGE).
  const found = useMemo(() => filterPicker(options, query), [options, query]);
  const listKey = `${city?.id || ''}|${categoryIds.join(',')}|${query}`;
  const pages = pageCount.key === listKey ? pageCount.n : 1;
  const shownPicks = found.slice(0, pages * PICK_PAGE);
  const hasMore = shownPicks.length < found.length;
  const showMore = () => setPageCount((c) => ({ key: listKey, n: (c.key === listKey ? c.n : 1) + 1 }));
  const shownSig = `${listKey}|${shownPicks.length}`;
  // Cards near the screen count as near (and the next page comes) before
  // you reach them: one observer for the cards and the end of the list.
  useEffect(() => {
    const list = listRef.current;
    if (stepId !== 'pick' || NO_IO || !list) return undefined;
    const io = new IntersectionObserver(
      (entries) => {
        const seen = [];
        let end = false;
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          if (e.target === moreRef.current) end = true;
          else if (e.target.dataset.pickId) seen.push(e.target.dataset.pickId);
        }
        if (seen.length) addNear(seen);
        if (end) showMore();
      },
      { root: scrollParent(list), rootMargin: `${PICK_AHEAD} 0px` }
    );
    list.querySelectorAll('[data-pick-id]').forEach((n) => io.observe(n));
    if (moreRef.current) io.observe(moreRef.current);
    return () => io.disconnect();
    // shownSig captures the cards shown (and showMore's list).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepId, shownSig]);
  // Google's line on the cards, the quick summary and the plan's stops
  // (owner, 2026-12-08): looked up for the picks and the cards that came
  // near the screen, each once, the ones on screen first. The plan's stops
  // are picks, so they cost no second call, and a search that hides a card
  // keeps its answer. While you type, only what you stop on is looked up.
  // Nothing is saved (the Test tab's lab mode included): the answers stay
  // in memory.
  // Without an observer the cards shown are the batch; the picks always
  // count (a plan reopened with picks from far down the list).
  const pickSig = picks.map((l) => l.id).join('|');
  useEffect(() => {
    if (stepId !== 'pick' && stepId !== 'plan') return;
    addNear([...(NO_IO && stepId === 'pick' ? shownPicks : []), ...picks].map((l) => l.id));
    // shownSig and pickSig capture the cards and the picks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepId, shownSig, pickSig]);
  const nearList = useMemo(() => options.filter((l) => near.byId.has(String(l.id))), [options, near]);
  const ratingList = [...picks, ...nearList.filter((l) => !pickedSet.has(l.id))];
  const ratingsOn = (stepId === 'pick' || stepId === 'plan') && RATINGS_FLAGS.cardLine;
  const ratings = usePageRatings(ratingList, NO_PLACES, ratingsOn, { delayMs: query ? LOOKUP_DELAY_MS : 0 });
  // Each batch's wait, counted from when it came near.
  useEffect(() => {
    if (!ratingsOn) return undefined;
    const timers = near.batches.map((b, n) =>
      lateBatches.has(n) ? null : setTimeout(() => setLateBatches((cur) => new Set(cur).add(n)), Math.max(0, b.at + TOP_WAIT_MS - Date.now()))
    );
    return () => timers.forEach((t) => t && clearTimeout(t));
  }, [ratingsOn, near, lateBatches]);
  const optionById = useMemo(() => new Map(options.map((l) => [String(l.id), l])), [options]);
  const answered = (id) => {
    const l = optionById.get(id);
    return !l || !(l.regionId ?? l.region) || !!ratings[ratingKey(l)];
  };
  const shownBatches = new Set(near.batches.map((b, n) => (lateBatches.has(n) || b.ids.every(answered) ? n : -1)));
  const lineFor = (place) => {
    if (!ratingsOn || !place?.id || !(place.regionId ?? place.region)) return LINE_OFF;
    // Its batch's lines show together.
    if (!shownBatches.has(near.byId.get(String(place.id)))) return LINE_LOADING;
    const sources = ratings[ratingKey(place)];
    return sources ? googleAnswerProps(sources) : LINE_LOADING;
  };
  // A fix far from the trip (planning Miami from Philadelphia) counts as none.
  const hasFix = isNearTrip(coords, picks);
  const keptFix = useSteadyOrigin(steady && hasFix ? coords : null, STEADY_ORIGIN_METERS);
  const from = steady ? keptFix : hasFix ? coords : null;
  const gpsLat = from ? roundCoord(from.lat) : null;
  const gpsLng = from ? roundCoord(from.lng) : null;
  // A start you chose wins over the fix (and is stop 1); else where you
  // are; else none.
  const trip = useMemo(
    () =>
      stepId === 'plan' && city
        ? buildTrip({
            mode,
            city,
            categoryIds,
            picks,
            startAt: startAt || nextStartTime(),
            origin: gpsLat == null ? null : { lat: gpsLat, lng: gpsLng },
            start: startFrom,
          })
        : null,
    [stepId, mode, city, categoryIds, picks, startAt, gpsLat, gpsLng, startFrom]
  );
  useEffect(() => {
    if (stepId !== 'plan' || !locating || hasFix || waitedForFix) return undefined;
    const t = setTimeout(() => setWaitedForFix(true), START_GRACE_MS);
    return () => clearTimeout(t);
  }, [stepId, locating, hasFix, waitedForFix]);
  // Shown with no fix, and kept while you're using it.
  const askStart = (!locating || waitedForFix) && (!hasFix || !!startFrom || startText !== '');

  const chooseCity = (next) => {
    if (!next) return;
    if (next.id !== city?.id) {
      setCategoryIds([]);
      setPickedIds([]);
      setStartText('');
      setStartFrom(null);
    }
    setCity(next);
    setStep(1);
  };
  const toggle = (list, setList, id) => setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const canNext = stepId === 'categories' ? categoryIds.length > 0 : stepId === 'pick' ? picks.length > 0 : false;
  const goNext = () => {
    if (!canNext) return;
    setQuery('');
    if (stepId === 'pick') setStartAt(nextStartTime());
    setStep((s) => Math.min(s + 1, PLAN_STEPS.length - 1));
  };
  const startVisit = () => {
    onStart?.(trip);
    // The trip's saved: one success buzz, here for every host.
    hapticSuccess();
    if (!withCheckin) return;
    setStarted(trip);
    setStartedAt(Date.now());
    setStep(PLAN_STEPS.length);
  };
  const goBack = () => {
    setQuery('');
    setStep((s) => Math.max(0, s - 1));
  };
  // Go Back: the step before, or past the first one, the host's screen.
  const goBackBtn = onGoBack ? (step > 0 ? goBack : onGoBack) : null;

  const where = city?.label || '';
  const travelBy = trip?.travelMode;
  const numbered = planStops(trip);

  return (
    <div className="pb" data-mode={mode} data-step={stepId} ref={rootRef}>
      <div className="pb-top">
        {step > 0 ? (
          <button type="button" className="pb-back" onClick={goBack} aria-label="Back">
            <Chevron />
            <span>Back</span>
          </button>
        ) : (
          <span className="pb-top-spacer" />
        )}
        <div
          className="pb-progress"
          role="progressbar"
          aria-label={`Step ${step + 1} of ${steps.length}`}
          aria-valuemin={1}
          aria-valuemax={steps.length}
          aria-valuenow={step + 1}
        >
          {steps.map((id, i) => (
            <span key={id} className={`pb-progress-seg ${i <= step ? 'is-on' : ''}`} />
          ))}
        </div>
        {onClose ? (
          <CloseButton onClick={onClose} />
        ) : (
          <span className="pb-top-spacer" />
        )}
      </div>

      {stepId === 'checkin' && started && <TripCheckinStep {...checkinProps} trip={started} className="pb-checkin" titleRef={titleRef} />}

      <div className="pb-body" hidden={stepId === 'checkin'} ref={bodyRef}>
        {stepId === 'city' && (
          <>
            {lead && <p className="pb-lead">{lead}</p>}
            <h1 className="pb-title" ref={titleRef} tabIndex={-1}>
              Where are you going?
            </h1>
            <MaprLine>{MAPR.city}</MaprLine>
            <div className="pb-search" ref={searchRef}>
              <RegionSearch region={null} onSelect={(r) => chooseCity(planCityFor(r?.id))} placeholder="Search for another city" />
            </div>
            <div className="pb-cities">
              {PLAN_CITIES.map((c) => (
                <CityCard key={c.id} city={c} onPick={chooseCity} />
              ))}
              {/* Any other app city: opens the search above (focusing it
                  opens its list). */}
              <button
                type="button"
                className="pb-city pb-city-other"
                onClick={() => {
                  const input = searchRef.current?.querySelector('input');
                  input?.scrollIntoView?.({ block: 'center' });
                  input?.focus();
                }}
              >
                <span className="pb-city-name">Pick another city</span>
              </button>
            </div>
          </>
        )}

        {stepId === 'categories' && (
          <>
            <h1 className="pb-title" ref={titleRef} tabIndex={-1}>
              What do you want to explore in {where}?
            </h1>
            <p className="pb-sub">Choose one or more.</p>
            <MaprLine>{MAPR.categories}</MaprLine>
            <div className="pb-cats">
              {categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="pb-cat"
                  aria-pressed={categoryIds.includes(c.id)}
                  onClick={() => toggle(categoryIds, setCategoryIds, c.id)}
                >
                  <span className="pb-cat-icon" aria-hidden="true">
                    {c.icon}
                  </span>
                  <span className="pb-cat-label">{c.label}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {stepId === 'pick' && (
          <>
            <h1 className="pb-title" ref={titleRef} tabIndex={-1}>
              Pick the landmarks you want to visit.
            </h1>
            <p className="pb-sub">Recommended for {where}</p>
            <MaprLine mark="logo">{MAPR.pick}</MaprLine>
            {options.length > 0 && (
              <div className="pb-find" role="search">
                <label className="visually-hidden" htmlFor="pb-find-input">
                  Search places
                </label>
                <input
                  id="pb-find-input"
                  ref={pickSearchRef}
                  type="search"
                  placeholder="Search places"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  // Search shows as you type; Return just puts the keyboard away.
                  onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                />
                {query && (
                  <button
                    type="button"
                    className="pb-find-clear"
                    aria-label="Clear search"
                    onClick={() => {
                      setQuery('');
                      pickSearchRef.current?.focus();
                    }}
                  >
                    <ClearIcon />
                  </button>
                )}
              </div>
            )}
            {/* VoiceOver hears how many places the search leaves. */}
            <p className="visually-hidden" role="status">
              {query && found.length ? `${found.length} ${found.length === 1 ? 'place' : 'places'}` : ''}
            </p>
            {!options.length ? (
              <p className="pb-sub">Try another category.</p>
            ) : !found.length ? (
              <div className="pb-none">
                <p className="pb-sub">No places match “{query.trim()}”.</p>
                <button
                  type="button"
                  className="pb-secondary pb-none-clear"
                  onClick={() => {
                    setQuery('');
                    pickSearchRef.current?.focus();
                  }}
                >
                  Clear search
                </button>
              </div>
            ) : (
              <>
                <ul className="pb-picks" ref={listRef}>
                  {shownPicks.map((l) => {
                    const on = pickedSet.has(l.id);
                    return (
                      <li key={l.id} className={`pb-pick${on ? ' is-on' : ''}`} data-pick-id={l.id}>
                        {/* The card opens the quick summary; the circle picks. */}
                        <button
                          type="button"
                          className="pb-pick-open"
                          aria-haspopup="dialog"
                          onClick={() => {
                            setPeekId(l.id);
                            reopenPeek();
                          }}
                        >
                          <span className="pb-pick-photo" aria-hidden="true">
                            {/* Onboarding's cards: the photo across the card,
                                at its real size so it stays sharp. */}
                            {steady ? <LandmarkThumb landmark={l} width="100%" height={PICK_PHOTO_H} /> : <LandmarkThumb landmark={l} size={56} />}
                          </span>
                          <span className="pb-pick-text">
                            <span className="pb-pick-name">{l.name}</span>
                            <span className="pb-pick-meta">~{durationLabel(Number(l.typicalMinutes) || 45)}</span>
                            {/* Google's line under the time, in the text
                                column (plain text, nothing to tap). */}
                            <GoogleRatingLine compact className="pb-pick-rating" {...lineFor(l)} />
                          </span>
                        </button>
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={on}
                          aria-label={`Add ${l.name}`}
                          className="pb-pick-check"
                          onClick={() => toggle(pickedIds, setPickedIds, l.id)}
                        >
                          <span className={`pb-box ${on ? 'is-on' : ''}`} aria-hidden="true">
                            {on && <Check />}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {/* Comes by itself as you scroll near it; a tap works too. */}
                {hasMore && (
                  <button type="button" className="pb-secondary pb-more" ref={moreRef} onClick={showMore}>
                    Show more places
                  </button>
                )}
              </>
            )}
            {peek && (
              <LandmarkSummarySheet
                key={`${peek.id}:${peekKey}`}
                landmark={peek}
                rating={lineFor(peek)}
                picked={pickedIds.includes(peek.id)}
                onToggle={() => toggle(pickedIds, setPickedIds, peek.id)}
                onClose={() => setPeekId(null)}
              />
            )}
          </>
        )}

        {stepId === 'plan' && trip && (
          <>
            <h1 className="pb-title" ref={titleRef} tabIndex={-1}>
              {mode === 'itinerary' ? `${where} trip` : 'Your First Trip'}
            </h1>
            <p className="pb-where">{where}</p>
            <p className="pb-summary">{planSummary(trip)}</p>
            <MaprLine>{MAPR.plan}</MaprLine>
            {askStart && (
              <div className="pb-start">
                <label className="pb-start-label" htmlFor="pb-start">
                  Where are you starting from?
                </label>
                <LocationAutocomplete
                  id="pb-start"
                  name="plan-start"
                  placeholder="An address, hotel or place"
                  value={startText}
                  regionId={city?.regions[0]}
                  onChange={(text) => {
                    setStartText(text);
                    setStartFrom(null);
                  }}
                  onSelect={(s) => {
                    if (!Number.isFinite(s?.lat) || !Number.isFinite(s?.lng)) return;
                    setStartText(s.primary || '');
                    setStartFrom({ name: s.primary || 'Your starting point', lat: s.lat, lng: s.lng });
                  }}
                />
              </div>
            )}
            {steady ? (
              <LoadPiece chunk={planMapChunk} boxClass="pb-map pb-map-loading" stops={trip.stops} start={trip.start} focusStart={startFrom} />
            ) : (
              <Suspense fallback={<div className="pb-map pb-map-loading" aria-hidden="true" />}>
                <PlanMap stops={trip.stops} start={trip.start} focusStart={startFrom} />
              </Suspense>
            )}
            <ol className="pb-stops">
              {numbered.entries.map((e) => {
                if (e.kind === 'start') {
                  return (
                    <li key={e.key} className="pb-stop pb-stop-start">
                      <span className="pb-stop-num">{e.n}</span>
                      <span className="pb-stop-text">
                        <span className="pb-stop-name">{e.name}</span>
                        <span className="pb-stop-time">Starting point · {trip.start.startLabel}</span>
                      </span>
                    </li>
                  );
                }
                const s = e.stop;
                const at = trip.schedule[e.index];
                return (
                  <Fragment key={e.key}>
                    {e.legMinutes > 0 && (
                      <li className="pb-leg" aria-hidden="true">
                        {legLabel(e.legMinutes, travelBy)}
                      </li>
                    )}
                    <li className="pb-stop">
                      <span className="pb-stop-num">{e.n}</span>
                      <span className="pb-stop-text">
                        <span className="pb-stop-name">{s.name}</span>
                        <span className="pb-stop-time">
                          {at.startLabel} · {durationLabel(at.minutes)}
                        </span>
                        <GoogleRatingLine compact className="pb-stop-rating" {...lineFor(s)} />
                      </span>
                    </li>
                  </Fragment>
                );
              })}
            </ol>
          </>
        )}
      </div>

      {stepId === 'city' && onGoBack && (
        <div className="pb-foot pb-foot-back">
          <GoBackButton onClick={goBackBtn} />
        </div>
      )}
      {(stepId === 'categories' || stepId === 'pick') && (
        <div className="pb-foot">
          {/* Its line is always there, so the reason coming and going never
              moves Next. */}
          {steady && (
            <ForwardReason id="pb-next-why" className="pb-next-why">
              {canNext ? '' : NEXT_WHY[stepId]}
            </ForwardReason>
          )}
          <GoBackRow onBack={goBackBtn}>
            <button type="button" className="pb-primary pb-next" disabled={!canNext} aria-describedby={steady && !canNext ? 'pb-next-why' : undefined} onClick={goNext}>
              Next
            </button>
          </GoBackRow>
        </div>
      )}
      {stepId === 'plan' && trip && (
        <div className="pb-foot">
          <GoBackRow onBack={goBackBtn}>
            <button type="button" className="pb-primary" onClick={startVisit}>
              Start Your Visit
            </button>
          </GoBackRow>
        </div>
      )}
    </div>
  );
}
