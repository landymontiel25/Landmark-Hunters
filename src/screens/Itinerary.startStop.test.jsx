// @vitest-environment jsdom
// Owner, 2026-12-14: a starting point you entered is stop 1 of the trip, in
// the list, the header's count and pin 1 on the map, and the landmarks count
// on from 2. Where you are alone (GPS) stays the unnumbered START pin.
// Waldorf Astoria Park City (an approximate point; it isn't a catalog place)
// and four real Park City landmarks.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => {
  const user = { uid: 'me' };
  return {
    auth: { user, firebaseEnabled: true, loading: false },
    favorites: { favorites: [], ready: true, signedIn: true },
    toast: { show: () => 0, dismiss: () => {} },
    geo: { coords: null, refresh: () => {}, refreshing: false },
    checkIn: { user, firebaseEnabled: true, claimedMap: {}, checkingIn: null, checkIn: () => {} },
    friends: { myUsername: 'me', myProfile: null },
    photos: { myPhotos: {} },
    ratings: { ratings: {}, myReviews: {}, reload: () => Promise.resolve() },
    units: { units: 'imperial' },
    markers: [],
    lines: [],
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
// No road-time lookups: the straight-line estimates stay.
vi.mock('../lib/routing', async (orig) => ({ ...(await orig()), enhanceRouteWithDrivingTimes: (_o, route) => Promise.resolve(route) }));
// Leaflet doesn't draw in jsdom: each Marker records its point and label.
vi.mock('react-leaflet', () => {
  const Stub = ({ children }) => <div>{children}</div>;
  return {
    MapContainer: Stub,
    TileLayer: Stub,
    Popup: Stub,
    CircleMarker: Stub,
    useMap: () => ({ invalidateSize() {}, setView() {}, fitBounds() {} }),
    Polyline: ({ positions }) => {
      h.lines.push(positions);
      return null;
    },
    Marker: ({ position, icon, children }) => {
      h.markers.push({ position, html: icon.options.html });
      return <div className="stub-marker">{children}</div>;
    },
  };
});

const WALDORF = { lat: 40.6869, lng: -111.5478 };
const IDS = ['the-hirsch-goldener-hirsch', 'riverhorse-on-main', 'historic-main-street-park-city', 'mcpolin-farm'];

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  localStorage.clear();
  h.geo.coords = null;
});

