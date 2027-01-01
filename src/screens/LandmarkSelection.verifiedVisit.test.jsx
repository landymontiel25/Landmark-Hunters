// @vitest-environment jsdom
// Landmarks tiles: beside your own "Rated", the "Verified visit" badge shows
// only when your review doc has verifiedVisit === true (server-written).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { visitBadge } from '../lib/visitProof';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let el;
let root;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  el?.remove();
  vi.doUnmock('../components/ratings/RatingsCardLine');
  vi.doUnmock('../components/ratings/GoogleAttribution');
  vi.resetModules();
});

const checkIn = vi.fn();
const toggleLandmark = vi.fn();

// What the list asked usePageRatings for, newest last: { current, next, enabled, opts }.
const pageCalls = [];

async function renderIt({ props = {}, ratings = {}, myReviews = {}, realCardLine = false, signedOut = false, authLoading = false, pageAnswer = null, topReady = true } = {}) {
  const user = signedOut ? null : { uid: 'me', email: 'me@x.com' };
  // A test that renders more than once unmounts the list before, or its
  // timers would re-render it into this one's pageCalls.
  act(() => root?.unmount());
  el?.remove();
  pageCalls.length = 0;
  vi.doMock('../lib/TripContext', () => ({
    useTrip: () => ({
      isSavedForLater: () => false,
      trip: { activeRegion: 'villanova', customInterests: [], customInterestMatches: {}, customInterestEmoji: {}, savedInterests: [], byRegion: {} },
      toggleLandmark,
      getRegionSelection: () => [],
      regionsWithItineraries: () => [],
      clearRegion: vi.fn(),
      clearAll: vi.fn(),
      updateTrip: vi.fn(),
      setMapFocus: vi.fn(),
      setCustomInterestMatches: vi.fn(),
      setCustomInterestEmoji: vi.fn(),
    }),
  }));
  vi.doMock('../lib/GeoContext', () => ({ useGeo: () => ({ coords: null, refresh: vi.fn(), refreshing: false }) }));
  // Layout only: the GPS gate is tested in checkinRules.test.js.
  vi.doMock('../lib/checkinRules', async (orig) => ({ ...(await orig()), checkinBlockReason: () => null }));
  vi.doMock('../lib/useCheckIn', () => ({
    useCheckIn: () => ({ user, firebaseEnabled: true, claimedMap: {}, checkingIn: null, checkIn }),
  }));
  vi.doMock('../lib/AuthContext', () => ({ useAuth: () => ({ user, firebaseEnabled: true, loading: authLoading }) }));
  vi.doMock('../lib/RatingsContext', () => ({ useRatings: () => ({ ratings, myReviews, reload: () => Promise.resolve() }) }));
  vi.doMock('../lib/MyPhotosContext', () => ({ useMyPhotos: () => ({ myPhotos: {} }) }));
  vi.doMock('../lib/LandmarkEditsContext', () => ({ useLandmarkEdits: () => ({ applyEdit: (l) => l }) }));
  vi.doMock('../lib/UnitsContext', () => ({ useUnits: () => ({ units: 'imperial' }), formatDistance: () => '' }));
  vi.doMock('../lib/FriendsContext', () => ({ useFriends: () => ({ myProfile: null }) }));
  // Network-backed pieces: Google's ratings and the save sheet.
  vi.doMock('../lib/useTopRatings', () => ({ TOP_RANK_MAX: 50, useTopRatings: () => ({ ready: topReady, google: {}, live: {} }) }));
  // pageAnswer(l): what Google's lookup answered for a place on the page.
  vi.doMock('../lib/usePageRatings', () => ({
    usePageRatings: (current, next, enabled, opts) => {
      pageCalls.push({ current, next, enabled, opts });
      if (!enabled || !pageAnswer) return {};
      return Object.fromEntries(current.filter((l) => l?.id && l.regionId).map((l) => [l.id, pageAnswer(l)]));
    },
    ratingKey: (l) => l.id,
  }));
  vi.doMock('../lib/maprRank/modelStore.js', () => ({ loadMaprModels: () => new Promise(() => {}) }));
  if (realCardLine) {
    vi.doMock('../components/ratings/GoogleAttribution', () => ({ default: () => <span translate="no">Google Maps</span> }));
  } else {
    vi.doMock('../components/ratings/RatingsCardLine', () => ({ default: () => <span className="tag google-line">Google</span> }));
  }
  vi.doMock('../components/SaveLandmarkButton', () => ({ default: () => <button type="button" className="share-icon-btn" aria-label="Save" /> }));
  vi.doMock('../lib/customLandmarks', () => ({ getCustomLandmarks: () => Promise.resolve([]) }));
  const { default: LandmarkSelection } = await import('./LandmarkSelection.jsx');
  el = document.createElement('div');
  document.body.appendChild(el);
  await act(async () =>
    (root = createRoot(el)).render(
      <MemoryRouter>
        <LandmarkSelection {...props} />
      </MemoryRouter>
    )
  );
  return el;
}

// Your rating on every place the list can show, so the first card has one.
async function allIds() {
  const { ALL_LANDMARKS } = await import('../data/regions');
  return ALL_LANDMARKS.map((l) => [l.id, l.regionId]);
}
const reviewsFor = (ids, extra) => Object.fromEntries(ids.map(([id, region]) => [id, { landmarkId: id, region, ratingTier: 'worth-trying', ...extra }]));
const firstCard = () => el.querySelector('.nb-grid .landmark-row.lm-card');

describe('Landmarks tile verified visit badge', () => {
  it('shows the badge beside a verified own rating', async () => {
    const ids = await allIds();
    expect(ids.length).toBeGreaterThan(0);
    await renderIt({ myReviews: reviewsFor(ids, { verifiedVisit: true }) });
    const card = firstCard();
    expect(card.querySelector('.quick-rate-btn').textContent).toContain('Rated');
    const badge = card.querySelector('.lr-rate-row .verified-visit-badge');
    expect(badge).toBeTruthy();
    expect(badge.getAttribute('aria-label')).toBe(visitBadge());
  }, 60000);

  it.each([
    ['false', { verifiedVisit: false }],
    ['missing', {}],
    ['the string "true"', { verifiedVisit: 'true' }],
  ])('shows "Rated" with no badge when verifiedVisit is %s', async (_n, extra) => {
    const ids = await allIds();
    await renderIt({ myReviews: reviewsFor(ids, extra) });
    const card = firstCard();
    expect(card.querySelector('.quick-rate-btn').textContent).toContain('Rated');
    expect(el.querySelector('.verified-visit-badge')).toBeNull();
  }, 60000);

  it('shows no badge on a place you have not rated', async () => {
    await renderIt();
    expect(firstCard().querySelector('.quick-rate-btn').textContent).not.toContain('Rated');
    expect(el.querySelector('.verified-visit-badge')).toBeNull();
  }, 60000);
});
