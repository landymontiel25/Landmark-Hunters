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
    // Addresses the geocoder finds; any other one waits until a test
    // answers it through waiting[text] (a point, or null for not found).
    found: {},
    waiting: {},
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
  geocodeLocation: (text) => (h.found[text] ? Promise.resolve(h.found[text]) : new Promise((res) => (h.waiting[text] = res))),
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
    // One map, for the full-screen test: its moves are recorded.
    useMap: () =>
      (h.map ||= {
        invalidateSize() {},
        setView: vi.fn(),
        fitBounds: vi.fn(),
        getCenter: () => ({ lat: 40.66, lng: -111.51 }),
        getZoom: () => 12,
        getSize: () => ({ x: 390, y: 480 }),
      }),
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
  h.waiting = {};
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

describe('Itinerary: the map full screen (owner, 2026-12-16)', () => {
  it('opens the same map over the whole screen on every pin and the start, the page inert; Exit puts it back', async () => {
    await render({ startingLocation: 'Waldorf Astoria Park City', startingCoords: WALDORF });
    await openMap();
    const slot = container.querySelector('.map-fs-slot.itinerary-map');
    expect(slot.querySelector('.map-fs.itinerary-map-live')).not.toBeNull();
    const pins = h.markers.length;
    await act(async () => document.querySelector('.map-fs-enter').click());
    const fs = document.querySelector('.map-fs.is-full');
    expect(fs).not.toBeNull();
    expect(slot.contains(fs)).toBe(false);
    expect(fs.getAttribute('role')).toBe('dialog');
    expect(container.getAttribute('aria-hidden')).toBe('true');
    expect(container.hasAttribute('inert')).toBe(true);
    const [bounds] = h.map.fitBounds.mock.calls.at(-1);
    expect(bounds).toHaveLength(5);
    expect(bounds[0]).toEqual([WALDORF.lat, WALDORF.lng]);
    await act(async () => document.querySelector('.map-fs-exit').click());
    expect(document.querySelector('.map-fs.is-full')).toBeNull();
    expect(slot.querySelector('.map-fs')).not.toBeNull();
    expect(container.hasAttribute('aria-hidden')).toBe(false);
    expect(container.hasAttribute('inert')).toBe(false);
    expect(h.map.setView).toHaveBeenLastCalledWith({ lat: 40.66, lng: -111.51 }, 12, { animate: false });
    // The same map: no pin was made again.
    expect(h.markers.length).toBe(pins);
  }, 60000);
});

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

  // Owner, 2026-12-15: a start you entered is stop 1 even while its address
  // is still being looked up; it gets its pin once it's found.
  it('a typed start is stop 1 under its own words: a new address still being looked up is 1 with no pin, never at the old spot', async () => {
    h.found['Waldorf Astoria Park City'] = WALDORF;
    await render({ startingLocation: 'Waldorf Astoria Park City', startingCoords: null, startingSource: 'entered' });
    await settle();
    expect(names()[0]).toBe('Waldorf Astoria Park City');
    expect(numbers()).toEqual(['1', '2', '3', '4', '5']);

    // A new address, not found yet: stop 1 under its own name, with no pin
    // (and none at the Waldorf's point).
    await act(async () => h.actions.updateTrip({ startingLocation: 'Somewhere new', startingCoords: null, startingSource: 'entered' }));
    await settle();
    expect(names()[0]).toBe('Somewhere new');
    expect(numbers()).toEqual(['1', '2', '3', '4', '5']);
    expect(names()).not.toContain('Waldorf Astoria Park City');
    await openMap();
    expect(pinNumbers()).toEqual(['2', '3', '4', '5']);
    expect(h.markers.some((m) => m.position[0] === WALDORF.lat && m.position[1] === WALDORF.lng)).toBe(false);
  }, 60000);
});

