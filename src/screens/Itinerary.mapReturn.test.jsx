// @vitest-environment jsdom
// Owner, 2026-12-31: itinerary Map -> a numbered stop's Details -> the
// landmark page -> Back lands on the itinerary's Map again, where it was
// (same spot and zoom) with that stop's card open. Back from a stop opened
// from the List still lands on the List.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route, useNavigate } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
Element.prototype.scrollIntoView = Element.prototype.scrollIntoView || (() => {});

const h = vi.hoisted(() => {
  const user = { uid: 'me' };
  return {
    auth: { user, firebaseEnabled: true, loading: false },
    favorites: { favorites: [], ready: true, signedIn: true },
    toast: { show: () => 0, dismiss: () => {} },
    geo: { coords: { lat: 40.6461, lng: -111.498 }, refresh: () => {}, refreshing: false },
    checkIn: { user, firebaseEnabled: true, claimedMap: {}, checkingIn: null, checkIn: () => {} },
    friends: { myUsername: 'me', myProfile: null },
    photos: { myPhotos: {} },
    ratings: { ratings: {}, myReviews: {}, reload: () => Promise.resolve() },
    units: { units: 'imperial' },
    markers: [],
    map: null,
    view: { center: { lat: 40.65, lng: -111.5 }, zoom: 15 },
    navigate: null,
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
// A list row opens its stop's page, as the real card does.
vi.mock('../components/StopCard', () => ({
  default: ({ stop }) => (
    <button type="button" className="stub-stop" onClick={() => h.navigate(`/landmarks/${stop.regionId}/${stop.id}`)}>
      {stop.name}
    </button>
  ),
}));
vi.mock('../lib/routing', async (orig) => ({
  ...(await orig()),
  enhanceRouteWithDrivingTimes: (_o, route) => Promise.resolve(route),
}));
vi.mock('../components/DirectionsButton', () => ({ default: () => null }));
// Leaflet doesn't draw in jsdom: one recorded map; each Marker records its
// number and handlers, with its popup's buttons inside it.
vi.mock('react-leaflet', () => {
  const Stub = ({ children }) => <div>{children}</div>;
  return {
    MapContainer: Stub,
    TileLayer: Stub,
    Popup: Stub,
    Pane: Stub,
    Polyline: () => null,
    useMap: () =>
      (h.map ||= {
        invalidateSize() {},
        setView: vi.fn(),
        fitBounds: vi.fn(),
        getCenter: () => h.view.center,
        getZoom: () => h.view.zoom,
        getSize: () => ({ x: 390, y: 480 }),
      }),
    Marker: ({ icon, eventHandlers, children }) => {
      const n = icon.options.html.match(/>([^<]+)</)?.[1];
      h.markers.push({ n, eventHandlers });
      return (
        <div className="stub-marker" data-n={n} data-html={icon.options.html}>
          {children}
        </div>
      );
    },
  };
});

const IDS = ['the-hirsch-goldener-hirsch', 'riverhorse-on-main', 'historic-main-street-park-city', 'mcpolin-farm'];

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  localStorage.clear();
  sessionStorage.clear();
  h.markers.length = 0;
  h.map = null;
});

// The landmark page, down to its Back (navigate(-1), as goBack does).
function DetailStub() {
  const navigate = useNavigate();
  return (
    <button type="button" className="stub-back" onClick={() => navigate(-1)}>
      Back
    </button>
  );
}
function NavProbe() {
  h.navigate = useNavigate();
  return null;
}

async function render() {
  localStorage.setItem('landmarkhunters.trip.v1', JSON.stringify({ byRegion: { 'park-city': IDS } }));
  localStorage.setItem('lh.draft.v1.itinerary.openRegion', JSON.stringify({ v: 'park-city', t: Date.now() }));
  const { default: Itinerary } = await import('./Itinerary.jsx');
  const { TripProvider } = await import('../lib/TripContext');
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () =>
    (root = createRoot(container)).render(
      <MemoryRouter initialEntries={['/itinerary']}>
        <TripProvider>
          <NavProbe />
          <Routes>
            <Route path="/itinerary" element={<Itinerary />} />
            <Route path="/landmarks/:region/:id" element={<DetailStub />} />
          </Routes>
        </TripProvider>
      </MemoryRouter>
    )
  );
  await settle();
}
const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
const $$ = (sel) => [...container.querySelectorAll(sel)];
const tab = (name) => $$('button.tab-btn').find((b) => b.textContent.trim() === name);
const onMap = () => tab('Map')?.getAttribute('aria-pressed') === 'true' && !!container.querySelector('.itinerary-map');
const back = async () => {
  await act(async () => container.querySelector('.stub-back').click());
  await settle();
};

