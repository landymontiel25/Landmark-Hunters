import { Fragment, lazy, Suspense, useContext, useEffect, useMemo, useRef, useState } from 'react';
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
import { CheckInContext } from '../../lib/CheckInContext';
import { usePlacePacksVersion } from '../../lib/placePacks';
import { usePageRatings, ratingKey } from '../../lib/usePageRatings';
import { TOP_WAIT_MS, usePickerReviews } from '../../lib/useTopRatings';
import { LOOKUP_DELAY_MS } from '../../lib/landmarkRatings';
import { RATINGS_FLAGS, googleAnswerProps } from '../../lib/ratingSources';
import { filterPicker } from '../../lib/pickerSearch';
import { orderPicker, pageCount as pagesFor, pageNumbers, pageSlice } from '../../lib/pickerOrder';
import { useReopenKey } from '../../lib/glassMotion';
import { success as hapticSuccess } from '../../lib/haptics';
import { usePulseOnChange } from '../../lib/pulse';
import { planMapChunk } from '../../lib/onboardingChunks';
import { preloadCityCovers } from '../../data/cityCovers';
import { useSteadyOrigin } from '../../lib/steadyPresence';
import { legLabel } from '../../lib/travelModes';
import { prefersReducedMotion } from '../../lib/fluidSpring';
import { CURRENT_LOCATION_LABEL } from '../../lib/startSource';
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
  pinnedCityCover,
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
// Visit" already handed the trip over. Onboarding never passes it (owner,
// 2026-12-24: no X before "Start Your Visit"); the Itinerary's + does.
//
// The plan's first stop is the pick nearest you (GeoContext's fix), and with
// no fix (denied or unavailable), or one more than 50 km from every pick,
// it keeps the usual order. It never asks for location permission itself.
// On Your First Trip (onboarding and the lab, not the Itinerary's +),
// "Where are you starting from?" is always on the plan, and Start Your
// Visit stays off until you've said (owner, 2026-12-16: "stays blocked
// until the user has put where they are starting from"): a place picked
// from the field's suggestions, "Use My Current Location" (with a fix near
// the trip) or "Start at my first stop" (always, so no location and an
// address search that finds nothing never strand you). A fix alone never
// counts: it's a guess, not an answer. Off, the button says why under it
// ("Pick an address from the list" when you typed one but didn't pick it);
// a tap on it goes to the field.
// A start you picked is stop 1 of the plan, in the list and on the map
// (owner, 2026-12-14), and the stops count on from 2. "Use My Current
// Location" is where you are, as on the Itinerary (lib/startSource.js), and
// "Start at my first stop" is stop 1's point: both order the stops from
// there but are never a numbered stop, and the map doesn't zoom to them.
//
// A tap on a stop in the list flies the map to it (owner, 2026-12-16;
// PlanMap's focusStop) and brings the map into view.

// Leaflet only loads once someone reaches the plan. Onboarding (steady)
// warms it as it opens, and a failed download shows its own "Try again" in
// the map's place (LoadPiece), never a crash. Elsewhere: React's lazy.
const PlanMap = lazy(() => import('./PlanMap'));