// Owner, 2026-12-15: the start you entered is stop 1 everywhere at once: row
// 1 of the list, pin 1 on the map, where the route is ordered from, and the
// origin of the directions (the Map's stops and the Google Maps link). The
// landmarks count on from 2 in all of them, whenever the start is entered,
// changed, removed or still being looked up.
describe('Itinerary: the list, the pins, the route and the directions agree on the start', () => {
  // Montage Deer Valley, an approximate point (not a catalog place).
  const MONTAGE = { lat: 40.6193, lng: -111.4891 };
  const PARK_CITY_FROM_WALDORF = ['McPolin Farm', 'Historic Main Street', 'Riverhorse on Main', 'The Hirsch, Goldener Hirsch'];
  const settle = () =>
    act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  const enter = (patch) => act(async () => h.actions.updateTrip({ startingSource: 'entered', ...patch }));
  const pt = (p) => `${p.lat},${p.lng}`;
  async function pointOf(name) {
    const { ALL_LANDMARKS } = await import('../data/regions');
    const lm = ALL_LANDMARKS.find((l) => l.regionId === 'park-city' && l.name === name);
    return pt(lm);
  }
  // The Map view drawn afresh: List, then Map.
  async function redrawMap() {
    await act(async () => $$('button').find((b) => b.textContent.trim() === 'List' && b.classList.contains('tab-btn')).click());
    await openMap();
  }
  const googleLink = () => new URL($$('a').find((a) => /Google Maps/.test(a.textContent)).href);
  // Start trip from the first landmark's pin: the stops the Map is sent.
  async function navStops() {
    const first = names()[numbers().length - $$('.route-step:not(.route-step-start) .route-num').length];
    await act(async () => $$('.stub-directions').find((b) => b.dataset.name === first).click());
    await act(async () => $$('.stub-nav-start').at(-1).click());
    return h.loc.state;
  }

  // start: { name, point } of the start you entered, point null while it's
  // looked up; null with no start. stopNames: the landmarks in visit order.
  async function expectAgreement(start, stopNames) {
    const rows = start ? [start.name, ...stopNames] : stopNames;
    const nums = rows.map((_, i) => String(i + 1));
    // The list.
    expect(names()).toEqual(rows);
    expect(numbers()).toEqual(nums);
    expect(container.querySelector('p.nl-label').textContent).toBe(`Park City · ${rows.length} stops`);
    expect($$('.route-step-start')).toHaveLength(start ? 1 : 0);
    // The Google Maps link: from the start, through the landmarks in order.
    const url = googleLink();
    if (start?.point) expect(url.searchParams.get('origin')).toBe(pt(start.point));
    else expect(url.searchParams.get('origin')).toBeNull();
    const via = [...(url.searchParams.get('waypoints')?.split('|') || []), url.searchParams.get('destination')];
    expect(via).toEqual(await Promise.all(stopNames.map(pointOf)));
    // The pins: the same numbers at the same places (a start still being
    // looked up has no pin yet).
    await redrawMap();
    const numbered = h.markers.filter((m) => !m.html.includes('START'));
    const pinned = start && !start.point ? nums.slice(1) : nums;
    expect(numbered.map((m) => m.html.match(/>([^<]+)</)[1])).toEqual(pinned);
    const points = [...(start?.point ? [pt(start.point)] : []), ...(await Promise.all(stopNames.map(pointOf)))];
    expect(numbered.map((m) => pt({ lat: m.position[0], lng: m.position[1] }))).toEqual(points);
    if (start) expect(h.markers.some((m) => m.html.includes('START'))).toBe(false);
    // The route line runs from the start.
    if (start?.point) expect(h.lines.at(-1)[0]).toEqual([start.point.lat, start.point.lng]);
    // The Map's directions: the landmarks with the list's numbers, from the start.
    const state = await navStops();
    expect([state.directionsTo, ...state.directionsQueue].map((st) => `${st.n} ${st.name}`)).toEqual(
      stopNames.map((n, i) => `${i + 1 + (start ? 1 : 0)} ${n}`)
    );
    if (start?.point) expect(state.directionsFrom).toMatchObject({ name: start.name, lat: start.point.lat, lng: start.point.lng });
    else expect(state.directionsFrom).toBeUndefined();
  }

  it('Waldorf Astoria Park City is 1, McPolin Farm 2, Historic Main Street 3: in the list, the pins, the route and the directions', async () => {
    await render({ startingLocation: 'Waldorf Astoria Park City', startingCoords: WALDORF, startingSource: 'entered' });
    await expectAgreement({ name: 'Waldorf Astoria Park City', point: WALDORF }, PARK_CITY_FROM_WALDORF);
  }, 60000);

  it('Get directions sends the start to the Map\'s route editor as its fixed start, never as a stop; with none, no start', async () => {
    await render({ startingLocation: 'Waldorf Astoria Park City', startingCoords: WALDORF, startingSource: 'entered' });
    await act(async () => $$('button').find((b) => b.textContent.trim() === 'Get directions').click());
    let route = h.loc.state.tripRoute;
    expect(route.start).toEqual({ name: 'Waldorf Astoria Park City', ...WALDORF });
    expect(route.stops.map((st) => st.name)).toEqual(PARK_CITY_FROM_WALDORF);

    await enter({ startingLocation: '', startingCoords: null });
    await settle();
    await act(async () => $$('button').find((b) => b.textContent.trim() === 'Get directions').click());
    route = h.loc.state.tripRoute;
    expect(route.start).toBeUndefined();
    expect(route.stops).toHaveLength(4);
  }, 60000);

  it('the start entered before any landmark is picked is 1 once they are', async () => {
    await render({ byRegion: {}, startingLocation: 'Waldorf Astoria Park City', startingCoords: WALDORF, startingSource: 'entered' });
    await act(async () => IDS.forEach((id) => h.actions.addLandmark(id, 'park-city')));
    await settle();
    await expectAgreement({ name: 'Waldorf Astoria Park City', point: WALDORF }, PARK_CITY_FROM_WALDORF);
  }, 60000);

  it('the start entered after the landmarks are picked is 1 and they renumber from 2', async () => {
    await render({});
    expect(numbers()).toEqual(['1', '2', '3', '4']);
    await enter({ startingLocation: 'Waldorf Astoria Park City', startingCoords: WALDORF });
    await settle();
    await expectAgreement({ name: 'Waldorf Astoria Park City', point: WALDORF }, PARK_CITY_FROM_WALDORF);
  }, 60000);

  it('a start entered after the trip was planned with none is 1: the old "no start" does not hide it', async () => {
    await render({ startsByRegion: { 'park-city': null } });
    expect(numbers()).toEqual(['1', '2', '3', '4']);
    await enter({ startingLocation: 'Waldorf Astoria Park City', startingCoords: WALDORF });
    await settle();
    await expectAgreement({ name: 'Waldorf Astoria Park City', point: WALDORF }, PARK_CITY_FROM_WALDORF);
  }, 60000);

  it('a changed start is the new 1 everywhere, and the old one is gone', async () => {
    await render({ startingLocation: 'Waldorf Astoria Park City', startingCoords: WALDORF, startingSource: 'entered' });
    await enter({ startingLocation: 'Montage Deer Valley', startingCoords: MONTAGE });
    await settle();
    expect(names()).not.toContain('Waldorf Astoria Park City');
    await expectAgreement({ name: 'Montage Deer Valley', point: MONTAGE }, names().slice(1));
  }, 60000);

  it('a start entered for a city planned from another start replaces it there', async () => {
    await render({ startsByRegion: { 'park-city': { name: 'Waldorf Astoria Park City', ...WALDORF } } });
    expect(names()[0]).toBe('Waldorf Astoria Park City');
    await enter({ startingLocation: 'Montage Deer Valley', startingCoords: MONTAGE });
    await settle();
    expect(names()).not.toContain('Waldorf Astoria Park City');
    await expectAgreement({ name: 'Montage Deer Valley', point: MONTAGE }, names().slice(1));
  }, 60000);

  it('a removed start leaves the landmarks 1 to 4 everywhere', async () => {
    await render({ startingLocation: 'Waldorf Astoria Park City', startingCoords: WALDORF, startingSource: 'entered' });
    await enter({ startingLocation: '', startingCoords: null });
    await settle();
    await expectAgreement(null, names());
  }, 60000);

  it('a start still being looked up is 1 with no pin, and gets pin 1 once it is found', async () => {
    h.found['Waldorf Astoria Park City'] = WALDORF;
    await render({ startingLocation: 'Waldorf Astoria Park City', startingSource: 'entered' });
    await settle();
    await enter({ startingLocation: 'Montage Deer Valley', startingCoords: null });
    await settle();
    expect(h.waiting['Montage Deer Valley']).toBeTypeOf('function');
    await expectAgreement({ name: 'Montage Deer Valley', point: null }, names().slice(1));

    await act(async () => h.waiting['Montage Deer Valley'](MONTAGE));
    await settle();
    await expectAgreement({ name: 'Montage Deer Valley', point: MONTAGE }, names().slice(1));
  }, 60000);

  it('a start that is never found is not a stop: the landmarks are 1 to 4 everywhere', async () => {
    h.found['Waldorf Astoria Park City'] = WALDORF;
    await render({ startingLocation: 'Waldorf Astoria Park City', startingSource: 'entered' });
    await settle();
    await enter({ startingLocation: 'Nowhere at all', startingCoords: null });
    await settle();
    await act(async () => h.waiting['Nowhere at all'](null));
    await settle();
    await expectAgreement(null, names());
  }, 60000);
});
