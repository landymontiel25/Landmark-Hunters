// @vitest-environment jsdom
// Every sort on the Landmarks tab must change the order you see (owner,
// 2026-12-15, replacing 2026-11-11's "50 nearest, most reviewed first"):
// Near Me is nearest first, Popular is most Google reviews first, and no
// sort is A to Z. The fixture makes the three orders differ: Google's review
// counts run backwards through the alphabet (Z has the most), and you stand
// at a place in the middle of the alphabet.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { ALL_LANDMARKS } from '../data/regions';
import { distanceMeters } from '../lib/geo';
import { isRestaurantOrMall } from '../lib/topRated';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let el;
let root;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  el?.remove();
  sessionStorage.clear();
  localStorage.clear();
  vi.resetModules();
});

// Where you stand: Mendel Field, Villanova (mid-alphabet, so nearest-first
// is neither A to Z nor most-reviewed first).
const HERE = ALL_LANDMARKS.find((l) => l.regionId === 'villanova' && l.name === 'Mendel Field');
// Google's answer for a place: more reviews the later its name sorts.
const reviewsFor = (l) => ({ google: { rating: 4.5, count: 1000 + l.name.charCodeAt(0) * 100 + (l.name.charCodeAt(1) || 0) } });

// top: what useTopRatings returns, rebuilt for each call from the list it is
// given ({ list, enabled } => { google, live, ready }).
const h = { top: null, coords: null, geoError: null };