const MAPR = {
  city: "Tell me where you're headed and I'll help you plan it.",
  categories: "Pick what you're into and I'll find the places that fit.",
  // The pick step's line says what's on top, in the order it's in.
  pick: {
    recommended: "I put the places I'd start with at the top.",
    near: 'I put the places closest to you at the top.',
    reviews: 'I put the places with the most Google reviews at the top.',
  },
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

// A city tile. Its photo is the city's pinned cover (data/cityCovers.js,
// 2026-12-16): a small file shipped with the app, cached for good and
// preloaded as onboarding and the planner open, loaded at once at high
// priority with no wipe, and never swapped when the place packs load. Until
// it paints, the tile shows the loading tint. It never times out to Google
// (storedOnly): a cover that errors falls to the place's Commons photo,
// else the tint stays. A city with no pinned cover falls back to its most
// popular place with a photo (cityCover).
export function CityCard({ city, onPick }) {
  const catalog = usePlacePacksVersion();
  const pinned = useMemo(() => pinnedCityCover(city), [city]);
  // pinned is the same object whatever the catalog: the photo stays put.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const cover = useMemo(() => pinned || cityCover(city), [city, pinned, catalog]);
  return (
    <button type="button" className="pb-city" onClick={() => onPick(city)}>
      <span className="pb-city-photo" aria-hidden="true">
        {/* The city's name sits on the photo's bottom edge, so its Commons
            credit is the (c) badge, top-right (theme.css). */}
        {cover && <LandmarkThumb landmark={cover} width="100%" height={112} creditPlacement="badge-top" priority reveal={false} storedOnly={!!pinned} />}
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

// Why Start Your Visit is off (owner, 2026-12-16).
export const START_WHY = "Add where you're starting from to start your visit.";
// ...when you typed an address but didn't pick one from the list.
export const START_PICK_WHY = 'Pick an address from the list to start your visit.';
// How long the Itinerary's plan waits on a loading fix before asking where
// you start (Your First Trip always asks).
const START_GRACE_MS = 4000;

// The pick step (owner, 2026-12-16): every landmark for the city and the
// categories, with a search under Mapr's line that narrows them by name as
// you type (lib/pickerSearch.js), over every page. A two-part control picks
// the order (lib/pickerOrder.js): Near Me, nearest first from your fix (the
// default), or Reviews, most Google reviews first (usePickerReviews, one
// batch request; the Landmarks tab's Popular order). With no fix, or one far from the city, Near Me
// keeps the recommended order and a line says so; while the fix loads, the
// recommended order and no line. A city can have over a thousand, so the
// cards come PICK_PAGE_SIZE to a page, with numbered pages under them.
// Google's line is looked up only for the pages you've opened, each card
// once (usePageRatings), never the whole list. A page's cards are one batch,
// and a batch's lines show together (owner, 2026-12-08: not tile by tile),
// once every one is answered or TOP_WAIT_MS has passed, as
// useListGoogleRatings does for a whole list; after that a late answer still
// lands. Picks are kept by id: a search, an order or a page never drops one,
// and the trip takes them in the recommended order, whatever is shown.
// Onboarding's card photo height, the same on every phone (never scaled):
// 3 rows of cards fit a 390x844 screen once the title scrolls away
// (PlanBuilder.css has the sums).
const PICK_PHOTO_H = 90;
const LINE_OFF = { status: 'off', google: null };
const LINE_LOADING = { status: 'loading', google: null };
const NO_PLACES = [];
const PICK_ORDER_LABELS = [
  { id: 'near', label: 'Near Me' },
  { id: 'reviews', label: 'Reviews' },
];

function PinIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="12" cy="10" r="2.4" fill="currentColor" />
    </svg>
  );
}

function FlagIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 21V4M6 4h11l-2.5 4L17 12H6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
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
  // The places you've checked in: their pins on the plan's map are green,
  // the rest blue (owner, 2027-01-01). Read softly: the planner also opens
  // where there's no check-in provider (no pins turn green there).
  const claimedMap = useContext(CheckInContext)?.claimedMap || null;
  // Your First Trip (onboarding and the Test tab's lab, owner 2026-12-16):
  // the start gate, the big map that moves with two fingers. The
  // Itinerary's + planner (mode 'itinerary') is as before.
  const firstTrip = mode !== 'itinerary';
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
  // The pick step's search (not kept: Back or Next clears it), its order
  // (Near Me or Reviews), the page shown of this list, and the cards whose
  // page has been shown (their Google line is looked up), in batches: byId
  // is the card's batch, batches[n] { ids, at } its cards and when they came.
  const [query, setQuery] = useState('');
  const [order, setOrder] = useState('near');
  // The order shown, held once you've used the list (a page, a pick, a
  // search), so a late fix or Google's counts landing never reshuffle it
  // under you or send you back to page 1. Tapping an order lets go.
  const [hold, setHold] = useState(null);
  const [pageAt, setPageAt] = useState({ key: '', n: 1 });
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
  // The Itinerary's plan waited out the grace period with the fix still
  // loading.
  const [waitedForFix, setWaitedForFix] = useState(false);
  // The stop tapped in the plan's list, for the map: { key, lat, lng, seq }.
  const [stopFocus, setStopFocus] = useState(null);
  // The trip "Start Your Visit" handed over, for the check-in step.
  const [started, setStarted] = useState(null);
  const stepId = steps[step];

  const titleRef = useRef(null);
  const rootRef = useRef(null);
  const searchRef = useRef(null);
  const bodyRef = useRef(null);
  const listRef = useRef(null);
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

  // The city tiles' covers, cached as the planner opens (once a session),
  // so Back to the city step paints them at once.
  useEffect(() => preloadCityCovers(), []);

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
  const ratingsOn = (stepId === 'pick' || stepId === 'plan') && RATINGS_FLAGS.cardLine;
  // The list's order (lib/pickerOrder.js), shown only: `picks` keep the
  // recommended order. Near Me measures from a fix near the city (within
  // 50 km of an option, as the plan does), kept until you've moved more
  // than STEADY_ORIGIN_METERS and rounded, so GPS jitter never reshuffles it.
  const nearCity = isNearTrip(coords, options);
  const pickFix = useSteadyOrigin(stepId === 'pick' && nearCity ? coords : null, STEADY_ORIGIN_METERS);
  const pickLat = pickFix ? roundCoord(pickFix.lat) : null;
  const pickLng = pickFix ? roundCoord(pickFix.lng) : null;
  // Reviews: Google's review counts for every option (up to
  // PICKER_RANK_MAX), in one batch request (usePickerReviews, 2026-12-18;
  // it was one lookup per place, 6 at a time, up to 20 s), then fixed, so
  // it never reshuffles under your thumb. Until then, the recommended order
  // and "Ordering by Google reviews…".
  const top = usePickerReviews(options, stepId === 'pick' && order === 'reviews' && RATINGS_FLAGS.cardLine);
  // Signed out, Google is never asked, so there's nothing to sort by.
  // Guests (anonymous accounts) are asked like anyone.
  const signedOut = order === 'reviews' && top.signedOut;
  const reviewsReady = order === 'reviews' && RATINGS_FLAGS.cardLine && top.ready && !signedOut;
  const liveOrder = order === 'near' && pickLat != null ? 'near' : reviewsReady ? 'reviews' : 'recommended';
  const live = { order: liveOrder, lat: pickLat, lng: pickLng, google: liveOrder === 'reviews' ? top.google : null };
  const holdKey = `${city?.id || ''}|${categoryIds.join(',')}|${order}`;
  const applied = hold && hold.key === holdKey ? hold : live;
  const shownOrder = applied.order;
  const touch = () => setHold((h) => (h && h.key === holdKey ? h : { key: holdKey, ...live }));
  const chooseOrder = (id) => {
    setHold(null);
    setOrder(id);
  };
  const reviewCounts = applied.google;
  const ordered = useMemo(
    () => orderPicker(options, shownOrder, { origin: applied.lat == null ? null : { lat: applied.lat, lng: applied.lng }, google: reviewCounts }),
    [options, shownOrder, applied.lat, applied.lng, reviewCounts]
  );
  // Why the list isn't in the order picked, in plain words (not Mapr's: its
  // one line is the banner). Nothing while the fix loads.
  const orderWhy =
    order === 'near'
      ? shownOrder === 'near'
        ? ''
        : liveOrder === 'near'
          ? "Your location's on now. Tap Near Me to put the closest first."
          : locating && !coords
            ? ''
            : coords
              ? `You're not near ${city?.label || 'here'}, so these are in the recommended order.`
              : "Location's off, so these are in the recommended order."
      : signedOut
        ? 'Sign in to sort by Google reviews, so these are in the recommended order.'
        : shownOrder === 'reviews'
          ? ''
          : liveOrder === 'reviews'
            ? "Google's review counts are in. Tap Reviews to sort by them."
            : 'Ordering by Google reviews…';
  // A limit that stopped the batch, or a batch that failed, in plain words
  // (api/landmark-ratings.js BATCH_LIMIT_TEXT): the places it answered are
  // still ordered, the rest A to Z after.
  const orderLine = order === 'reviews' && !signedOut && top.message ? top.message : orderWhy;
  // The cards the search leaves, in the chosen order, a page at a time
  // (PICK_PAGE_SIZE). A new city, category, search or order starts on page 1.
  const found = useMemo(() => filterPicker(ordered, query), [ordered, query]);
  const listKey = `${city?.id || ''}|${categoryIds.join(',')}|${query}|${order}|${shownOrder}`;
  const pages = pagesFor(found.length);
  const page = pageAt.key === listKey ? Math.min(pageAt.n, pages) : 1;
  const shownPicks = pageSlice(found, page);
  const goPage = (n) => {
    if (n < 1 || n > pages || n === page) return;
    touch();
    setPageAt({ key: listKey, n });
    // The new page starts at its top (no animation: it just moves).
    listRef.current?.scrollIntoView?.({ block: 'start' });
  };
  const shownSig = `${listKey}|${page}|${shownPicks.map((l) => l.id).join(',')}`;
  // Google's line on the cards, the quick summary and the plan's stops
  // (owner, 2026-12-08): looked up for the picks and the cards of each page
  // you open, each once. The plan's stops are picks, so they cost no second
  // call, and a search that hides a card keeps its answer. While you type,
  // only what you stop on is looked up. Nothing is saved (the Test tab's lab
  // mode included): the answers stay in memory. The picks always count (a
  // plan reopened with picks from far down the list).
  const pickSig = picks.map((l) => l.id).join('|');
  useEffect(() => {
    if (stepId !== 'pick' && stepId !== 'plan') return;
    addNear([...(stepId === 'pick' ? shownPicks : []), ...picks].map((l) => l.id));
    // shownSig and pickSig capture the cards and the picks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepId, shownSig, pickSig]);
  const nearList = useMemo(() => options.filter((l) => near.byId.has(String(l.id))), [options, near]);
  const ratingList = [...picks, ...nearList.filter((l) => !pickedSet.has(l.id))];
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
  // "Use My Current Location" (where you were when you tapped it) and
  // "Start at my first stop" (stop 1's point): the origin, never a
  // numbered stop. A start you picked from the list: stop 1.
  const hereStart = startFrom?.here ? startFrom : null;
  const firstStopStart = startFrom?.firstStop ? startFrom : null;
  const originStart = hereStart || firstStopStart;
  const pickedStart = startFrom && !originStart ? startFrom : null;
  const originLat = originStart ? originStart.lat : gpsLat;
  const originLng = originStart ? originStart.lng : gpsLng;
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
            origin: originLat == null ? null : { lat: originLat, lng: originLng },
            start: pickedStart,
          })
        : null,
    [stepId, mode, city, categoryIds, picks, startAt, originLat, originLng, pickedStart]
  );
  // Start Your Visit waits for a starting point you gave (see the top).
  // The Itinerary's planner: no gate, and the field shows with no fix (after
  // a short wait on a loading one) and stays while you're using it.
  const hasStart = !firstTrip || !!startFrom;
  useEffect(() => {
    if (firstTrip || stepId !== 'plan' || !locating || hasFix || waitedForFix) return undefined;
    const t = setTimeout(() => setWaitedForFix(true), START_GRACE_MS);
    return () => clearTimeout(t);
  }, [firstTrip, stepId, locating, hasFix, waitedForFix]);
  const askStart = firstTrip || ((!locating || waitedForFix) && (!hasFix || !!startFrom || startText !== ''));
  const hereOn = !!hereStart;
  // "Start at my first stop": always there on Your First Trip, so a failed
  // or empty address search never leaves you stuck.
  const useFirstStop = () => {
    const s = trip?.stops?.[0];
    if (!s || !Number.isFinite(s.lat) || !Number.isFinite(s.lng)) return;
    setStartText(`Starting point: ${s.name}`);
    setStartFrom({ name: s.name, lat: s.lat, lng: s.lng, firstStop: true });
  };
  const startWhy = hasStart ? '' : startText.trim() ? START_PICK_WHY : START_WHY;
  // Your First Trip: the field is required, and reads as a required web
  // field left unfilled (red border, "Required" in red) until a start is
  // set. Typed text that isn't a pick stays red.
  const startMissing = firstTrip && !hasStart;
  const useHere = () => {
    if (!from) return;
    setStartText(CURRENT_LOCATION_LABEL);
    setStartFrom({ name: CURRENT_LOCATION_LABEL, lat: from.lat, lng: from.lng, here: true });
  };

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
    setHold(null);
    if (stepId === 'pick') setStartAt(nextStartTime());
    setStep((s) => Math.min(s + 1, PLAN_STEPS.length - 1));
  };
  const startVisit = () => {
    // Off: take them to the field that turns it on.
    if (!hasStart) {
      const input = rootRef.current?.querySelector('#pb-start');
      input?.scrollIntoView?.({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
      input?.focus({ preventScroll: true });
      return;
    }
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
    setHold(null);
    setStep((s) => Math.max(0, s - 1));
  };
  // Go Back: the step before, or past the first one, the host's screen.
  const goBackBtn = onGoBack ? (step > 0 ? goBack : onGoBack) : null;

  // A stop tapped in the list: the map flies to it and comes into view.
  const showOnMap = (key, lat, lng) => {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    setStopFocus((cur) => ({ key, lat, lng, seq: (cur?.seq || 0) + 1 }));
    rootRef.current?.querySelector('.pb-map')?.scrollIntoView?.({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  };

  const where = city?.label || '';
  const travelBy = trip?.travelMode;
  const numbered = planStops(trip);

  // The plan's start field and map. Your First Trip puts the map first
  // (right under the title), the Itinerary's planner the field first.
  const startField = trip && askStart && (
    <div className={`pb-start${firstTrip ? ' pb-start-required' : ''}${startMissing ? ' pb-start-missing' : ''}`}>
      <div className="pb-start-head">
        <label className="pb-start-label" htmlFor="pb-start">
          Where are you starting from?
        </label>
        {/* Seen, not read: the field says aria-required itself. */}
        {firstTrip && (
          <span className="pb-start-req" aria-hidden="true">
            Required
          </span>
        )}
      </div>
      <LocationAutocomplete
        id="pb-start"
        name="plan-start"
        placeholder="An address, hotel or place"
        value={startText}
        regionId={city?.regions[0]}
        required={firstTrip}
        invalid={startMissing}
        describedBy={startMissing ? 'pb-start-why' : undefined}
        onChange={(text) => {
          setStartText(text);
          setStartFrom(null);
        }}
        onSelect={(s) => {
          if (!Number.isFinite(s?.lat) || !Number.isFinite(s?.lng)) return;
          // Your First Trip counts only a start you chose: a tap or Enter
          // on a suggestion, never the top row taken for you when the
          // field loses focus (LocationAutocomplete's 'blur'), so typing
          // alone never unblocks Start Your Visit.
          if (firstTrip && s.how === 'blur') return;
          setStartText(s.primary || '');
          setStartFrom({ name: s.primary || 'Your starting point', lat: s.lat, lng: s.lng });
        }}
      />
      {/* Your First Trip: "start from here" (with a fix near the
          trip) and "Start at my first stop" (always, so a search
          that finds nothing never strands you). */}
      {firstTrip && (
        <div className="pb-start-choices">
          {from && (
            <button type="button" className="pb-start-here pb-start-gps" aria-pressed={hereOn} onClick={useHere}>
              <PinIcon />
              Use My Current Location
            </button>
          )}
          {trip.stops.length > 0 && (
            <button type="button" className="pb-start-here pb-start-first" aria-pressed={!!firstStopStart} onClick={useFirstStop}>
              <FlagIcon />
              Start at my first stop
            </button>
          )}
        </div>
      )}
    </div>
  );
  const planMap = trip && (
    steady ? (
      <LoadPiece chunk={planMapChunk} boxClass="pb-map pb-map-loading" stops={trip.stops} start={trip.start} focusStart={pickedStart} focusStop={stopFocus} cooperative={firstTrip} claimedMap={claimedMap} />
    ) : (
      <Suspense fallback={<div className="pb-map pb-map-loading" aria-hidden="true" />}>
        <PlanMap stops={trip.stops} start={trip.start} focusStart={pickedStart} focusStop={stopFocus} cooperative={firstTrip} claimedMap={claimedMap} />
      </Suspense>
    )
  );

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
            <MaprLine mark="logo">{MAPR.pick[shownOrder]}</MaprLine>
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
                  onChange={(e) => {
                    touch();
                    setQuery(e.target.value);
                  }}
                  // Search shows as you type; Return just puts the keyboard away.
                  onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                />
                {query && (
                  <button
                    type="button"
                    className="pb-find-clear"
                    aria-label="Clear search"
                    onClick={() => {
                      touch();
                      setQuery('');
                      pickSearchRef.current?.focus();
                    }}
                  >
                    <ClearIcon />
                  </button>
                )}
              </div>
            )}
            {/* The order: Apple's segmented control, two equal parts. */}
            {options.length > 1 && RATINGS_FLAGS.cardLine && (
              <div className="pb-order" role="radiogroup" aria-label="Order">
                {PICK_ORDER_LABELS.map((o) => (
                  <button key={o.id} type="button" role="radio" aria-checked={order === o.id} className={order === o.id ? 'is-on' : ''} onClick={() => chooseOrder(o.id)}>
                    {o.label}
                  </button>
                ))}
              </div>
            )}
            {options.length > 1 && (
              <p className="pb-order-why" role="status">
                {orderLine}
              </p>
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
                    touch();
                    setQuery('');
                    pickSearchRef.current?.focus();
                  }}
                >
                  Clear search
                </button>
              </div>
            ) : (
              <>
                {/* data-order-ready-ms: how long Reviews took from the tap
                    to the counts being in, for testers (usePickerReviews). */}
                <ul className="pb-picks" ref={listRef} data-order-ready-ms={shownOrder === 'reviews' && top.readyMs != null ? top.readyMs : undefined}>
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
                          onClick={() => {
                            touch();
                            toggle(pickedIds, setPickedIds, l.id);
                          }}
                        >
                          <span className={`pb-box ${on ? 'is-on' : ''}`} aria-hidden="true">
                            {on && <Check />}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {pages > 1 && (
                  <nav className="pb-pages" aria-label="Pages">
                    <button type="button" className="pb-page pb-page-step" aria-label="Previous page" disabled={page === 1} onClick={() => goPage(page - 1)}>
                      Previous
                    </button>
                    {pageNumbers(page, pages).map((n, i) =>
                      n === 'gap' ? (
                        <span key={`gap-${i}`} className="pb-page-gap" aria-hidden="true">
                          …
                        </span>
                      ) : (
                        <button
                          key={n}
                          type="button"
                          className={`pb-page${n === page ? ' is-on' : ''}`}
                          aria-label={`Page ${n}`}
                          aria-current={n === page ? 'page' : undefined}
                          onClick={() => goPage(n)}
                        >
                          {n}
                        </button>
                      )
                    )}
                    <button type="button" className="pb-page pb-page-step" aria-label="Next page" disabled={page === pages} onClick={() => goPage(page + 1)}>
                      Next
                    </button>
                  </nav>
                )}
              </>
            )}
            {peek && (
              <LandmarkSummarySheet
                key={`${peek.id}:${peekKey}`}
                landmark={peek}
                rating={lineFor(peek)}
                picked={pickedIds.includes(peek.id)}
                onToggle={() => {
                  touch();
                  toggle(pickedIds, setPickedIds, peek.id);
                }}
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
            {firstTrip ? (
              <>
                {/* Your First Trip (owner, 2026-12-16): the map right under
                    the title, filling most of the screen as it opens; then
                    where you start, then the trip's summary and the stops. */}
                {planMap}
                {startField}
                <p className="pb-where">{where}</p>
                <p className="pb-summary">{planSummary(trip)}</p>
                <MaprLine>{MAPR.plan}</MaprLine>
              </>
            ) : (
              <>
                <p className="pb-where">{where}</p>
                <p className="pb-summary">{planSummary(trip)}</p>
                <MaprLine>{MAPR.plan}</MaprLine>
                {startField}
                {planMap}
              </>
            )}
            <ol className="pb-stops">
              {numbered.entries.map((e) => {
                if (e.kind === 'start') {
                  return (
                    <li key={e.key} className="pb-stop pb-stop-start">
                      <button type="button" className="pb-stop-go" onClick={() => showOnMap(e.key, e.lat, e.lng)}>
                        <span className="pb-stop-num">{e.n}</span>
                        <span className="pb-stop-text">
                          <span className="pb-stop-name">{e.name}</span>
                          <span className="pb-stop-time">Starting point · {trip.start.startLabel}</span>
                          <span className="visually-hidden">, show on the map</span>
                        </span>
                      </button>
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
                      <button type="button" className="pb-stop-go" onClick={() => showOnMap(e.key, s.lat, s.lng)}>
                        <span className="pb-stop-num">{e.n}</span>
                        <span className="pb-stop-text">
                          <span className="pb-stop-name">{s.name}</span>
                          <span className="pb-stop-time">
                            {at.startLabel} · {durationLabel(at.minutes)}
                          </span>
                          <GoogleRatingLine compact className="pb-stop-rating" {...lineFor(s)} />
                          <span className="visually-hidden">, show on the map</span>
                        </span>
                      </button>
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
            {/* aria-disabled, not disabled: it stays focusable, VoiceOver
                reads why, and a tap goes to the start field. */}
            <button
              type="button"
              className="pb-primary pb-start-visit"
              aria-disabled={hasStart ? undefined : 'true'}
              aria-describedby={hasStart ? undefined : 'pb-start-why'}
              onClick={startVisit}
            >
              Start Your Visit
            </button>
          </GoBackRow>
          {/* Your First Trip: its line is always there, so the reason going
              never moves the button. */}
          {firstTrip && (
            <ForwardReason id="pb-start-why" className="pb-start-why">
              {startWhy}
            </ForwardReason>
          )}
        </div>
      )}
    </div>
  );
}