describe('Itinerary: Back from a stop opened on its map (owner, 2026-12-31)', () => {
  it('returns to the map at the same spot and zoom, with that stop open', async () => {
    await render();
    await act(async () => tab('Map').click());
    expect(onMap()).toBe(true);
    // The traveler panned and zoomed, then opened stop 3's Details.
    h.view = { center: { lat: 40.6512, lng: -111.5034 }, zoom: 16.5 };
    const stop3 = container.querySelector('.stub-marker[data-n="3"]');
    await act(async () => [...stop3.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Details').click());
    expect(container.querySelector('.stub-back')).not.toBeNull();
    h.markers.length = 0;
    h.map.setView.mockClear();
    h.map.fitBounds.mockClear();
    await back();
    // The Map again, not the List.
    expect(onMap()).toBe(true);
    // Put back where it was, with no jump to the whole route.
    expect(h.map.setView).toHaveBeenCalledWith([40.6512, -111.5034], 16.5, { animate: false });
    expect(h.map.fitBounds).not.toHaveBeenCalled();
    // Stop 3's card opens again (and only stop 3's).
    const reopen = h.markers.filter((m) => m.eventHandlers?.add);
    expect([...new Set(reopen.map((m) => m.n))]).toEqual(['3']);
    const openPopup = vi.fn();
    reopen.at(-1).eventHandlers.add({ target: { openPopup } });
    expect(openPopup).toHaveBeenCalledTimes(1);
    // Used once: it doesn't come back on a later visit.
    expect(sessionStorage.getItem('lh.itinMapReturn')).toBeNull();
  }, 60000);

  it('Back from a stop opened from the List returns to the List', async () => {
    await render();
    expect(tab('List').getAttribute('aria-pressed')).toBe('true');
    await act(async () => container.querySelector('.stub-stop').click());
    expect(container.querySelector('.stub-back')).not.toBeNull();
    await back();
    expect(tab('List').getAttribute('aria-pressed')).toBe('true');
    expect(onMap()).toBe(false);
  }, 60000);

  it('after coming back to the map, a stop opened from the List still returns to the List', async () => {
    await render();
    await act(async () => tab('Map').click());
    const stop1 = container.querySelector('.stub-marker[data-n="1"]');
    await act(async () => [...stop1.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Details').click());
    await back();
    expect(onMap()).toBe(true);
    await act(async () => tab('List').click());
    await act(async () => container.querySelector('.stub-stop').click());
    await back();
    expect(tab('List').getAttribute('aria-pressed')).toBe('true');
    expect(onMap()).toBe(false);
  }, 60000);

  // Owner, 2027-01-01: the itinerary map's numbers are blue until you've
  // checked in there and green after, like every landmark pin.
  it('numbered pins are blue to do and green once checked in', async () => {
    h.checkIn = { ...h.checkIn, claimedMap: { [IDS[0]]: true } };
    try {
      await render();
      await act(async () => tab('Map').click());
      const pins = $$('.stub-marker[data-n]').map((m) => ({ html: m.dataset.html, name: m.textContent }));
      const done = pins.filter((p) => p.html.includes('stop-num-done'));
      const todo = pins.filter((p) => p.html.includes('stop-num-todo'));
      expect(done).toHaveLength(1);
      expect(todo).toHaveLength(IDS.length - 1);
      expect(pins.every((p) => !/style=/.test(p.html))).toBe(true);
    } finally {
      h.checkIn = { ...h.checkIn, claimedMap: {} };
    }
  }, 60000);
});
