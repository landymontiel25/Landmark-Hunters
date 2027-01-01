import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import TravelDistance from '../components/TravelDistance';
import { usePageRatings, ratingKey } from '../lib/usePageRatings';
import { useTopRatings, TOP_RANK_MAX } from '../lib/useTopRatings';
import { LOOKUP_DELAY_MS } from '../lib/landmarkRatings';
import { peekPlacePhoto, prefetchPlacePhotos } from '../lib/placePhoto';
import { photoLookupRows } from '../lib/photoPageAhead';
import { reorderByReviews } from '../lib/topRated';
import { RATINGS_FLAGS } from '../lib/ratingSources';
import { topLandmarksOrder, isRestaurantOrMall } from '../lib/topRated';
import { isMallPlace } from '../lib/malls';
import { LANDMARKS_SORT_KEY, TOP_LANDMARKS_SORT } from '../lib/landmarksSort';
import { isCommunityFind } from '../lib/communityLabels';
import { sportIconFor } from '../lib/landmarkVisuals';
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { restoreScroll, saveListReturn, takeListReturn } from '../lib/listReturn';
import { useListReveal } from '../lib/maskReveal';
import { useTrip } from '../lib/TripContext';
import { useGeo } from '../lib/GeoContext';
import { useMyPhotos } from '../lib/MyPhotosContext';
import { useCheckIn } from '../lib/useCheckIn';
import { useAuth } from '../lib/AuthContext';
import { useRatings } from '../lib/RatingsContext';
import { useFriends } from '../lib/FriendsContext';
import { loadMaprModels } from '../lib/maprRank/modelStore.js';
import { aspectScorer, rankPlaces } from '../lib/maprRank/surfaces.js';
import { isClosedForSeason } from '../lib/closedPlace';
import { kindBoost, tasteKindAffinity } from '../lib/placeKinds.js';
import { regionsWithin } from '../lib/nearbyPicks';
import { effectiveTagScores } from '../lib/tagScores';
import { distanceMeters } from '../lib/geo';
import { getMapView, nearestPickableCity, setMapView } from '../lib/nearestCity';
import DirectionsButton from '../components/DirectionsButton';
import LandmarkThumb from '../components/LandmarkThumb';
import Lightbox from '../components/Lightbox';
import { navigateWithTransition } from '../lib/viewTransition';
import { warmScreen } from '../lib/screenWarm';
import { commonsCreditFor } from '../components/CommonsCredit';
import ShareLandmarkButton from '../components/ShareLandmarkButton';
import SaveLandmarkButton from '../components/SaveLandmarkButton';
import LandmarkQuizButton from '../components/LandmarkQuizButton';
import CityQuizBubble from '../components/CityQuizBubble';
import AdmissionTag from '../components/AdmissionTag';
import { classifyInterest } from '../lib/interestClassifier';
import CheckInButton from '../components/CheckInButton';
import RatingsCardLine from '../components/ratings/RatingsCardLine';
import QuickRateButton from '../components/QuickRateButton';
import VerifiedVisitBadge from '../components/ratings/VerifiedVisitBadge';
import { ALL_LANDMARKS, INTERESTS, PICKABLE_INTERESTS, getRegion, getLandmark } from '../data/regions';
import { SHORT_CATEGORY } from '../data/categoryLabels';
import { inArea, inScope, scopeFromKey, scopeRegionId, scopeRows } from '../lib/cityScope';
import { getCustomLandmarks } from '../lib/customLandmarks';
import { usePlacePacksVersion } from '../lib/placePacks';
import { useLandmarkEdits } from '../lib/LandmarkEditsContext';
import { matchesSearch, searchScore } from '../lib/search';
import { useSmartSearch, useSmartCitySearch, landmarkSearchText } from '../lib/smartSearch';
import SmartSearchLabel from '../components/SmartSearchLabel';
import RecentSearches, { useFocusWithin } from '../components/RecentSearches';
import { useRecentSearches } from '../lib/recentSearches';
import RecentlyViewed from '../components/RecentlyViewed';
import { useRecentlyViewed } from '../lib/recentlyViewed';
import { usePersistentState, useSessionState } from '../lib/usePersistentState';
import ErrorNotice from '../components/ErrorNotice';
import Neighborhoods from './Neighborhoods';
import './Neighborhoods.css';
import './LandmarkCards.css';

// A null sort (every sort tab toggled off) is a real choice worth keeping.
const NEVER_EMPTY = () => false;
// Search/filter choices are handy for a while, not forever -- after a day
// the list opens fresh instead of mysteriously pre-filtered.
const DAY = 24 * 60 * 60 * 1000;

// Marks where AI-understood matches start in the landmark list.
const SMART_DIVIDER = { id: '__smart__' };
const MORE_TAB = { id: '__restaurants-malls__' };

const CATEGORY_ICON = Object.fromEntries(INTERESTS.map((i) => [i.id, i.icon]));
const CATEGORY_LABEL = Object.fromEntries(INTERESTS.map((i) => [i.id, i.label]));


// "For Me" moved to the Test tab's Planner launch bubble (owner,
// 2026-11-06); flip this to bring the button back here. The Test tab shows
// the same list with For Me locked on (LandmarkSelection forMeLab).
export const SHOW_FOR_ME_SORT = false;

// Popular Landmarks (the old Top Landmarks / Top Rated) leads and is the
// default. Its label follows the category picked (owner, 2026-11-08): the
// plate makes it "Popular Restaurants", the glass "Popular Nightlife".
const ALL_SORT_OPTIONS = [
  { id: 'rated', label: 'Popular Landmarks' },
  { id: 'forMe', label: 'For Me' },
  { id: 'nearMe', label: 'Near Me' },
];
// What "Popular ___" says for each category; one not listed uses its label.
const POPULAR_NOUN = {
  'history-culture': 'Art & Culture',
  food: 'Restaurants',
  'local-life': 'Nightlife',
  'parks-nature': 'Parks',
  sports: 'Sports',
  shopping: 'Shopping',
  attractions: 'Attractions',
  tech: 'Tech Spots',
};
// The short word under each category circle (owner's mockup, 2026-11-09).
// The Popular button's label for the categories picked: none is Landmarks,
// one is that category's noun (a custom interest uses its own words), two or
// more is Places.
export function popularLabel(activeCategories = []) {
  if (activeCategories.length > 1) return 'Popular Places';
  const id = activeCategories[0];
  if (!id) return 'Popular Landmarks';
  return `Popular ${POPULAR_NOUN[id] || INTERESTS.find((i) => i.id === id)?.label || id}`;
}
const SORT_OPTIONS = ALL_SORT_OPTIONS.filter((s) => s.id !== 'forMe' || SHOW_FOR_ME_SORT);
const FOR_ME_ONLY = ALL_SORT_OPTIONS.filter((s) => s.id === 'forMe');

// The "Add a Landmark" button under the search box is hidden for now (owner,
// 2026-10-27); flip this to bring it back.
const SHOW_ADD_LANDMARK = false;


// "For Me": how likely you are to actually go -- the same learned per-city
// category scores Mapr Picks ranks by (-100..100, from your ratings, with
// other cities lending a warm start), plus a nudge for the interests you
// picked at signup, plus the kind of place (placeKinds.js): a kind you
// swiped left on in onboarding or rated down sinks even inside a category
// you like. Ties fall through to Popular.
const INTEREST_BONUS = 15;
function forMeScore(l, profile, interests, scoresByRegion, affinity = null) {
  const region = l.regionId ?? null;
  if (!scoresByRegion.has(region)) scoresByRegion.set(region, effectiveTagScores(profile, region));
  const scores = scoresByRegion.get(region);
  const cats = l.categories || [];
  const tagPart = cats.length ? Math.max(...cats.map((c) => scores[c] || 0)) : 0;
  const interestPart = cats.some((c) => interests.has(c)) ? INTEREST_BONUS : 0;
  return tagPart + interestPart + (affinity ? kindBoost(l, affinity) : 0);
}

// "Popular": the catalog's popularity (0-10) nudged by community ratings,
// weighted by how many there are so one 5-star review can't jump the list.
// Curated Top 10 picks still lead, in rank order.
const popularScore = (l, ratings) => {
  const r = ratings[l.id];
  const community = r?.count ? (r.avg - 3) * 2 * (r.count / (r.count + 3)) : 0;
  return (l.popularity ?? 0) + community;
};

