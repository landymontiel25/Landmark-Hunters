// @vitest-environment jsdom
// The itinerary's order (owner, 2027-01-01): exactly Optimized route (the
// default: the route optimizer from where you are) and Custom order (the
// order you dragged). By reviews is gone; an old 'reviews' or 'nearest'
// pick opens as Optimized route.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act, useEffect } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
Element.prototype.scrollIntoView = Element.prototype.scrollIntoView || (() => {});

const h = vi.hoisted(() => {
  const user = { uid: 'me' };
  return {
    auth: { user, firebaseEnabled: true, loading: false },
    favorites: { favorites: [], ready: true, signedIn: true },
    toast: { show: () => 0, dismiss: () => {} },
    // Next to Riverhorse on Main.
    geo: { coords: { lat: 40.6447, lng: -111.4962 }, refresh: () => {}, refreshing: false },
    checkIn: { user, firebaseEnabled: true, claimedMap: {}, checkingIn: null, checkIn: () => {} },
    friends: { myUsername: 'me', myProfile: null },
    photos: { myPhotos: {} },
    ratings: { ratings: {}, myReviews: {}, reload: () => Promise.resolve() },
    units: { units: 'imperial' },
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
vi.mock('../lib/routing', async (orig) => ({
  ...(await orig()),
  enhanceRouteWithDrivingTimes: (_o, route) => Promise.resolve(route),
  routeFor: async () => ({ points: [], steps: [] }),
}));
vi.mock('react-leaflet', () => {
  const Stub = ({ children }) => <div>{children}</div>;
  return { MapContainer: Stub, TileLayer: Stub, Marker: Stub, Pane: Stub, Popup: Stub, Polyline: () => null, useMap: () => ({ invalidateSize() {}, setView() {}, fitBounds() {} }) };
});

// Saved (custom) order: McPolin Farm first, far from you.
const IDS = ['mcpolin-farm', 'riverhorse-on-main', 'the-hirsch-goldener-hirsch'];

let container;
let root;
// Where Directions sent you, and with what.
const seenLoc = { current: null };
function LocationProbe() {
  const loc = useLocation();
  useEffect(() => {
    seenLoc.current = loc;
  });
  return null;
}
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  localStorage.clear();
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
          <LocationProbe />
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
// What the route optimizer gives from where you are, over these stops.
async function optimizedNames() {
  const { getRegion } = await import('../data/regions');
  const { buildNearestNeighborRoute } = await import('../lib/routing');
  const stops = getRegion('park-city').landmarks.filter((l) => IDS.includes(l.id));
  return buildNearestNeighborRoute(h.geo.coords, stops).map((l) => l.name);
}
const CUSTOM = ['McPolin Farm', 'Riverhorse on Main', 'The Hirsch, Goldener Hirsch'];

describe('Itinerary order', () => {
  it('shows exactly Optimized route and Custom order, Optimized route on by default', async () => {
    await render();
    expect(sortButtons().map((b) => b.textContent)).toEqual(['Optimized route', 'Custom order']);
    expect(sortButton('Optimized route').getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('.screen-subtitle').textContent).toContain('Optimized route from your current location');
    expect(container.querySelector('.itin-sort-seg').textContent).not.toMatch(/review|nearest/i);
    const optimized = await optimizedNames();
    expect(optimized).not.toEqual(CUSTOM);
    expect(order()).toEqual(optimized);
  }, 60000);

  it("a remembered 'reviews' or 'nearest' pick opens as Optimized route", async () => {
    for (const pref of ['reviews', 'nearest']) {
      await render({ pref });
      expect(sortButton('Optimized route').getAttribute('aria-pressed')).toBe('true');
      expect(order()).toEqual(await optimizedNames());
      act(() => root.unmount());
      root = null;
      container.remove();
    }
  }, 60000);

  it('Custom order is the saved order; Optimized route puts the optimizer back', async () => {
    await render();
    act(() => sortButton('Custom order').click());
    expect(sortButton('Custom order').getAttribute('aria-pressed')).toBe('true');
    expect(order()).toEqual(CUSTOM);
    act(() => sortButton('Optimized route').click());
    expect(order()).toEqual(await optimizedNames());
  }, 60000);

  // Owner, 2027-01-01: the Map's route editor gets every stop in the list's
  // order, checked-in ones too (green there), so its numbers are the list's.
  it("Directions hands the Map every stop in the list's order, checked-in ones included", async () => {
    h.checkIn = { ...h.checkIn, claimedMap: { 'riverhorse-on-main': true } };
    try {
      await render();
      const names = order();
      await act(async () => [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Directions').click());
      const tr = seenLoc.current.state?.tripRoute;
      expect(tr.stops.map((st) => st.name)).toEqual(names);
      expect(tr.stops.map((st) => st.id)).toContain('riverhorse-on-main');
      expect(tr.organize).toBe('optimized');
    } finally {
      h.checkIn = { ...h.checkIn, claimedMap: {} };
    }
  }, 60000);
});

