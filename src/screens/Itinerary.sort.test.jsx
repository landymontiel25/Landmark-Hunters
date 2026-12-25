// @vitest-environment jsdom
// The itinerary's sort (owner, 2026-12-24): Nearest to me (the default), By
// reviews, My order. The Google review counts load when the itinerary opens,
// so pressing By reviews reorders at once, with no waiting.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
Element.prototype.scrollIntoView = Element.prototype.scrollIntoView || (() => {});

const h = vi.hoisted(() => {
  const user = { uid: 'me' };
  return {
    auth: { user, firebaseEnabled: true, loading: false },
    favorites: { favorites: [], ready: true, signedIn: true },
    toast: { show: () => 0, dismiss: () => {} },
    // Next to Riverhorse on Main: nearest is Riverhorse, then The Hirsch, then McPolin Farm.
    geo: { coords: { lat: 40.6447, lng: -111.4962 }, refresh: () => {}, refreshing: false },
    checkIn: { user, firebaseEnabled: true, claimedMap: {}, checkingIn: null, checkIn: () => {} },
    friends: { myUsername: 'me', myProfile: null },
    photos: { myPhotos: {} },
    ratings: { ratings: {}, myReviews: {}, reload: () => Promise.resolve() },
    units: { units: 'imperial' },
    batch: null,
  };
});
vi.mock('../lib/AuthContext', () => ({ useAuth: () => h.auth }));
vi.mock('../lib/FavoritesContext', () => ({ useFavorites: () => h.favorites }));
vi.mock('../lib/ToastContext', async (orig) => ({ ...(await orig()), useToast: () => h.toast }));
vi.mock('../lib/GeoContext', () => ({ useGeo: () => h.geo }));
vi.mock('../lib/useCheckIn', () => ({ useCheckIn: () => h.checkIn }));
vi.mock('../lib/FriendsContext', () => ({ useFriends: () => h.friends }));
vi.mock('../lib/MyPhotosContext', () => ({ useMyPhotos: () => h.photos }));
vi.mock('../lib/RatingsContext', () => ({ useRatings: () => h.ratings }));
vi.mock('../lib/UnitsContext', () => ({ useUnits: () => h.units, formatDistance: () => '' }));
vi.mock('../lib/groupTrips', () => ({ listMyGroupTrips: async () => [], listMyGroupInvites: async () => [], acceptGroupInvite: vi.fn(), declineGroupInvite: vi.fn(), createGroupTrip: vi.fn(), MAX_GROUP_MEMBERS: 25 }));
vi.mock('../lib/customLandmarks', () => ({ getCustomLandmarks: async () => [] }));
vi.mock('../components/StopCard', () => ({ default: ({ stop }) => <div className="card it-stop stub-stop">{stop.name}</div> }));
vi.mock('../lib/landmarkRatings', async (orig) => ({
  ...(await orig()),
  loadLandmarkRatingsBatch: vi.fn((list) => h.batch(list)),
  loadLandmarkRatings: vi.fn(() => new Promise(() => {})),
}));
vi.mock('../lib/routing', async (orig) => ({
  ...(await orig()),
  enhanceRouteWithDrivingTimes: (_o, route) => Promise.resolve(route),
  routeFor: async () => ({ points: [], steps: [] }),
}));
vi.mock('react-leaflet', () => {
  const Stub = ({ children }) => <div>{children}</div>;
  return { MapContainer: Stub, TileLayer: Stub, Marker: Stub, Popup: Stub, Polyline: () => null, CircleMarker: Stub, useMap: () => ({ invalidateSize() {}, setView() {}, fitBounds() {} }) };
});

const IDS = ['riverhorse-on-main', 'the-hirsch-goldener-hirsch', 'mcpolin-farm'];
// The fixture: 120, 5400 and 980 Google reviews.
const COUNTS = { 'riverhorse-on-main': 120, 'the-hirsch-goldener-hirsch': 5400, 'mcpolin-farm': 980 };
const answersFor = (list) => Object.fromEntries(list.map((l) => [l.id, { google: { rating: 4.5, count: COUNTS[l.id] }, googleNoRating: false }]));

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  localStorage.clear();
  h.batch = null;
});