// Searchable city picker -- a plain multi-city tab row gets unwieldy once
// there are more than a handful of regions, so this collapses to one control
// with a filterable list instead of an ever-growing row of buttons.
// The city picker: states (US) and countries, and, as you type, every
// state, country, city and town that matches (lib/cityScope.js). `value` and
// onChange's argument are scope keys ('all', 'g:us-California',
// 'r:san-francisco', 'a:miami:Miami').
function CityDropdown({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const boxRef = useRef(null);
  const inputRef = useRef(null);
  const { user } = useAuth();
  // Recent city searches, shown while the field is empty (item 7).
  const recent = useRecentSearches('cities', user?.uid);

  useEffect(() => {
    function handleClickOutside(e) {
      if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const term = search.trim();
  const rows = scopeRows(term);
  // Mapr only steps in when no state, country, city or town matches.
  const smart = useSmartCitySearch(term, rows.filter((r) => r.key.startsWith('r:')).map((r) => ({ id: r.key.slice(2) })), open && rows.length === 0);
  const selectedLabel = scopeFromKey(value).label;

  const choose = (key) => {
    // Picking a result remembers what was typed.
    if (term) recent.add(term);
    onChange(key);
    setOpen(false);
    setSearch('');
  };

  const row = (r) => (
    <button
      key={r.key}
      type="button"
      className={`city-dropdown-item autocomplete-item ${value === r.key ? 'active' : ''}`}
      onClick={() => choose(r.key)}
    >
      <span className="autocomplete-primary">{r.primary}</span>
      {r.secondary && <span className="autocomplete-secondary">{r.secondary}</span>}
    </button>
  );

  return (
    <div className="city-dropdown" ref={boxRef}>
      <button type="button" className="city-dropdown-toggle" onClick={() => setOpen((o) => !o)}>
        <span>{'\u{1F3D9}\u{FE0F}'} {selectedLabel}</span>
        <span className="city-dropdown-caret">{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <div className="city-dropdown-panel">
          <input
            ref={inputRef}
            type="search"
            name="city-search"
            aria-label="Search cities"
            autoComplete="off"
            enterKeyHint="search"
            placeholder={'\u{1F50D} Search states, countries, cities…'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && term && rows.length) {
                e.preventDefault();
                choose(rows[0].key);
              }
            }}
            autoFocus
          />
          {!term && <RecentSearches items={recent.items} onPick={setSearch} onRemove={recent.remove} onClear={recent.clear} inputRef={inputRef} />}
          <div className="city-dropdown-list">
            {rows.map(row)}
            <SmartSearchLabel loading={smart.loading} count={smart.cities.length} />
            {smart.cities.map((r) => row({ key: `r:${r.id}`, primary: r.city, secondary: [r.state, r.country].filter(Boolean).join(', ') }))}
            {rows.length === 0 && !smart.loading && smart.cities.length === 0 && <p className="city-dropdown-empty">No cities match.</p>}
          </div>
        </div>
      )}
    </div>
  );
}

// The list shows PAGE_SIZE landmarks at a time with Previous / Next under it
// (owner, 2026-11-05). Each page's Google ratings load up front, and the next
// page's load behind them, so a page is ready when you get to it
// (src/lib/usePageRatings.js).
const PAGE_SIZE = 25;
// No next page to look up (a search looks up only the page on screen).
const NO_ROWS = [];
// Ratings are looked up for the page you are on and the page after it, and
// nothing else (owner, 2026-11-10: lookups cost money). Rows never ask for
// their own rating. A search looks up the page of results on screen only
// (owner, 2026-12-08: every result shows a rating line).

// Each row shows the place's photo (owner, 2026-11-09), big enough to see
// while scrolling; CSS rounds it (apple-live.css).
const ROW_THUMB = 104;
// The cards on the first screen of a page load their photos at once, at high
// priority; the rest load as they near the screen (2026-12-08).
const FIRST_SCREEN = 6;
// Pages whose Google photos are looked up ahead of the one you're on: two
// (2026-12-15; three before). The page on screen goes first, its first
// screen of cards at the top (photoPageAhead.js).
const PHOTO_PAGES_AHEAD = 2;
// How long an "All cities" list waits for GPS to pick your city before its
// Google photo lookups start (2026-12-08: the all-cities list shown first
// spent lookups, and the daily cap, on places in other cities).
const PHOTO_SCOPE_SETTLE_MS = 1500;

// One row of the landmark list. Memoized: with ~870 rows, re-rendering all of
// them on every keystroke elsewhere, selection tick or GPS update froze phones.
const LandmarkRow = memo(function LandmarkRow({
  l,
  isSelected,
  photo,
  distanceOrigin,
  user,
  firebaseEnabled,
  claimedMap,
  checkingIn,
  onToggle,
  onCheckIn,
  onOpenPhoto,
  onInfo,
  ratingSources,
  ratingsPending,
  authRestoring,
  community,
  myReview,
  priority,
  reveal,
}) {
  const toggle = () => onToggle(l);
  // Opening the page grows this card's photo into the page's (viewTransition.js).
  const openPage = (e) => onInfo(l, e?.currentTarget?.closest('.lm-card')?.querySelector('.lr-thumb-btn'));
  const [menuOpen, setMenuOpen] = useState(false);
  const thumb = <LandmarkThumb landmark={l} myPhoto={photo} size={ROW_THUMB} priority={priority} />;
  return (
    <div
      className={`landmark-row lm-card ${isSelected ? 'selected' : ''} ${claimedMap[l.id] ? 'visited' : ''} ${reveal?.className || ''}`}
      style={reveal?.style}
      onAnimationEnd={reveal?.onAnimationEnd}
    >
      <div className="lm-card-photo">
        {/* Tap the photo for it full-screen, pinch to zoom (owner,
            2026-11-18). A Google photo opens too, with its credit, and a
            Wikimedia Commons photo with its "Photo: <author>, <license>"
            line; only a place with no photo at all opens its page instead. */}
        <button
          type="button"
          className="lr-thumb-btn"
          onClick={(e) => {
            const google = !photo && !l.images?.[0] ? peekPlacePhoto(l) : null;
            const src = photo || l.images?.[0] || google?.url;
            // origin: the photo grows out of this thumbnail (Lightbox).
            if (src) onOpenPhoto({ src, alt: l.name, credit: google || null, commonsCredit: commonsCreditFor(l, src), origin: e.currentTarget });
            else openPage(e);
          }}
          aria-label={`View photo of ${l.name}`}
        >
          {thumb}
        </button>
        <div
          className="check-circle lm-card-check"
          role="checkbox"
          aria-checked={isSelected}
          aria-label={`${isSelected ? 'Remove' : 'Add'} ${l.name} ${isSelected ? 'from' : 'to'} itinerary`}
          tabIndex={0}
          onClick={toggle}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              toggle();
            }
          }}
        >
          {isSelected ? '✓' : '+'}
        </div>
        {/* Nothing on the photo: the ratings sit in the line under the
            name (owner, 2026-12-08). */}
      </div>
      {/* New UI (owner, 2026-11-14): a tap on the row opens the place, the
          circle adds it to the trip, and every action sits behind "...". */}
      {/* data-haptic: a light tap in the iOS app (haptics.js). */}
      <div className="lr-main" data-haptic onClick={openPage}>
        <h4>
          <span className="lr-category-icons">{l.categories.map((c) => ((c === 'sports' || c === 'stadiums') && sportIconFor(l)) || CATEGORY_ICON[c]).join('')}</span>
          {l.name}
        </h4>
        {/* Under the name, in this order (owner, 2026-11-15): where it is,
            Free / Needs a ticket, then how far away (it matters most), and
            below that Rate, then Google's stars and review count with its
            Google Maps credit. */}
        <div className="lr-meta">
          <span className="lr-where">{l.neighborhood || CATEGORY_LABEL[l.categories?.[0]] || ''}</span>
          {/* Checked in: white words on a green pill, never a green card or
              photo (owner, 2027-01-01). A real element, so it's read aloud. */}
          {claimedMap[l.id] && (
            <span className="lm-checked-in">
              <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
              Checked in
            </span>
          )}
          <AdmissionTag landmark={l} short />
          {/* The route distance by the way you're going, never the straight
              line when there's a route (TravelDistance). */}
          {distanceOrigin && <TravelDistance place={l} origin={distanceOrigin} suffix=" away" wrap={(t) => <span className="tag distance-tag">{t}</span>} />}
        </div>
        {/* What it is, right above the ratings (the Abacos, owner 2026-11-16). */}
        {l.whatItIs && <p className="lr-desc">{l.whatItIs}</p>}
        <div className="lr-meta lr-rate-row">
          {/* Check in left of Rate, Take quiz right under it, both gold
              (owner, 2026-12-24). Check in is the real check-in, the same
              CheckInButton and props as the "..." menu's. Clicks stop here,
              so neither opens the page or toggles the trip. Take quiz shows
              only for a place with a quiz; an empty column hides (CSS). */}
          <div className="lr-gold-col" onClick={(e) => e.stopPropagation()}>
            <CheckInButton
              landmark={l}
              user={user}
              firebaseEnabled={firebaseEnabled}
              claimedMap={claimedMap}
              checkingIn={checkingIn}
              onCheckIn={onCheckIn}
              className="btn-tight lr-gold-btn"
              plain
            />
            <LandmarkQuizButton landmark={l} regionId={l.regionId} className="lr-gold-btn" />
          </div>
          {/* Rate, Info and the ratings: one wrapping group to the right of
              the gold column, so Rate stays level with Check in and never
              drops under it on a narrow phone (owner, 2026-12-24). */}
          <div className="lr-rate-rest">
            <QuickRateButton landmark={l} />
            {/* Beside your "Rated" (a tier rating), only when the server
                marked your review a verified visit (verifiedVisit === true). */}
            {user && myReview?.ratingTier && <VerifiedVisitBadge review={myReview} />}
            {/* Info, in the space between Rate and the + (owner, 2026-11-18;
                the word, styled like Rate, 2026-11-19): opens the place's
                full page. */}
            <button
              type="button"
              className="btn btn-ghost btn-tight lm-card-info"
              aria-label={`Info for ${l.name}`}
              onClick={(e) => {
                e.stopPropagation();
                openPage(e);
              }}
            >
              Info
            </button>
            {/* Every card, signed in or out (owner, 2026-12-08): Google's rating
                with its review count (signed in; the list looks it up), a
                placeholder while it's on its way, or nothing when Google has
                none (2026-12-14); signed out, "Sign in to see Google reviews". The Landmark
                Hunters average shows beside it either way. While a saved
                sign-in is still being restored, the placeholder shows, not
                the sign-in text. */}
            <RatingsCardLine
              landmark={l}
              community={community}
              pending={ratingsPending || (!user && authRestoring)}
              preloaded={ratingSources}
              fetchOwn={false}
              signedOut={!user && !authRestoring}
            />
          </div>
        </div>
      </div>
      {/* The "..." on the right of the row: save and share. */}
      <button
        type="button"
        className="lm-card-more"
        aria-label={`More for ${l.name}`}
        aria-haspopup="true"
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((o) => !o)}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="5.5" cy="12" r="1.7" />
          <circle cx="12" cy="12" r="1.7" />
          <circle cx="18.5" cy="12" r="1.7" />
        </svg>
      </button>
      {menuOpen && (
        <div className="lr-corner lm-card-corner lm-card-menu" role="group" aria-label={`${l.name} actions`}>
          <SaveLandmarkButton landmark={l} regionId={l.regionId} />
          <ShareLandmarkButton icon landmark={l} regionId={l.regionId} />
        </div>
      )}
      {menuOpen && (
      <div className="lr-actions">
        <button type="button" className="btn btn-ghost btn-tight" onClick={openPage}>
          Info
        </button>
        <DirectionsButton place={l} name={l.name} lat={l.lat} lng={l.lng} className="btn btn-ghost btn-tight" />
        <CheckInButton
          landmark={l}
          user={user}
          firebaseEnabled={firebaseEnabled}
          claimedMap={claimedMap}
          checkingIn={checkingIn}
          onCheckIn={onCheckIn}
          className="btn-tight"
        />
      </div>
      )}
    </div>
  );
});