async function renderIt({ signedOut = false, coords = null, geoError = null, top = null } = {}) {
  const user = signedOut ? null : { uid: 'me', email: 'me@x.com' };
  h.coords = coords;
  h.geoError = geoError;
  h.top = top || (({ list, enabled }) => {
    const google = enabled ? Object.fromEntries(list.map((l) => [l.id, reviewsFor(l)])) : {};
    return { ready: true, google, live: google };
  });
  vi.doMock('../lib/TripContext', () => ({
    useTrip: () => ({
      isSavedForLater: () => false,
      trip: { activeRegion: 'villanova', customInterests: [], customInterestMatches: {}, customInterestEmoji: {}, savedInterests: [], byRegion: {} },
      toggleLandmark: vi.fn(),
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
  vi.doMock('../lib/GeoContext', () => ({ useGeo: () => ({ coords: h.coords, error: h.geoError, loading: !h.coords && !h.geoError, refresh: vi.fn(), refreshing: false }) }));
  vi.doMock('../lib/checkinRules', async (orig) => ({ ...(await orig()), checkinBlockReason: () => null }));
  vi.doMock('../lib/useCheckIn', () => ({ useCheckIn: () => ({ user, firebaseEnabled: true, claimedMap: {}, checkingIn: null, checkIn: vi.fn() }) }));
  vi.doMock('../lib/AuthContext', () => ({ useAuth: () => ({ user, firebaseEnabled: true, loading: false }) }));
  vi.doMock('../lib/RatingsContext', () => ({ useRatings: () => ({ ratings: {}, myReviews: {}, reload: () => Promise.resolve() }) }));
  vi.doMock('../lib/MyPhotosContext', () => ({ useMyPhotos: () => ({ myPhotos: {} }) }));
  vi.doMock('../lib/LandmarkEditsContext', () => ({ useLandmarkEdits: () => ({ applyEdit: (l) => l }) }));
  vi.doMock('../lib/UnitsContext', () => ({ useUnits: () => ({ units: 'imperial' }), formatDistance: () => '' }));
  vi.doMock('../lib/FriendsContext', () => ({ useFriends: () => ({ myProfile: null }) }));
  vi.doMock('../lib/useTopRatings', () => ({ TOP_RANK_MAX: 50, useTopRatings: (list, enabled) => h.top({ list, enabled }) }));
  vi.doMock('../lib/usePageRatings', () => ({ usePageRatings: () => ({}), ratingKey: (l) => l.id }));
  vi.doMock('../lib/maprRank/modelStore.js', () => ({ loadMaprModels: () => new Promise(() => {}) }));
  vi.doMock('../components/ratings/RatingsCardLine', () => ({ default: () => <span className="tag google-line">Google</span> }));
  vi.doMock('../components/SaveLandmarkButton', () => ({ default: () => <button type="button" aria-label="Save" /> }));
  vi.doMock('../lib/customLandmarks', () => ({ getCustomLandmarks: () => Promise.resolve([]) }));
  const { default: LandmarkSelection } = await import('./LandmarkSelection.jsx');
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  const draw = () =>
    act(async () =>
      root.render(
        <MemoryRouter>
          <LandmarkSelection />
        </MemoryRouter>
      )
    );
  await draw();
  return draw;
}

// Villanova's places win a name two cities share (the list opens on Villanova
// once you're there).
const byName = new Map([...ALL_LANDMARKS].reverse().sort((a, b) => (a.regionId === 'villanova') - (b.regionId === 'villanova')).map((l) => [l.name, l]));
// The names on the page, in order (the category icons stripped).
const names = () => [...el.querySelectorAll('.landmark-row h4')].map((h4) => h4.lastChild.textContent);
const shown = () => names().map((n) => byName.get(n));
const sortTab = (text) => [...el.querySelectorAll('.lm-sort-tabs .tab-btn')].find((b) => b.textContent.includes(text));
const tap = (b) => act(async () => b.click());
const aToZ = (list) => [...list].sort((a, b) => a.localeCompare(b));
const reviewCount = (l) => reviewsFor(l).google.count;

describe('Landmarks sorts change the order (owner, 2026-12-15)', () => {
  it('the fixture: nearest first, most reviewed first and A to Z are three different orders', async () => {
    await renderIt({ coords: { lat: HERE.lat, lng: HERE.lng } });
    const all = ALL_LANDMARKS.filter((l) => l.regionId === 'villanova' && !isRestaurantOrMall(l));
    const near = [...all].sort((a, b) => distanceMeters(HERE.lat, HERE.lng, a.lat, a.lng) - distanceMeters(HERE.lat, HERE.lng, b.lat, b.lng))[0];
    const reviewed = [...all].sort((a, b) => reviewCount(b) - reviewCount(a))[0];
    const first = aToZ(all.map((l) => l.name))[0];
    expect(new Set([near.name, reviewed.name, first]).size).toBe(3);
  });

  it('Near Me lists the nearest place first, the whole page nearest first, not re-sorted by reviews', async () => {
    await renderIt({ coords: { lat: HERE.lat, lng: HERE.lng } });
    await tap(sortTab('Near Me'));
    expect(sortTab('Near Me').getAttribute('aria-pressed')).toBe('true');
    const d = shown().map((l) => distanceMeters(HERE.lat, HERE.lng, l.lat, l.lng));
    expect(names()[0]).toBe('Mendel Field');
    expect(d).toEqual([...d].sort((a, b) => a - b));
  });

  it('Popular lists the most reviewed first, so it differs from Near Me', async () => {
    await renderIt({ coords: { lat: HERE.lat, lng: HERE.lng } });
    expect(sortTab('Popular').getAttribute('aria-pressed')).toBe('true');
    const popular = names();
    const counts = shown().map(reviewCount);
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
    await tap(sortTab('Near Me'));
    expect(names()).not.toEqual(popular);
  });

  it('tapping the active sort off lists A to Z, not by reviews', async () => {
    await renderIt({ coords: { lat: HERE.lat, lng: HERE.lng } });
    await tap(sortTab('Popular'));
    expect(sortTab('Popular').getAttribute('aria-pressed')).toBe('false');
    expect(names()).toEqual(aToZ(names()));
  });

  it('Popular re-sorts when Google answers arrive after the wait, not only once', async () => {
    let late = {};
    const draw = await renderIt({
      top: ({ list, enabled }) => ({ ready: true, google: {}, live: enabled ? Object.fromEntries(list.filter((l) => late[l.id]).map((l) => [l.id, late[l.id]])) : {} }),
    });
    const before = names();
    expect(before).toEqual(aToZ(before));
    // The last place A to Z gets the most reviews once its answer lands.
    const last = byName.get(before.at(-1));
    late = { [last.id]: { google: { rating: 4.2, count: 99999 } } };
    await draw();
    expect(names()[0]).toBe(last.name);
  });

  it('Near Me without a location says so and lists A to Z, not the Popular order', async () => {
    await renderIt({ geoError: 'Location is off.' });
    await tap(sortTab('Near Me'));
    expect(el.textContent).toContain('Turn on location to list what is closest');
    expect(names()).toEqual(aToZ(names()));
  });

  it("Near Me while the location loads says it's finding what's closest", async () => {
    await renderIt();
    await tap(sortTab('Near Me'));
    expect(el.textContent).toContain("Finding what's closest to me");
  });

  it('signed out, Popular says it needs sign-in for Google reviews instead of silently showing A to Z', async () => {
    await renderIt({ signedOut: true });
    expect(sortTab('Popular').getAttribute('aria-pressed')).toBe('true');
    expect(el.textContent).toContain('Sign in to rank by Google reviews');
  });
});
