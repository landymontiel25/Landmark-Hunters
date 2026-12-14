// @vitest-environment jsdom
// Owner, 2026-12-14: a starting point you entered is stop 1 of the trip, in
// the list, the header's count and pin 1 on the map, and the landmarks count
// on from 2. Where you are alone (GPS) stays the unnumbered START pin.
// Waldorf Astoria Park City (an approximate point; it isn't a catalog place)
// and four real Park City landmarks.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act, useEffect } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { useTrip } from '../lib/TripContext';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
// jsdom has no scrollIntoView; directions scroll the map into view on the
// next frame, which can land after a test.
Element.prototype.scrollIntoView = Element.prototype.scrollIntoView || (() => {});

const h = vi.hoisted(() => {
  const user = { uid: 'me' };
  return {
    auth: { user, firebaseEnabled: true, loading: false },
    favorites: { favorites: [], ready: true, signedIn: true },
    toast: { show: (_msg, opts) => ((h.lastToast = opts), 0), dismiss: () => {} },
    lastToast: null,
    loc: null,
    actions: null,
    // Addresses the geocoder finds; any other one never answers.
    found: {},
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
vi.mock('../lib/routing', async (orig) => ({
  ...(await orig()),
  enhanceRouteWithDrivingTimes: (_o, route) => Promise.resolve(route),
  routeFor: async () => ({ points: [], steps: [] }),
}));
vi.mock('../lib/geocode', async (orig) => ({
  ...(await orig()),
  geocodeLocation: (text) => (h.found[text] ? Promise.resolve(h.found[text]) : new Promise(() => {})),
}));
// The in-app directions and the turn-by-turn panel, down to the buttons
// that start a trip on the Map.
vi.mock('../components/DirectionsButton', () => ({
  default: ({ name, onInApp }) => (
    <button type="button" className="stub-directions" data-name={name} onClick={() => onInApp?.()}>
      Directions to {name}
    </button>
  ),
}));
vi.mock('../components/TurnByTurnPanel', () => ({
  default: ({ onStart }) => (
    <button type="button" className="stub-nav-start" onClick={onStart}>
      Start
    </button>
  ),
}));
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
      h.markers.push({ position, html: icon.options.html, anchor: icon.options.iconAnchor });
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
  h.lastToast = null;
  h.loc = null;
  h.actions = null;
  h.found = {};
});

// Where the tab sent you (the Map's directions) and the trip store's actions.
function Probe() {
  const loc = useLocation();
  h.actions = useTrip();
  useEffect(() => {
    h.loc = loc;
  }, [loc]);
  return null;
}

// before: rendered inside the trip store ahead of the tab (it may write to
// the store as it mounts).
async function render(trip, before = null, open = 'park-city') {
  localStorage.setItem('landmarkhunters.trip.v1', JSON.stringify({ byRegion: { 'park-city': IDS }, ...trip }));
  if (open) localStorage.setItem('lh.draft.v1.itinerary.openRegion', JSON.stringify({ v: open, t: Date.now() }));
  const { default: Itinerary } = await import('./Itinerary.jsx');
  const { TripProvider } = await import('../lib/TripContext');
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () =>
    (root = createRoot(container)).render(
      <MemoryRouter initialEntries={['/itinerary']}>
        <TripProvider>
          <Probe />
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

  // Saves `built` through the real store as the tab mounts.
  async function saver(built) {
    const { saveTripToItinerary } = await import('../lib/planBuilder');
    const { useTrip } = await import('../lib/TripContext');
    const { useEffect } = await import('react');
    return function Save() {
      const actions = useTrip();
      useEffect(() => {
        saveTripToItinerary(actions, built);
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);
      return null;
    };
  }
  async function parkCityTrip(start) {
    const { buildTrip, planCityFor } = await import('../lib/planBuilder');
    const { ALL_LANDMARKS } = await import('../data/regions');
    return buildTrip({ mode: 'itinerary', city: planCityFor('park-city'), picks: IDS.map((id) => ALL_LANDMARKS.find((l) => l.id === id)), start });
  }
  const settle = () =>
    act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

  it('a trip built from Waldorf Astoria Park City and saved opens with the Waldorf as stop 1', async () => {
    const Save = await saver(await parkCityTrip({ name: 'Waldorf Astoria Park City', ...WALDORF }));
    const el = await render({ byRegion: {} }, <Save />);
    await settle();
    const saved = JSON.parse(localStorage.getItem('landmarkhunters.trip.v1'));
    expect(saved.startsByRegion['park-city']).toEqual({ name: 'Waldorf Astoria Park City', ...WALDORF });
    expect(numbers()).toEqual(['1', '2', '3', '4', '5']);
    expect(names()).toEqual(['Waldorf Astoria Park City', 'McPolin Farm', 'Historic Main Street', 'Riverhorse on Main', 'The Hirsch, Goldener Hirsch']);
    expect(el.querySelector('p.nl-label').textContent).toBe('Park City · 5 stops');
  }, 60000);

  it('saving the Park City trip from the Waldorf leaves a Miami itinerary and the shared start alone', async () => {
    const miamiStart = { startingLocation: 'Miami hotel', startingCoords: { lat: 25.7617, lng: -80.1918 }, startingSource: 'entered' };
    const Save = await saver(await parkCityTrip({ name: 'Waldorf Astoria Park City', ...WALDORF }));
    const el = await render({ byRegion: { miami: ['vizcaya-museum-and-gardens'] }, ...miamiStart }, <Save />, 'miami');
    await settle();
    const saved = JSON.parse(localStorage.getItem('landmarkhunters.trip.v1'));
    expect(saved).toMatchObject(miamiStart);
    expect(saved.startsByRegion).toEqual({ 'park-city': { name: 'Waldorf Astoria Park City', ...WALDORF } });
    // Miami still opens from its own start.
    expect(names()[0]).toBe('Miami hotel');
    expect(el.querySelector('p.nl-label').textContent).toMatch(/^Miami · \d+ stops?$/);
  }, 60000);

  it('a Park City plan saved with no start opens with the landmarks from 1, even with a shared start near Park City', async () => {
    const Save = await saver(await parkCityTrip(null));
    const el = await render(
      { byRegion: {}, startingLocation: 'Waldorf Astoria Park City', startingCoords: WALDORF, startingSource: 'entered' },
      <Save />
    );
    await settle();
    expect(numbers()).toEqual(['1', '2', '3', '4']);
    expect($$('.route-step-start')).toHaveLength(0);
    expect(el.querySelector('p.nl-label').textContent).toBe('Park City · 4 stops');
  }, 60000);

  it.each([
    ['"Use My Current Location"', { startingLocation: '2100 Frostwood Dr, Park City', startingCoords: WALDORF, startingSource: 'gps' }],
    ['an older GPS start (its label, no source)', { startingLocation: 'Your Current Location', startingCoords: WALDORF }],
    ['your saved home', { startingLocation: '2100 Frostwood Dr, Park City', startingCoords: WALDORF, startingSource: 'home' }],
  ])('a start from %s is not numbered: landmarks 1 to 4 and the START pin, as before', async (_label, start) => {
    const el = await render(start);
    expect(numbers()).toEqual(['1', '2', '3', '4']);
    expect($$('.route-step-start')).toHaveLength(0);
    expect(el.querySelector('p.nl-label').textContent).toBe('Park City · 4 stops');
    await openMap();
    expect(pinNumbers()).toEqual(['START', '1', '2', '3', '4']);
  }, 60000);

  it('a start at a landmark\'s point fans out with it, so pin 1 does not hide pin 2', async () => {
    const mcpolin = { lat: 40.677228, lng: -111.527224 };
    await render({ startingLocation: 'McPolin Farm parking', startingCoords: mcpolin, startingSource: 'entered' });
    await openMap();
    expect(pinNumbers().slice(0, 2)).toEqual(['1', '2']);
    const [one, two] = h.markers;
    expect(one.position).toEqual([mcpolin.lat, mcpolin.lng]);
    expect(two.position).toEqual([mcpolin.lat, mcpolin.lng]);
    expect(one.anchor).not.toEqual(two.anchor);
  }, 60000);

  it('the My Itineraries card counts the start too', async () => {
    const el = await render({ startingLocation: 'Waldorf Astoria Park City', startingCoords: WALDORF });
    await act(async () => $$('button').find((b) => b.textContent.includes('My Itineraries')).click());
    expect(el.querySelector('.itin-city-card .itin-card-times').textContent).toMatch(/^5 stops/);
    // Five stops, five names, the start first.
    const places = el.querySelector('.itin-city-card .itin-card-places').textContent;
    expect(places).toBe('Waldorf Astoria Park City, The Hirsch, Goldener Hirsch, Riverhorse on Main +2');
  }, 60000);

  it('Start trip numbers the Map\'s stops as the list does: with the Waldorf as 1, McPolin Farm is 2', async () => {
    h.geo.coords = WALDORF;
    await render({ startingLocation: 'Waldorf Astoria Park City', startingCoords: WALDORF, startingSource: 'entered' });
    await openMap();
    await act(async () => $$('.stub-directions').find((b) => b.dataset.name === 'McPolin Farm').click());
    await act(async () => $$('.stub-nav-start')[0].click());
    expect(h.loc.state.directionsTo).toMatchObject({ name: 'McPolin Farm', n: 2 });
    expect(h.loc.state.directionsQueue.map((st) => `${st.n} ${st.name}`)).toEqual([
      '3 Historic Main Street',
      '4 Riverhorse on Main',
      '5 The Hirsch, Goldener Hirsch',
    ]);
  }, 60000);

  it('Start trip with no start: the Map\'s stops are 1 on, as before', async () => {
    h.geo.coords = WALDORF;
    await render({});
    await openMap();
    await act(async () => $$('.stub-directions').find((b) => b.dataset.name === 'McPolin Farm').click());
    await act(async () => $$('.stub-nav-start')[0].click());
    expect(h.loc.state.directionsTo).toMatchObject({ name: 'McPolin Farm', n: 1 });
    expect(h.loc.state.directionsQueue.map((st) => st.n)).toEqual([2, 3, 4]);
  }, 60000);

  it('deleting the itinerary drops its planned start: planned again with none, the landmarks are 1 on; Undo puts it back', async () => {
    const Save = await saver(await parkCityTrip({ name: 'Waldorf Astoria Park City', ...WALDORF }));
    await render({ byRegion: {} }, <Save />);
    await settle();
    expect(numbers()[0]).toBe('1');
    expect(names()[0]).toBe('Waldorf Astoria Park City');

    await act(async () => $$('button').find((b) => b.textContent.includes('Delete Itinerary')).click());
    await act(async () => $$('.modal-card button').find((b) => b.textContent.trim() === 'Delete').click());
    let saved = JSON.parse(localStorage.getItem('landmarkhunters.trip.v1'));
    expect(saved.byRegion['park-city']).toBeUndefined();
    expect('park-city' in saved.startsByRegion).toBe(false);

    // Undo brings the start back with the stops.
    await act(async () => h.lastToast.onAction());
    saved = JSON.parse(localStorage.getItem('landmarkhunters.trip.v1'));
    expect(saved.startsByRegion['park-city']).toEqual({ name: 'Waldorf Astoria Park City', ...WALDORF });
    expect(names()[0]).toBe('Waldorf Astoria Park City');

    // Delete again, then plan Park City again with no start.
    await act(async () => $$('button').find((b) => b.textContent.includes('Delete Itinerary')).click());
    await act(async () => $$('.modal-card button').find((b) => b.textContent.trim() === 'Delete').click());
    const afterDelete = JSON.parse(localStorage.getItem('landmarkhunters.trip.v1'));
    act(() => root.unmount());
    root = null;
    container.remove();
    const Again = await saver(await parkCityTrip(null));
    const el = await render(afterDelete, <Again />);
    await settle();
    expect(numbers()).toEqual(['1', '2', '3', '4']);
    expect(names()[0]).toBe('McPolin Farm');
    expect(el.querySelector('p.nl-label').textContent).toBe('Park City · 4 stops');
  }, 60000);

  it('a typed start is stop 1 only under the words it was found for: a new address still being looked up is not', async () => {
    h.found['Waldorf Astoria Park City'] = WALDORF;
    await render({ startingLocation: 'Waldorf Astoria Park City', startingCoords: null, startingSource: 'entered' });
    await settle();
    expect(names()[0]).toBe('Waldorf Astoria Park City');
    expect(numbers()).toEqual(['1', '2', '3', '4', '5']);

    // A new address (never found here): not stop 1 at the Waldorf's point.
    await act(async () => h.actions.updateTrip({ startingLocation: 'Somewhere new', startingCoords: null, startingSource: 'entered' }));
    await settle();
    expect($$('.route-step-start')).toHaveLength(0);
    expect(numbers()).toEqual(['1', '2', '3', '4']);
    expect(names()).not.toContain('Somewhere new');
    expect(names()).not.toContain('Waldorf Astoria Park City');
  }, 60000);
});