async function render({ pref } = {}) {
  localStorage.setItem('landmarkhunters.trip.v1', JSON.stringify({ byRegion: { 'park-city': IDS } }));
  localStorage.setItem('lh.draft.v1.itinerary.openRegion', JSON.stringify({ v: 'park-city', t: Date.now() }));
  if (pref) localStorage.setItem('lh.draft.v1.itin-sort.v2.park-city', JSON.stringify({ v: pref, t: Date.now() }));
  const { default: Itinerary } = await import('./Itinerary.jsx');
  const { TripProvider } = await import('../lib/TripContext');
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () =>
    (root = createRoot(container)).render(
      <MemoryRouter initialEntries={['/itinerary']}>
        <TripProvider>
          <Itinerary />
        </TripProvider>
      </MemoryRouter>
    )
  );
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
  return container;
}
const $$ = (sel) => [...container.querySelectorAll(sel)];
const order = () => $$('.route-step .stub-stop').map((s) => s.textContent);
const sortButtons = () => $$('.itin-sort-seg button');
const sortButton = (label) => sortButtons().find((b) => b.textContent === label);
const NEAREST = ['Riverhorse on Main', 'The Hirsch, Goldener Hirsch', 'McPolin Farm'];
const BY_REVIEWS = ['The Hirsch, Goldener Hirsch', 'McPolin Farm', 'Riverhorse on Main'];

describe('Itinerary sort', () => {
  it('shows Nearest to me, By reviews, My order, with Nearest to me on by default', async () => {
    h.batch = async (list) => ({ answers: answersFor(list), signedOut: false, message: '' });
    await render();
    expect(sortButtons().map((b) => b.textContent)).toEqual(['Nearest to me', 'By reviews', 'My order']);
    expect(sortButton('Nearest to me').getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('.screen-subtitle').textContent).toContain('Nearest to me');
    expect(container.textContent).not.toMatch(/optimized route/i);
    expect(order()).toEqual(NEAREST);
  }, 60000);

  it("a remembered Optimized Route opens as Nearest to me", async () => {
    h.batch = async (list) => ({ answers: answersFor(list), signedOut: false, message: '' });
    await render({ pref: 'optimized' });
    expect(sortButton('Nearest to me').getAttribute('aria-pressed')).toBe('true');
    expect(order()).toEqual(NEAREST);
  }, 60000);

  it('loads the review counts on open, and By reviews reorders synchronously, most reviews first', async () => {
    h.batch = async (list) => ({ answers: answersFor(list), signedOut: false, message: '' });
    await render();
    const { loadLandmarkRatingsBatch } = await import('../lib/landmarkRatings');
    // Asked once, for every stop, before anyone pressed By reviews.
    expect(loadLandmarkRatingsBatch).toHaveBeenCalledTimes(1);
    expect(loadLandmarkRatingsBatch.mock.calls[0][0].map((l) => l.id).sort()).toEqual([...IDS].sort());
    expect(order()).toEqual(NEAREST);

    // No await between the click and the check: the order is already there.
    const t0 = performance.now();
    act(() => sortButton('By reviews').click());
    const reordered = order();
    const ms = performance.now() - t0;
    expect(reordered).toEqual(BY_REVIEWS);
    expect(sortButton('By reviews').getAttribute('aria-pressed')).toBe('true');
    // For the report: click to the reordered list in the DOM.
    console.log(`[itinerary sort] By reviews click-to-reorder: ${ms.toFixed(1)} ms`);
    // No second lookup for the press.
    expect(loadLandmarkRatingsBatch).toHaveBeenCalledTimes(1);
  }, 60000);

  it('counts still loading at the press: nearest order now, the reviews order as they land, nothing blocking', async () => {
    let land;
    h.batch = (list) => new Promise((resolve) => (land = () => resolve({ answers: answersFor(list), signedOut: false, message: '' })));
    await render();
    act(() => sortButton('By reviews').click());
    expect(order()).toEqual(NEAREST);
    expect(container.querySelector('.itin-sort-seg .spinner')).toBeNull();
    await act(async () => land());
    expect(order()).toEqual(BY_REVIEWS);
  }, 60000);
});