// forMeLab: the Test tab's copy (Planner launch), the same list locked on
// For Me, with no subtabs.
export default function LandmarkSelection({ forMeLab = false } = {}) {
  // The landmark page is ready before a card is tapped (screenWarm.js).
  useEffect(() => warmScreen('landmarkDetail'), []);
  const {
    trip,
    toggleLandmark,
    getRegionSelection,
    regionsWithItineraries,
    clearRegion,
    clearAll,
    updateTrip,
    setMapFocus,
    setCustomInterestMatches,
    setCustomInterestEmoji,
  } = useTrip();
  const { coords, error: geoError } = useGeo();
  const { myPhotos } = useMyPhotos();
  const { user, firebaseEnabled, claimedMap, checkingIn, checkIn } = useCheckIn();
  // Firebase still restoring a saved sign-in: `user` is null for a moment,
  // but the cards wait (placeholder) instead of saying "Sign in".
  const { loading: authRestoring = false } = useAuth();
  const { applyEdit } = useLandmarkEdits();
  const { ratings, myReviews } = useRatings();
  const { myProfile } = useFriends();
  const navigate = useNavigate();
  // Back from a landmark's page lands on the rows you were looking at, in
  // the city you had picked, not the top of the list. Only on Back (POP).
  const navType = useNavigationType();
  const [returned] = useState(() => {
    if (forMeLab) return null;
    const saved = takeListReturn('landmarks');
    return navType === 'POP' ? saved : null;
  });

  // User-submitted landmarks (via "Add a Landmark") -- merged in below so
  // they're searchable/browsable here too, not just visible on the map.
  const [customLandmarks, setCustomLandmarks] = useState([]);
  // The built-in catalog shows regardless; this only covers the
  // community-added extras, so a failure is a small notice, not a blank list.
  const [customError, setCustomError] = useState(null);
  const loadCustomLandmarks = useCallback(() => {
    setCustomError(null);
    getCustomLandmarks().then(setCustomLandmarks).catch(setCustomError);
  }, []);
  useEffect(() => {
    loadCustomLandmarks();
  }, [loadCustomLandmarks]);
  // Opens on the city you are in (GPS, within 30 miles), and Back from a
  // landmark returns to it too; every landmark when there is no fix or no
  // city nearby. It never starts from trip.activeRegion: that is saved per
  // device and never expires, so a city browsed once (e.g. San Francisco)
  // came back on every later visit. Pick a city from the dropdown to
  // change it for this visit.
  // Where the Map tab was looking (city scale) wins over where you are. Back
  // from a landmark keeps the list you left, so the saved scroll spot lands
  // on the same rows.
  const [mapCity] = useState(() => nearestPickableCity(getMapView(), 50));
  // An itinerary's "Add landmarks" opens this list on that trip's city
  // (navigate state { city: regionId }), picked as if by hand so GPS and the
  // Map's city don't move it; the + on each card adds to that itinerary.
  // Read once and only when it names a city; a saved return (Back from a
  // landmark) wins over it.
  const location = useLocation();
  const [tripCity] = useState(() => {
    const id = forMeLab || returned ? null : location.state?.city;
    return id && scopeFromKey(id).key !== 'all' ? id : null;
  });
  // Used once: drop it from history so Back from a landmark (or a reload)
  // doesn't bring the trip's city back over one picked since. The "picked by
  // hand" flag travels on through saveListReturn.
  useEffect(() => {
    if (location.state?.city) navigate(location.pathname, { replace: true, state: { ...location.state, city: null } });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // "All cities" is kept on Back only when it was picked by hand; as a mere
  // default it yields to the Map's city like a fresh open (#598).
  const savedCity = returned?.city && (returned.city !== 'all' || returned.picked) ? returned.city : null;
  // Where the list is limited to (lib/cityScope.js): everywhere, a state or
  // country, one city, or one town in it. Its regionIds (null: everywhere)
  // are what the itinerary, Clear and Mapr's models work with.
  const [scopeKey, setScopeKey] = useState(() => scopeFromKey(savedCity || tripCity || mapCity || 'all').key);
  const scope = useMemo(() => scopeFromKey(scopeKey), [scopeKey]);
  // An area drawn on the Map (its + dial's pencil) limits this list too,
  // until it is cleared here or on the Map.
  const [drawnArea, setDrawnArea] = useSessionState('map.drawnArea', null);
  const drawnShape = useMemo(() => (drawnArea?.length > 2 ? { area: [drawnArea] } : null), [drawnArea]);
  const setCityFilter = (id) => setScopeKey(scopeFromKey(id).key);
  // Back from a landmark keeps a hand-picked city hand-picked.
  const cityPickedByHand = useRef(!!returned?.picked || !!tripCity);
  const gpsLat = coords?.lat ?? null;
  const gpsLng = coords?.lng ?? null;
  const gpsCity = useMemo(
    () => nearestPickableCity(gpsLat != null && gpsLng != null ? { lat: gpsLat, lng: gpsLng } : null, 30),
    [gpsLat, gpsLng]
  );
  // No map view and no pick yet: open on the city you are in once GPS answers.
  useEffect(() => {
    if (cityPickedByHand.current || mapCity || savedCity || !gpsCity) return;
    setCityFilter(gpsCity);
  }, [gpsCity, mapCity, savedCity]);
  // Mapr Phase 1 models for "For Me" (maprRank/surfaces.js): the chosen city,
  // or the cities within 30 miles of you. Null until loaded.
  const modelRegions = useMemo(
    () => (scope.regionIds ? [...scope.regionIds].sort().join(',') : coords ? regionsWithin({ lat: coords.lat, lng: coords.lng }, 30).sort().join(',') : ''),
    [scope, coords?.lat != null ? Math.round(coords.lat * 10) : null, coords?.lng != null ? Math.round(coords.lng * 10) : null] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const [maprModels, setMaprModels] = useState(null);
  useEffect(() => {
    if (!user?.uid || !modelRegions) return undefined;
    let cancelled = false;
    loadMaprModels({ uid: user.uid, regions: modelRegions.split(',') })
      .then((m) => !cancelled && setMaprModels(m))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user?.uid, modelRegions]);
  // Default to every interest picked on Setup -- built-in categories AND custom
  // ones you typed in -- so "Choose Landmarks" opens already narrowed to what you
  // said you wanted instead of dumping every landmark on you. Empty selection (no
  // interests chosen, or "All" tapped) means show everything.
  // Starts on every category; tapping category buttons narrows it (several
  // at once is fine, none means all).
  // Category lasts while the app is open and resets every launch; search
  // text and sort survive closing the app (see usePersistentState).
  const [activeCategories, setActiveCategories] = useSessionState('landmarks.category', []);
  // "Found by people" (Phase 3): only places someone like you (a taste
  // neighbor, someone you follow, a friend) shared a tip on. The chip shows
  // only when there are some.
  const [foundOnly, setFoundOnly] = useSessionState('landmarks.found', false);
  const isFound = useCallback((l) => isCommunityFind(l, maprModels?.community), [maprModels]);
  const hasFound = useMemo(() => Object.values(maprModels?.community || {}).some((r) => Object.values(r?.places || {}).some((c) => c?.likeYou)), [maprModels]);
  // A restored custom interest (or a retired category) may be gone since --
  // don't leave the list filtered by a button that no longer shows.
  useEffect(() => {
    const kept = activeCategories.filter((key) => PICKABLE_INTERESTS.some((i) => i.id === key) || trip.customInterests.includes(key));
    if (kept.length !== activeCategories.length) setActiveCategories(kept);
  }, [activeCategories, trip.customInterests, setActiveCategories]);
  const toggleCategory = (key) => {
    // Picking a category with no sort chosen sorts it by Popular (owner,
    // 2026-11-08: "once the user taps popular landmarks or any categories
    // it should be ready").
    if (!activeCategories.includes(key) && !savedSort && !forMeLab) setSortBy(TOP_LANDMARKS_SORT);
    setActiveCategories((cur) => (cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key]));
  };
  const [search, setSearch] = usePersistentState('landmarks.search', '', { ttlMs: DAY });
  // Recent searches (item 7): remembered on Enter or when a result is
  // opened or added, never per keystroke; shown while the field is focused
  // and empty.
  const recentSearches = useRecentSearches('landmarks', user?.uid);
  const [searchFocused, searchFocusProps] = useFocusWithin();
  const searchInputRef = useRef(null);
  // Recently viewed places (recentlyViewed.js), under the recent searches
  // while the field is focused and empty.
  const recentlyViewed = useRecentlyViewed(user?.uid);
  // The tab opens on Popular (owner, 2026-11-10; it opened on no sort before).
  // Tapping Popular again turns it off (A to Z). The choice lasts while the
  // app is open (session state); Play and the Popular Landmarks chip on
  // Create New Trip open the tab on Popular too (landmarksSort.js).
  const [savedSort, setSortBy] = useSessionState(LANDMARKS_SORT_KEY, TOP_LANDMARKS_SORT);
  // Checked in is a filter, not a sort (owner, 2026-12-28: he had checked
  // into nothing in Park City and pressing it still showed every place,
  // because it only reordered them). On: only places in claimedMap, the
  // user's own check-in record. New key, so an old saved sort order does
  // not turn the filter on by itself.
  const [savedCheckedInOnly, setCheckedInOnly] = usePersistentState('landmarks.checkedInOnly', false, { isEmpty: NEVER_EMPTY });
  const checkedInOnly = savedCheckedInOnly === true;
  const sortBy = forMeLab ? 'forMe' : savedSort === 'nearMe' || savedSort === 'rated' ? savedSort : savedSort === 'forMe' && SHOW_FOR_ME_SORT ? 'forMe' : null;
  // Landmarks | Neighborhoods at the top of the tab; Landmarks by default.
  const [subtab, setSubtab] = useState('landmarks');
  // Google ratings fetched for the Top Landmarks sort, this visit only.

  // Picking a city by hand (the dropdown) or GPS auto-pick already call
  // setMapFocus(id) themselves, right where they happen -- there used to
  // also be a useEffect here that set it from `cityFilter` on every render,
  // including the very first one. Since cityFilter's initial value is
  // trip.activeRegion (persisted per device, see above), that effect fired
  // on mount from whatever city was last browsed on THIS device, even on a
  // cold launch with no city actively chosen this session -- silently
  // locking the Map tab onto a stale city (indefinitely, since it's a
  // per-device localStorage value that survives app restarts) instead of
  // the "cold launch -> GPS, or all landmarks" behavior MapExplore's own
  // regionBounds is actually built to give. Removed; nothing here needs it.

  // A custom interest only filters anything once the AI has told us which
  // landmarks fit it. Normally that already happened when it was added on
  // Setup, but classify any that are still missing (e.g. the request never
  // finished, or it was added before this existed).
  useEffect(() => {
    trip.customInterests.forEach((text) => {
      if (trip.customInterestMatches[text] !== undefined) return;
      classifyInterest(text).then(({ matches, emoji, failed }) => {
        if (failed) return;
        setCustomInterestMatches(text, matches);
        setCustomInterestEmoji(text, emoji);
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip.customInterests]);

  const landmarkMatchesCategory = useCallback(
    (l, key) =>
      trip.customInterests.includes(key)
        ? (trip.customInterestMatches[key] || []).includes(`${l.regionId}/${l.id}`)
        : l.categories.includes(key),
    [trip.customInterests, trip.customInterestMatches]
  );

  // Same shape as ALL_LANDMARKS entries (regionId set from the doc's
  // `region` field) so the filter/sort/render logic below doesn't need to
  // know which source a landmark came from -- including defaults for
  // fields a custom doc might not have (an older submission, or one still
  // missing a field a newer feature added later). Without these, a single
  // malformed custom landmark crashes this whole screen the moment its
  // row tries to render (e.g. `l.categories.map(...)` on an undefined
  // categories) -- same defensive defaults LandmarkDetail.jsx already
  // applies for the same reason.
  const normalizedCustomLandmarks = useMemo(
    () =>
      customLandmarks.map((l) => ({
        ...l,
        regionId: l.region,
        categories: l.categories || [],
        images: l.images || [],
        facts: l.facts || [],
        free: l.free ?? true,
        typicalMinutes: l.typicalMinutes ?? 15,
      })),
    [customLandmarks]
  );

  // Admin Mode's live edits (name/category/etc) merged on top of the static
  // catalog -- same source of truth every other screen (map, detail page)
  // applies, so a correction shows up here too without a code deploy.
  const packsVersion = usePlacePacksVersion();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- packsVersion: imported places join ALL_LANDMARKS in place
  const editedLandmarks = useMemo(() => ALL_LANDMARKS.map(applyEdit), [applyEdit, packsVersion]);

  // Everything but the search box: city and category filters.
  const passesFilters = (l) => {
    if (checkedInOnly && !claimedMap[l.id]) return false;
    if (!inScope(l, scope) || (drawnShape && !inArea(l.lat, l.lng, drawnShape))) return false;
    if (activeCategories.length && !activeCategories.some((key) => landmarkMatchesCategory(l, key))) return false;
    if (foundOnly && hasFound && !isFound(l)) return false;
    return true;
  };

  // The search box, city and category filters applied, before any sort.
  const filteredLandmarks = useMemo(() => {
    const term = search.trim().toLowerCase();
    return [...editedLandmarks, ...normalizedCustomLandmarks].filter((l) => {
      if (checkedInOnly && !claimedMap[l.id]) return false;
      if (!inScope(l, scope) || (drawnShape && !inArea(l.lat, l.lng, drawnShape))) return false;
      if (activeCategories.length && !activeCategories.some((key) => landmarkMatchesCategory(l, key))) return false;
      if (foundOnly && hasFound && !isFound(l)) return false;
      if (term) {
        // Includes the city/region name and category labels too -- so a
        // query like "Miami F1" finds the Miami International Autodrome
        // even though no single field says "Miami F1" verbatim (see
        // matchesSearch).
        const categoryLabels = l.categories?.map((c) => INTERESTS.find((i) => i.id === c)?.label).filter(Boolean) ?? [];
        const haystack = [l.name, l.summary, getRegion(l.regionId)?.name, ...categoryLabels, ...(l.facts ?? [])].join(' ');
        if (!matchesSearch(haystack, term)) return false;
      }
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editedLandmarks, normalizedCustomLandmarks, scope, drawnShape, activeCategories, foundOnly, hasFound, isFound, search, checkedInOnly, claimedMap]);

  // Popular ranks by Google's review count (src/lib/useTopRatings.js; signed
  // in only). They preload while Near Me is showing (owner, 2026-12-26), so
  // tapping Popular Landmarks is already in the correct order instantly,
  // with no wait; the top TOP_RANK_MAX = 50 places. Every page also looks up the page you are
  // on and the next (usePageRatings). Popular shows at
  // once (A to Z for places Google has not answered yet; the app's own
  // ratings never count).
  const topWanted = !!user && !search.trim() && RATINGS_FLAGS.cardLine;
  const top = useTopRatings(filteredLandmarks, topWanted);
  // Once the first order is in, an answer that lands later (after the
  // TOP_WAIT_MS wait) moves its place too (owner, 2026-12-15: Popular must
  // reorder by rating, not freeze at A to Z when Google was slow).
  // top.live is a new object every render, so the order only re-sorts when
  // the set of answered places changes.
  const liveSig = top.ready ? Object.keys(top.live || {}).join('|') : '';
  // eslint-disable-next-line react-hooks/exhaustive-deps -- top.live: captured by liveSig
  const topGoogle = useMemo(() => (top.ready ? { ...top.google, ...top.live } : top.google), [top.ready, top.google, liveSig]);

  const sortedLandmarks = useMemo(() => {
    const term = search.trim().toLowerCase();
    const filtered = filteredLandmarks;
    // Near Me always means closest first, even while searching: "sushi" with
    // Near Me on lists the nearest sushi places first.
    if (term && sortBy === 'nearMe' && coords) {
      const dist = new Map(filtered.map((l) => [l, distanceMeters(coords.lat, coords.lng, l.lat, l.lng)]));
      return [...filtered].sort((a, b) => dist.get(a) - dist.get(b));
    }
    // Otherwise typing a name to find it is a lookup, not a browse -- the
    // best match first (then alphabetical) is what makes a known name fast
    // to spot, so a search term overrides For Me / Popular. Clearing the
    // search goes back to that sort.
    if (term) {
      // Best match first (name matches over description matches), then A-Z.
      const score = new Map(
        filtered.map((l) => [l, searchScore(l.name, [l.summary, getRegion(l.regionId)?.name, ...(l.facts ?? [])].join(' '), term)])
      );
      return [...filtered].sort((a, b) => score.get(b) - score.get(a) || a.name.localeCompare(b.name));
    }

    if (sortBy === 'nearMe' && coords) {
      return [...filtered].sort(
        (a, b) =>
          distanceMeters(coords.lat, coords.lng, a.lat, a.lng) - distanceMeters(coords.lat, coords.lng, b.lat, b.lng)
      );
    }
    // Near Me with no location yet: A to Z, with a line saying why under the
    // sort buttons, never Popular's order in disguise (owner, 2026-12-15).
    if (sortBy === 'nearMe') return [...filtered].sort((a, b) => a.name.localeCompare(b.name));
    if (sortBy === 'forMe') {
      const interests = new Set(trip.savedInterests || []);
      const scoresByRegion = new Map();
      const affinity = tasteKindAffinity(myReviews, (r) => getLandmark(r.region, r.landmarkId) || null, myProfile);
      const score = new Map(filtered.map((l) => [l, forMeScore(l, myProfile, interests, scoresByRegion, affinity)]));
      // Signed in: Mapr's ranking (maprRank/surfaces.js) over this fit --
      // distance decay keeps liked places first, then neutral, then disliked,
      // nearer first within each; plus similar places and the model. Ties
      // keep the Popular order.
      if (user?.uid) {
        const aspectOf = aspectScorer({ aspects: maprModels?.aspects, myReviews, affinity });
        const byPopular = [...filtered].sort((a, b) => popularScore(b, ratings) - popularScore(a, ratings) || a.name.localeCompare(b.name));
        const ranked = rankPlaces({
          places: byPopular.map((l) => ({ ...l, _src: l })),
          uid: user.uid,
          profile: myProfile,
          myReviews,
          origin: coords ? { lat: coords.lat, lng: coords.lng } : null,
          models: maprModels,
          // Plus the rating-aspects boost (maprRank/aspectTaste.js).
          scoreOf: (p) => (score.get(p._src) || 0) + aspectOf(p),
        }).ranked;
        // Closed for the season (Guardsman Pass in winter): never ranked as a
        // pick, but still listed, last.
        return [...ranked.map((p) => p._src), ...byPopular.filter((l) => isClosedForSeason(l))];
      }
      // Places that fit your taste first, then neutral ones, then categories
      // you've rated down -- closest first within each group. Without a
      // location yet, fall back to the strongest match first.
      if (coords) {
        const tier = (l) => (score.get(l) > 0 ? 0 : score.get(l) < 0 ? 2 : 1);
        const dist = new Map(filtered.map((l) => [l, distanceMeters(coords.lat, coords.lng, l.lat, l.lng)]));
        return [...filtered].sort((a, b) => tier(a) - tier(b) || dist.get(a) - dist.get(b));
      }
      return [...filtered].sort(
        (a, b) =>
          score.get(b) - score.get(a) ||
          popularScore(b, ratings) - popularScore(a, ratings) ||
          a.name.localeCompare(b.name)
      );
    }
    // No sort picked: A to Z.
    if (!sortBy) return [...filtered].sort((a, b) => a.name.localeCompare(b.name));
    // Popular: Google's review count (src/lib/topRated.js). Empty until the
    // first answers are in (or the wait ends), then each later answer moves
    // its place.
    return topLandmarksOrder(filtered, topGoogle);
  }, [filteredLandmarks, myProfile, myReviews, maprModels, user, trip.savedInterests, search, sortBy, coords, ratings, topGoogle]);

  // The Checked in filter already ran in filteredLandmarks above, so the
  // sorted list is the list. Nothing here re-adds unchecked places.
  const baseLandmarks = sortedLandmarks;

  // Each sort keeps its own order (owner, 2026-12-15, replacing 2026-11-11's
  // "every sort by review count"): Near Me is nearest first and no sort is A
  // to Z, so neither is reordered by reviews any more. Only For Me (the Test
  // tab's copy) still puts its first TOP_RANK_MAX (50) places in review-count
  // order; the rest follow in its own order.
  // A search keeps its best-match order.
  const reviewSortWanted = sortBy === 'forMe' && !!user && !search.trim() && RATINGS_FLAGS.cardLine;
  const reviewWindow = useMemo(() => baseLandmarks.filter((l) => l && l.id && (l.regionId || l.region)).slice(0, TOP_RANK_MAX), [baseLandmarks]);
  const reviewTop = useTopRatings(reviewWindow, reviewSortWanted);
  const landmarks = useMemo(() => {
    if (!reviewSortWanted || !reviewTop.ready || reviewWindow.length < 2) return baseLandmarks;
    const inWindow = new Set(reviewWindow);
    const ordered = reorderByReviews(reviewWindow, reviewTop.google, () => 0);
    return [...ordered, ...baseLandmarks.filter((l) => !inWindow.has(l))];
  }, [baseLandmarks, reviewWindow, reviewTop.ready, reviewTop.google, reviewSortWanted]);

  // Row callbacks keep one identity for the life of the screen so the memoized
  // rows (867 of them) skip re-rendering when something unrelated changes.
  const latest = useRef({});
  latest.current = { toggleLandmark, checkIn, navigate, forMeLab, search, rememberSearch: recentSearches.add };
  const stableToggle = useCallback((landmark) => {
    latest.current.rememberSearch(latest.current.search);
    latest.current.toggleLandmark(landmark.id, landmark.regionId);
  }, []);
  const stableCheckIn = useCallback((landmark) => latest.current.checkIn(landmark), []);
  const stableInfo = useCallback((landmark, photoEl) => {
    const { cityFilter: city, shownPage: page } = latest.current;
    latest.current.rememberSearch(latest.current.search);
    if (!latest.current.forMeLab) saveListReturn('landmarks', { y: window.scrollY, city, page, picked: cityPickedByHand.current });
    navigateWithTransition(latest.current.navigate, `/landmarks/${landmark.regionId}/${landmark.id}`, { el: photoEl });
  }, []);

  // AI fallback when the word search finds little (catalog searched on the
  // server; community-added landmarks sent along), same filters applied.
  const customSearchItems = useMemo(
    () => normalizedCustomLandmarks.map((l) => ({ id: `custom:${l.id}`, text: landmarkSearchText(l, getRegion(l.regionId)?.name) })),
    [normalizedCustomLandmarks]
  );
  const smart = useSmartSearch({ query: search, localCount: landmarks.length, catalog: true, items: customSearchItems });
  const smartLandmarks = useMemo(() => {
    const shown = new Set(landmarks.map((l) => `${l.regionId}/${l.id}`));
    return smart.ids
      .map((id) =>
        id.startsWith('custom:')
          ? normalizedCustomLandmarks.find((l) => l.id === id.slice(7))
          : editedLandmarks.find((l) => `${l.regionId}/${l.id}` === id)
      )
      .filter((l) => l && !shown.has(`${l.regionId}/${l.id}`) && passesFilters(l));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [smart.ids, landmarks, normalizedCustomLandmarks, editedLandmarks, scope, drawnShape, activeCategories]);

  // With Near Me on, Mapr's extra matches join the typed ones in one list,
  // closest first, instead of sitting in their own block below.
  const nearMeSearch = sortBy === 'nearMe' && !!coords && !!search.trim();
  const [showRestaurants, setShowRestaurants] = useState(false);
  const [showMalls, setShowMalls] = useState(false);
  const moreCounts = useMemo(() => {
    const malls = landmarks.filter(isMallPlace).length;
    return { malls, restaurants: landmarks.filter(isRestaurantOrMall).length - malls };
  }, [landmarks]);
  const allRows = useMemo(() => {
    if (nearMeSearch && smartLandmarks.length) {
      const d = (l) => distanceMeters(coords.lat, coords.lng, l.lat, l.lng);
      return [...landmarks, ...smartLandmarks].sort((a, b) => d(a) - d(b));
    }
    // Top Landmarks: restaurants and malls sit behind a tab under the list
    // (a category chip or a search lists them inline).
    if (sortBy === 'rated' && !search.trim() && !activeCategories.length && landmarks.some(isRestaurantOrMall)) {
      const main = landmarks.filter((l) => !isRestaurantOrMall(l));
      const malls = landmarks.filter(isMallPlace);
      const restaurants = landmarks.filter((l) => isRestaurantOrMall(l) && !isMallPlace(l));
      return [...main, MORE_TAB, ...(showRestaurants ? restaurants : []), ...(showMalls ? malls : [])];
    }
    return [...landmarks, ...(smartLandmarks.length ? [SMART_DIVIDER, ...smartLandmarks] : [])];
  }, [landmarks, smartLandmarks, nearMeSearch, coords, sortBy, search, activeCategories, showRestaurants, showMalls]);
  // Page 1 again whenever the search, sort, city or category changes.
  const pageKey = [sortBy, search, scopeKey, activeCategories.join(','), checkedInOnly, foundOnly, !!drawnShape].join('|');
  const [page, setPage] = useState(Math.max(0, Number(returned?.page) || 0));
  const [seenPageKey, setSeenPageKey] = useState(pageKey);
  if (seenPageKey !== pageKey) {
    setSeenPageKey(pageKey);
    setPage(0);
  }
  const pageCount = Math.max(1, Math.ceil(allRows.length / PAGE_SIZE));
  const shownPage = Math.min(page, pageCount - 1);
  const pageRows = useMemo(() => allRows.slice(shownPage * PAGE_SIZE, (shownPage + 1) * PAGE_SIZE), [allRows, shownPage]);
  // This page's Google ratings, then the next page's, loaded up front.
  // Top Landmarks already has them (top.live); other sorts load per page.
  const nextPageRows = useMemo(() => allRows.slice((shownPage + 1) * PAGE_SIZE, (shownPage + 2) * PAGE_SIZE), [allRows, shownPage]);
  // Both pages ask the moment they show, on open and on every page change,
  // without waiting for Popular's order (owner, 2026-12-08: ratings must
  // already be there when the tab opens; waiting took ~15 s). The page on
  // screen goes first, the next behind it, Popular's ranking after both; a
  // place both ask about is one shared call, and once Popular's order lands
  // most of its first pages are already answered. A search looks up its page
  // of results on screen, not the next (owner, 2026-12-08), after
  // LOOKUP_DELAY_MS; typing restarts the wait, so only the results you stop
  // on are looked up. Signed out the endpoint answers nothing, so nothing is
  // asked and cards say "Sign in to see Google reviews" beside the Landmark
  // Hunters average.
  const searching = !!search.trim();
  const pageLookups = !!user && RATINGS_FLAGS.cardLine;
  const pageRatings = usePageRatings(pageRows, searching ? NO_ROWS : nextPageRows, pageLookups, { delayMs: searching ? LOOKUP_DELAY_MS : 0 });
  // Every tile's photo is decided as the list loads (2026-12-08): the page
  // you're on and the PHOTO_PAGES_AHEAD after it, exactly as shown
  // (filtered and sorted), go to the photo lookup in that order, and again
  // whenever you page or the list changes. Not the whole list: each Google
  // lookup costs money and counts against the daily cap (manager, 2026-12-08).
  // A card beyond them still asks for its own photo when it shows. Places
  // with a stored photo cost no lookup. The page you're on and the next also
  // have the photo each tile shows first (stored or street, no Google cost)
  // fetched and decoded now. Each list replaces the last, so a list that only
  // showed for a moment (All cities, before GPS picks your city) doesn't hold
  // up this one.
  const photoRows = useMemo(
    () =>
      photoLookupRows(allRows, {
        page: shownPage,
        pageSize: PAGE_SIZE,
        pagesAhead: PHOTO_PAGES_AHEAD,
        isPlace: (l) => !!(l && l !== MORE_TAB && l !== SMART_DIVIDER && l.id && l.name),
      }),
    [allRows, shownPage]
  );
  // Google lookups wait until the list knows its city: at once for a city
  // (or a city picked by hand, "All cities" included), else after
  // PHOTO_SCOPE_SETTLE_MS with no city from GPS. Only places in that scope
  // are looked up. Stored photos preload either way (no cost).
  const [scopeWait, setScopeWait] = useState(() => !scope.regionIds && !returned?.picked);
  useEffect(() => {
    if (!scopeWait) return undefined;
    const t = setTimeout(() => setScopeWait(false), PHOTO_SCOPE_SETTLE_MS);
    return () => clearTimeout(t);
  }, [scopeWait]);
  const scopeSettled = !!scope.regionIds || !scopeWait;
  useEffect(() => {
    prefetchPlacePhotos(photoRows, { preload: 2 * PAGE_SIZE, lookup: scopeSettled && ((l) => inScope(l, scope)) });
  }, [photoRows, scopeSettled, scope]);
  const firstScreen = useMemo(() => new Set(pageRows.filter((l) => l !== MORE_TAB && l !== SMART_DIVIDER).slice(0, FIRST_SCREEN)), [pageRows]);
  // The list's first appearance: its first cards wipe in (maskReveal.js).
  // Once a session, never on Back to the list, a filter, a sort or a page.
  const listReveal = useListReveal();
  const cardReveal = listReveal(
    'landmarks',
    pageRows.filter((l) => l !== MORE_TAB && l !== SMART_DIVIDER).map((l) => `${l.regionId}-${l.id}`),
    { skip: !!returned }
  );
  const goToPage = (n) => {
    setPage(n);
    window.scrollTo({ top: 0 });
  };
  latest.current.cityFilter = scopeKey;
  latest.current.shownPage = shownPage;
  // A new search, sort, city or category starts at the top again.
  const seenPageKeyScroll = useRef(pageKey);
  useEffect(() => {
    if (seenPageKeyScroll.current === pageKey) return;
    seenPageKeyScroll.current = pageKey;
    if (window.scrollY > 0) window.scrollTo({ top: 0 });
  }, [pageKey]);
  const scrolledBack = useRef(false);
  // The retry loop must outlive the re-renders that follow (rows still
  // filling in, custom landmarks, models); cancelling it on each dependency
  // change cut it to a single scrollTo. Cancel only when leaving the screen.
  const cancelScrollBack = useRef(null);
  useEffect(() => {
    if (!returned || scrolledBack.current || !allRows.length) return;
    scrolledBack.current = true;
    // Back from a landmark: the page you left is already open (page state);
    // scroll to where you were on it.
    cancelScrollBack.current = restoreScroll(Number(returned.y) || 0);
  }, [returned, allRows.length]);
  useEffect(() => () => cancelScrollBack.current?.(), []);

  // Total across every city; and the count within the currently filtered city.
  const selectedCount = regionsWithItineraries().reduce((n, r) => n + getRegionSelection(r).length, 0);
  const scopeCount = scope.regionIds ? scope.regionIds.reduce((n, r) => n + getRegionSelection(r).length, 0) : selectedCount;
  // The "Plan your visit" bar floats over the bottom of the list, so the
  // spacer under the list is as tall as the room the bar takes up (its
  // height plus how far it floats above the bottom edge, plus 12), measured
  // live. Even one row, its "..." open, scrolls clear above the bar.
  const planBarRef = useRef(null);
  const planBarShown = selectedCount > 0;
  const [planBarRoom, setPlanBarRoom] = useState(0);
  useEffect(() => {
    const bar = planBarRef.current;
    if (!bar || typeof window === 'undefined') return undefined;
    const measure = () => {
      const top = bar.getBoundingClientRect().top;
      const room = Math.ceil(window.innerHeight - top);
      setPlanBarRoom(room > 0 ? room + 12 : 0);
    };
    measure();
    window.addEventListener('resize', measure);
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    ro?.observe(bar);
    return () => {
      window.removeEventListener('resize', measure);
      ro?.disconnect();
    };
  }, [planBarShown]);
  // Tapping a row's photo opens it full-screen.
  const [lightbox, setLightbox] = useState(null);

  // The places you have picked, listed in the bottom bar with a trash button
  // each (owner, 2026-11-05).
  const nameByKey = useMemo(() => new Map([...editedLandmarks, ...normalizedCustomLandmarks].map((l) => [`${l.regionId}/${l.id}`, l.name])), [editedLandmarks, normalizedCustomLandmarks]);
  const selectedPlaces = regionsWithItineraries().flatMap((r) => getRegionSelection(r).map((id) => ({ id, regionId: r, name: nameByKey.get(`${r}/${id}`) || id })));

  const renderRow = (l) => {
    if (l === MORE_TAB)
      return (
        <div key={l.id} style={{ display: 'flex', gap: 8, margin: '12px 0' }}>
          {moreCounts.restaurants > 0 && (
            <button type="button" className="btn btn-ghost" style={{ flex: 1, minWidth: 0, padding: '8px 6px', fontSize: '0.82rem', whiteSpace: 'nowrap' }} aria-expanded={showRestaurants} onClick={() => setShowRestaurants((v) => !v)}>
              {'\u{1F37D}\u{FE0F}'} Restaurants ({moreCounts.restaurants}) {showRestaurants ? '\u25B2' : '\u25BC'}
            </button>
          )}
          {moreCounts.malls > 0 && (
            <button type="button" className="btn btn-ghost" style={{ flex: 1, minWidth: 0, padding: '8px 6px', fontSize: '0.82rem', whiteSpace: 'nowrap' }} aria-expanded={showMalls} onClick={() => setShowMalls((v) => !v)}>
              {'\u{1F6CD}\u{FE0F}'} Malls ({moreCounts.malls}) {showMalls ? '\u25B2' : '\u25BC'}
            </button>
          )}
        </div>
      );
    if (l === SMART_DIVIDER) return <SmartSearchLabel key={l.id} count={smartLandmarks.length} />;
    const photo = myPhotos[l.id]?.[0];
    return (
      <LandmarkRow
        key={`${l.regionId}-${l.id}`}
        l={l}
        photo={photo}
        isSelected={getRegionSelection(l.regionId).includes(l.id)}
        ratingSources={(topWanted && top.live[l.id]) || pageRatings[ratingKey(l)] || null}
        ratingsPending={pageLookups && !!(l.regionId ?? l.region)}
        authRestoring={authRestoring}
        community={ratings[l.id]}
        myReview={myReviews?.[l.id]}
        priority={firstScreen.has(l)}
        reveal={cardReveal(`${l.regionId}-${l.id}`)}
        distanceOrigin={coords || null}
        user={user}
        firebaseEnabled={firebaseEnabled}
        claimedMap={claimedMap}
        checkingIn={checkingIn}
        onToggle={stableToggle}
        onCheckIn={stableCheckIn}
        onOpenPhoto={setLightbox}
        onInfo={stableInfo}
      />
    );
  };

  // Landmark cards go two to a row; the Restaurants/Malls tabs and the Mapr
  // divider sit between grids at full width.
  const segments = [];
  for (const row of pageRows) {
    const special = row === MORE_TAB || row === SMART_DIVIDER;
    const last = segments[segments.length - 1];
    if (special) segments.push({ special: row });
    else if (last && !last.special) last.rows.push(row);
    else segments.push({ rows: [row] });
  }

  const subtabs = forMeLab ? null : (
    <div className="lm-subtabs" role="tablist" aria-label="Landmarks or neighborhoods">
      {[
        { id: 'landmarks', label: 'Landmarks' },
        { id: 'neighborhoods', label: 'Neighborhoods' },
      ].map((t) => (
        <button key={t.id} type="button" role="tab" aria-selected={subtab === t.id} className={`lm-subtab ${subtab === t.id ? 'on' : ''}`} onClick={() => setSubtab(t.id)}>
          {t.label}
        </button>
      ))}
    </div>
  );

  if (subtab === 'neighborhoods') {
    return (
      <div>
        {subtabs}
        <Neighborhoods />
      </div>
    );
  }

  return (
    <div>
      {subtabs}
      <p className="nl-label">
        {scope.label} · {landmarks.length.toLocaleString('en-US')} places
      </p>
      <div className="places-title-row">
        <h1 className="screen-title">{forMeLab ? 'For Me' : 'Landmarks'}</h1>
        {/* The selected city's quiz, when it has one (owner, 2026-12-25). */}
        {!forMeLab && <CityQuizBubble cityId={scopeRegionId(scope)} />}
        {/* Your check-ins, opened on Grid (photos first). */}
        {user && !forMeLab && (
          <button
            type="button"
            className="btn btn-ghost btn-sm places-checkins-btn"
            onClick={() => navigate('/checkins', { state: { layout: 'grid', from: 'places' } })}
          >
            {'\u{1F4F8}'} My Memories
          </button>
        )}
      </div>
      {drawnShape && (
        <p className="screen-subtitle">
          {'\u{270F}\u{FE0F}'} In the area you drew on the Map
          <button type="button" className="lm-drawn-cancel" aria-label="Cancel the drawn area" title="Cancel the drawn area" onClick={() => setDrawnArea(null)}>
            {'\u{2715}'}
          </button>
        </p>
      )}

      <div className="field lm-search-field" {...searchFocusProps}>
        <input
          ref={searchInputRef}
          type="search"
          name="landmark-search"
          aria-label="Search landmarks"
          autoComplete="off"
          enterKeyHint="search"
          placeholder="Search places"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') recentSearches.add(search);
          }}
        />
        {searchFocused && !search.trim() && (
          <>
            <RecentSearches items={recentSearches.items} onPick={setSearch} onRemove={recentSearches.remove} onClear={recentSearches.clear} inputRef={searchInputRef} />
            <RecentlyViewed
              items={recentlyViewed.items}
              onOpen={(p) => navigate(`/landmarks/${p.regionId}/${p.id}`)}
              onRemove={recentlyViewed.remove}
              onClear={recentlyViewed.clear}
              cityName={(r) => getRegion(r)?.name}
              inputRef={searchInputRef}
            />
          </>
        )}
      </div>

      {SHOW_ADD_LANDMARK && (
        <button
          type="button"
          className="btn btn-ghost btn-block"
          style={{ marginBottom: 12 }}
          onClick={() => navigate('/add-landmark')}
        >
          {'\u{2795}'} Add a Landmark
        </button>
      )}

      {/* Only takes room when it has a button (owner, 2026-11-08: the city
          picker sits right under the search box). */}
      {(scopeCount > 0 || (gpsCity && scope.key !== `r:${gpsCity}`)) && (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 10 }}>
        {scopeCount > 0 && (
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => {
              if (!scope.regionIds) clearAll();
              else scope.regionIds.forEach((r) => clearRegion(r));
            }}
          >
            Clear ({scopeCount})
          </button>
        )}
        {/* Back to the city you are in, after following the Map somewhere
            else or picking another city. */}
        {gpsCity && scope.key !== `r:${gpsCity}` && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            title="Back to the city you're in"
            aria-label="Back to the city you're in"
            onClick={() => {
              cityPickedByHand.current = false;
              setMapView(null);
              setCityFilter(gpsCity);
            }}
          >
            {'\u{27A4}'}
          </button>
        )}
      </div>
      )}

      <CityDropdown
        value={scope.key}
        onChange={(key) => {
          cityPickedByHand.current = true;
          setScopeKey(key);
          // Remember the city being browsed (so the Map opens on it too) and
          // that it was picked by hand, so GPS won't quietly override it later.
          const id = scopeRegionId(scopeFromKey(key));
          if (id) {
            updateTrip({ activeRegion: id, activeRegionPicked: true });
            setMapFocus(id);
          } else {
            updateTrip({ activeRegionPicked: true });
          }
        }}
      />

      {/* One icon button per category, styled like the sort buttons below.
          Tap to show only that category (tap more to add some); tap again
          to drop it. None picked shows every category. Custom interests
          typed on Setup get a button too. */}
      <div className="tabs lm-category-tabs" role="group" aria-label="Categories">
        {PICKABLE_INTERESTS.map((i) => {
          const on = activeCategories.includes(i.id);
          return (
            <button
              key={i.id}
              type="button"
              className={`tab-btn ${on ? 'active' : ''}`}
              aria-pressed={on}
              aria-label={i.label}
              title={i.label}
              data-cat={i.id}
              onClick={() => toggleCategory(i.id)}
            >
              <span className="lm-cat-glyph">{i.icon}</span>
              <span className="lm-cat-label">{SHORT_CATEGORY[i.id] || i.label}</span>
            </button>
          );
        })}
        {trip.customInterests.map((text) => {
          const pending = trip.customInterestMatches[text] === undefined;
          const on = activeCategories.includes(text);
          return (
            <button
              key={text}
              type="button"
              className={`tab-btn ${on ? 'active' : ''}`}
              aria-pressed={on}
              aria-label={text}
              title={text}
              disabled={pending}
              onClick={() => toggleCategory(text)}
            >
              {pending ? '\u{23F3}' : trip.customInterestEmoji?.[text] || '\u{2728}'}
            </button>
          );
        })}
        {hasFound && (
          <button
            type="button"
            className={`tab-btn ${foundOnly ? 'active' : ''}`}
            aria-pressed={!!foundOnly}
            title="Found by people like you"
            onClick={() => setFoundOnly(!foundOnly)}
          >
            {'\u{1F465}'} Found by people
          </button>
        )}
      </div>

      <div className="tabs lm-sort-tabs" style={{ marginBottom: (sortBy === 'nearMe' && !coords) || (sortBy === 'rated' && !user && !authRestoring) ? 4 : 18 }}>
        {(forMeLab ? FOR_ME_ONLY : SORT_OPTIONS).map((s) => (
          <button
            key={s.id}
            className={`tab-btn ${sortBy === s.id ? 'active' : ''}`} aria-pressed={!!(sortBy === s.id)}
            onClick={() => !forMeLab && setSortBy((cur) => (cur === s.id ? null : s.id))}
          >
            {s.id === 'rated' ? popularLabel(activeCategories) : s.label}
          </button>
        ))}
        <button
          type="button"
          className={`tab-btn ${checkedInOnly ? 'active' : ''}`}
          aria-pressed={checkedInOnly}
          aria-label={
            checkedInOnly
              ? 'Checked in filter on: showing only places you have checked into. Tap to show every place.'
              : 'Checked in filter off. Tap to show only places you have checked into.'
          }
          onClick={() => setCheckedInOnly((cur) => cur !== true)}
        >
          Checked in
        </button>
      </div>
      {sortBy === 'nearMe' && !coords && (
        <p className="lm-sort-note" role="status">
          {geoError ? 'Turn on location to list what is closest. Showing A to Z for now.' : "Finding what's closest to me…"}
        </p>
      )}
      {/* Google's ratings need an account (api/landmark-ratings.js), so
          signed out Popular can't rank; say so rather than look dead. */}
      {sortBy === 'rated' && !user && !authRestoring && !search.trim() && RATINGS_FLAGS.cardLine && (
        <p className="lm-sort-note" role="status">
          Sign in to rank by Google reviews. Showing A to Z for now.
        </p>
      )}

      {customError && (
        <ErrorNotice
          compact
          message="Couldn't load community-added landmarks — showing the built-in ones."
          onRetry={loadCustomLandmarks}
        />
      )}

      <div>
        {segments.map((seg, i) =>
          seg.special ? (
            renderRow(seg.special)
          ) : (
            <div key={`grid-${i}`} className="nb-grid lm-grid">
              {seg.rows.map(renderRow)}
            </div>
          )
        )}
        {smart.loading && <SmartSearchLabel loading />}
        {landmarks.length === 0 && !smart.loading && smartLandmarks.length === 0 && (
          <p className="empty-state">
            {checkedInOnly
              ? "You haven't checked into any places here yet."
              : 'No landmarks match these filters.'}
          </p>
        )}
      </div>

      {pageCount > 1 && (
        <nav className="lm-pager" aria-label="Landmark pages">
          <button type="button" className="btn btn-ghost btn-sm" disabled={shownPage === 0} onClick={() => goToPage(shownPage - 1)}>
            {'\u2039'} Previous
          </button>
          <span aria-live="polite" className="lm-pager-label">
            Page {shownPage + 1} of {pageCount}
          </span>
          <button type="button" className="btn btn-ghost btn-sm" disabled={shownPage >= pageCount - 1} onClick={() => goToPage(shownPage + 1)}>
            Next {'\u203A'}
          </button>
        </nav>
      )}

      {/* Owner, 2026-11-05: the bar shows only once a landmark is picked, with
          the picked places on its right so a tap on the trash removes one. */}
      {selectedCount > 0 && (
        <>
          <div className="action-bar-spacer tall" style={planBarRoom ? { '--plan-bar-room': `${planBarRoom}px` } : undefined} />
          <div className="fixed-action-bar" ref={planBarRef}>
            <div className="fixed-action-bar-inner plan-bar">
              <button type="button" className="btn btn-primary plan-bar-go" onClick={() => navigate('/itinerary')}>
                Plan your visit ({selectedCount}) {'→'}
              </button>
              <ul className="plan-bar-list" aria-label="Selected landmarks">
                {selectedPlaces.map((p) => (
                  <li key={`${p.regionId}/${p.id}`} className="plan-bar-item">
                    <span className="plan-bar-name">{p.name}</span>
                    <button type="button" className="plan-bar-trash" aria-label={`Remove ${p.name}`} onClick={() => stableToggle(p)}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6" />
                      </svg>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </>
      )}
      <Lightbox src={lightbox?.src} alt={lightbox?.alt} credit={lightbox?.credit} commonsCredit={lightbox?.commonsCredit} origin={lightbox?.origin} onClose={() => setLightbox(null)} />
    </div>
  );
}