// before: rendered inside the trip store ahead of the tab (it may write to
// the store as it mounts).
async function render(trip, before = null) {
  localStorage.setItem('landmarkhunters.trip.v1', JSON.stringify({ byRegion: { 'park-city': IDS }, ...trip }));
  localStorage.setItem('lh.draft.v1.itinerary.openRegion', JSON.stringify({ v: 'park-city', t: Date.now() }));
  const { default: Itinerary } = await import('./Itinerary.jsx');
  const { TripProvider } = await import('../lib/TripContext');
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () =>
    (root = createRoot(container)).render(
      <MemoryRouter initialEntries={['/itinerary']}>
        <TripProvider>
          {before}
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
const numbers = () => $$('.route-step .route-num').map((n) => n.textContent);
const names = () => $$('.route-step .it-stop').map((n) => n.textContent.replace(/Your starting point$/, ''));
const pinNumbers = () => h.markers.map((m) => m.html.match(/>([^<]+)</)[1]);
async function openMap() {
  h.markers.length = 0;
  h.lines.length = 0;
  const btn = $$('button').find((b) => b.textContent.trim() === 'Map' && b.classList.contains('tab-btn'));
  await act(async () => btn.click());
}

describe('Itinerary: a starting point you entered is stop 1', () => {
  it('Waldorf Astoria Park City is 1, the landmarks are 2 to 5, in the list, the header and the map', async () => {
    const el = await render({ startingLocation: 'Waldorf Astoria Park City', startingCoords: WALDORF });
    expect(numbers()).toEqual(['1', '2', '3', '4', '5']);
    expect(names()).toEqual(['Waldorf Astoria Park City', 'McPolin Farm', 'Historic Main Street', 'Riverhorse on Main', 'The Hirsch, Goldener Hirsch']);
    expect(el.querySelector('p.nl-label').textContent).toBe('Park City · 5 stops');
    // The drive from the start to the first landmark sits under its card.
    const legs = $$('.route-travel').map((n) => n.textContent);
    expect(legs).toHaveLength(4);
    expect(legs[0]).toMatch(/from your starting point$/);
    expect(legs[1]).toMatch(/from the last stop$/);

    await openMap();
    expect(pinNumbers()).toEqual(['1', '2', '3', '4', '5']);
    expect(h.markers[0].position).toEqual([WALDORF.lat, WALDORF.lng]);
    expect(el.textContent).toContain('1. Waldorf Astoria Park City');
    expect(el.textContent).toContain('2. McPolin Farm');
    expect(h.markers.some((m) => m.html.includes('START'))).toBe(false);
    // The line starts at the start.
    expect(h.lines.at(-1)[0]).toEqual([WALDORF.lat, WALDORF.lng]);
  }, 60000);

  it('the entered start wins over live GPS', async () => {
    // Somewhere in Salt Lake City.
    h.geo.coords = { lat: 40.7608, lng: -111.891 };
    const el = await render({ startingLocation: 'Waldorf Astoria Park City', startingCoords: WALDORF });
    expect(numbers()).toEqual(['1', '2', '3', '4', '5']);
    expect(names()[0]).toBe('Waldorf Astoria Park City');
    expect(el.querySelector('p.nl-label').textContent).toBe('Park City · 5 stops');
  }, 60000);

  it('with no start entered: the landmarks are 1 to 4, and where you are is the unnumbered START pin', async () => {
    h.geo.coords = WALDORF;
    const el = await render({});
    expect(numbers()).toEqual(['1', '2', '3', '4']);
    expect(names()[0]).toBe('McPolin Farm');
    expect(el.querySelector('p.nl-label').textContent).toBe('Park City · 4 stops');
    expect($$('.route-travel')[0].textContent).toMatch(/from you$/);

    await openMap();
    expect(pinNumbers()).toEqual(['START', '1', '2', '3', '4']);
  }, 60000);

  it('a start more than 80 km away (a home address in another city) is not a stop: landmarks 1 to 4, as before', async () => {
    h.geo.coords = WALDORF;
    const el = await render({ startingLocation: '1 Main St, Philadelphia', startingCoords: { lat: 39.9526, lng: -75.1652 } });
    expect(numbers()).toEqual(['1', '2', '3', '4']);
    expect(names()[0]).toBe('McPolin Farm');
    expect(el.querySelector('p.nl-label').textContent).toBe('Park City · 4 stops');
    expect($$('.route-step-start')).toHaveLength(0);
    // Ordered from where you are, as before.
    expect($$('.route-travel')[0].textContent).toMatch(/from you$/);

    await openMap();
    expect(pinNumbers()).toEqual(['START', '1', '2', '3', '4']);
    await act(async () => $$('button').find((b) => b.textContent.includes('My Itineraries')).click());
    expect(el.querySelector('.itin-city-card .itin-card-times').textContent).toMatch(/^4 stops/);
  }, 60000);

  it('a trip built from Waldorf Astoria Park City and saved opens with the Waldorf as stop 1', async () => {
    const { buildTrip, planCityFor, saveTripToItinerary } = await import('../lib/planBuilder');
    const { ALL_LANDMARKS } = await import('../data/regions');
    const { useTrip } = await import('../lib/TripContext');
    const { useEffect } = await import('react');
    const built = buildTrip({
      mode: 'itinerary',
      city: planCityFor('park-city'),
      picks: IDS.map((id) => ALL_LANDMARKS.find((l) => l.id === id)),
      start: { name: 'Waldorf Astoria Park City', ...WALDORF },
    });
    function Save() {
      const actions = useTrip();
      useEffect(() => {
        saveTripToItinerary(actions, built);
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);
      return null;
    }
    const el = await render({ byRegion: {} }, <Save />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    const saved = JSON.parse(localStorage.getItem('landmarkhunters.trip.v1'));
    expect(saved.startingLocation).toBe('Waldorf Astoria Park City');
    expect(saved.startingCoords).toEqual(WALDORF);
    expect(numbers()).toEqual(['1', '2', '3', '4', '5']);
    expect(names()).toEqual(['Waldorf Astoria Park City', 'McPolin Farm', 'Historic Main Street', 'Riverhorse on Main', 'The Hirsch, Goldener Hirsch']);
    expect(el.querySelector('p.nl-label').textContent).toBe('Park City · 5 stops');
  }, 60000);

  it('the My Itineraries card counts the start too', async () => {
    const el = await render({ startingLocation: 'Waldorf Astoria Park City', startingCoords: WALDORF });
    await act(async () => $$('button').find((b) => b.textContent.includes('My Itineraries')).click());
    expect(el.querySelector('.itin-city-card .itin-card-times').textContent).toMatch(/^5 stops/);
  }, 60000);
});
