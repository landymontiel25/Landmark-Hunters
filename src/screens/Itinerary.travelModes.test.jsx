// @vitest-environment jsdom
// "How are you getting around?" on an open itinerary (owner, 2026-12-24):
// always Drive, Walk, Bus, Bike in that order, even when the stops are too
// far apart for the old walking rule, and Walk sets walking leg times and
// walking Google Maps links. A Boat pick saved before falls back.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Each hook answers the same object every render, as the real contexts do;
// a fresh {} each time re-runs the route's memos and effects forever.
const h = vi.hoisted(() => {
  const user = { uid: 'me', isAnonymous: false };
  return {
    user,
    guest: { uid: 'guest-1', isAnonymous: true },
    auth: { user, firebaseEnabled: true, loading: false },
    favorites: { favorites: [], ready: true, signedIn: true },
    toast: { show: vi.fn(() => 0), dismiss: () => {} },
    geo: { coords: null, refresh: () => {}, refreshing: false },
    checkIn: { user, firebaseEnabled: true, claimedMap: {}, checkingIn: null, checkIn: () => {} },
    friends: { myUsername: 'me', myProfile: null },
    photos: { myPhotos: {} },
    ratings: { ratings: {}, myReviews: {}, reload: () => Promise.resolve() },
    units: { units: 'imperial' },
    edits: { applyEdit: (l) => l },
    top: { ready: true, google: {}, live: {} },
    page: {},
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
vi.mock('../lib/LandmarkEditsContext', () => ({ useLandmarkEdits: () => h.edits }));
vi.mock('../lib/groupTrips', () => ({ listMyGroupTrips: async () => [], listMyGroupInvites: async () => [], acceptGroupInvite: vi.fn(), declineGroupInvite: vi.fn(), createGroupTrip: vi.fn(), MAX_GROUP_MEMBERS: 25 }));
vi.mock('../lib/customLandmarks', () => ({ getCustomLandmarks: async () => [] }));
// Network-backed pieces of the Landmarks list.
vi.mock('../lib/useTopRatings', () => ({ TOP_RANK_MAX: 50, useTopRatings: () => h.top }));
vi.mock('../lib/usePageRatings', () => ({ usePageRatings: () => h.page, ratingKey: (l) => l.id }));
vi.mock('../lib/maprRank/modelStore.js', () => ({ loadMaprModels: () => new Promise(() => {}) }));
vi.mock('../components/ratings/RatingsCardLine', () => ({ default: () => <span className="tag google-line">Google</span> }));
vi.mock('../components/SaveLandmarkButton', () => ({ default: () => <button type="button" aria-label="Save" /> }));
vi.mock('react-leaflet', () => {
  const Stub = ({ children }) => <div>{children}</div>;
  return { MapContainer: Stub, TileLayer: Stub, Marker: Stub, Popup: Stub, Polyline: Stub, CircleMarker: Stub, useMap: () => ({}) };
});

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  localStorage.clear();
});

const MADRID = ['palacio-real-de-madrid', 'museo-del-prado'];

// A Madrid itinerary, already open.
async function render(trip) {
  localStorage.setItem('landmarkhunters.trip.v1', JSON.stringify(trip));
  localStorage.setItem('lh.draft.v1.itinerary.openRegion', JSON.stringify({ v: 'madrid', t: Date.now() }));
  const { default: Itinerary } = await import('./Itinerary.jsx');
  const { TripProvider } = await import('../lib/TripContext');
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () =>
    (root = createRoot(container)).render(
      <MemoryRouter initialEntries={['/itinerary']}>
        <TripProvider>
          <Routes>
            <Route path="/itinerary" element={<Itinerary />} />
          </Routes>
        </TripProvider>
      </MemoryRouter>
    )
  );
  return container;
}
const pills = (el) => [...el.querySelectorAll('.itin-mode-pill')];
const lit = (el) => pills(el).find((b) => b.getAttribute('aria-checked') === 'true')?.textContent;
const googleLinks = (el) => [...el.querySelectorAll('.itin-trip-actions a')].map((a) => a.getAttribute('href'));

beforeEach(() => {
  // Where the phone is now: about 5 km from the stops, past the old 3 km
  // walking limit.
  h.geo = { ...h.geo, coords: { lat: 40.45, lng: -3.69 } };
  // Road times (OSRM) are not under test here.
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
});
afterEach(() => vi.unstubAllGlobals());

describe('Itinerary: how are you getting around', () => {
  it('offers Drive, Walk, Bus, Bike in that order; Walk gives walking legs and walking Google Maps links', async () => {
    const el = await render({ byRegion: { madrid: MADRID } });
    expect(pills(el).map((b) => b.textContent)).toEqual(['Drive', 'Walk', 'Bus', 'Bike']);
    expect(lit(el)).toBe('Drive');
    const walk = pills(el).find((b) => b.textContent === 'Walk');
    await act(async () => walk.click());
    expect(lit(el)).toBe('Walk');
    const legs = [...el.querySelectorAll('.route-travel')].map((d) => d.textContent);
    expect(legs.length).toBeGreaterThan(0);
    expect(legs.every((t) => / walk /.test(t))).toBe(true);
    const links = googleLinks(el);
    expect(links.length).toBeGreaterThan(0);
    expect(links.every((href) => href.includes('travelmode=walking'))).toBe(true);
  });

  it('a Boat pick saved before falls back to the suggestion among the four', async () => {
    localStorage.setItem('lh.draft.v1.itin-mode.madrid', JSON.stringify({ v: 'boat', t: Date.now() }));
    const el = await render({ byRegion: { madrid: MADRID } });
    expect(pills(el).map((b) => b.textContent)).toEqual(['Drive', 'Walk', 'Bus', 'Bike']);
    expect(lit(el)).toBe('Drive');
  });
});
