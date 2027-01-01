// @vitest-environment jsdom
//
// The Map's My Places chip (owner, 2027-01-01; it replaced My Itinerary):
// only your own private places, no landmark pins. The + dial's two
// choices, the long press that drops a pin for Add Landmark, and the
// search bar's words. And the bar's filters apply to every highlight too:
// a place outside the picked categories leaves no pin, label, cluster or
// tap target (Banksy under Drinks, A11).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../lib/ToastContext', async (orig) => ({
  ...(await orig()),
  useToast: () => ({ show: () => 0, dismiss: () => {} }),
}));

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  container = null;
  localStorage.clear();
  vi.restoreAllMocks();
});

const subscribe = () => () => {};
// On Main Street, Park City.
const HERE = { lat: 40.6461, lng: -111.4980 };
const IDS = ['mcpolin-farm', 'the-hirsch-goldener-hirsch', 'riverhorse-on-main', 'historic-main-street-park-city'];
const BANKSY = { lat: 40.643153, lng: -111.495421, name: 'Banksy "Camera Man and Flower"', regionId: 'park-city', id: 'banksy-camera-man-and-flower' };

// MapExplore with its contexts stubbed; returns the map and this module
// registry's session store, Leaflet and data.
async function loadMap({ trip = {}, mapFocusPoint = null, coords = HERE, user = null, places = [] } = {}) {
  vi.resetModules();
  vi.doMock('../lib/AuthContext', () => ({ useAuth: () => ({ user, loading: false }) }));
  vi.doMock('../lib/usePrivatePlaces', () => ({
    usePrivatePlaces: () => ({ uid: user?.uid || null, places: user ? places : [], ready: true, error: null }),
  }));
  const geo = { coords, error: null, loading: false, lastKnown: null };
  vi.doMock('../lib/GeoContext', () => ({ useGeo: () => useSyncExternalStore(subscribe, () => geo) }));
  vi.doMock('../lib/TripContext', () => ({
    useTrip: () => ({
      trip: { byRegion: {}, placesByRegion: {}, activeRegion: null, ...trip },
      toggleLandmark: vi.fn(),
      removeLandmark: vi.fn(),
      getRegionSelection: (r) => trip.byRegion?.[r] || [],
      mapFocus: null,
      mapFocusPoint,
      setMapFocusPoint: vi.fn(),
      mapFocusStops: null,
    }),
  }));
  vi.doMock('../lib/useCheckIn', () => ({
    useCheckIn: () => ({ user, firebaseEnabled: false, claimedMap: {}, checkingIn: null, checkIn: vi.fn() }),
  }));
  vi.doMock('../lib/RatingsContext', () => ({ useRatings: () => ({ ratings: {}, myReviews: {}, myReviewsLoaded: false }) }));
  vi.doMock('../lib/AdminModeContext', () => ({ useAdminMode: () => ({ adminMode: false }) }));
  vi.doMock('../lib/LandmarkEditsContext', () => ({ useLandmarkEdits: () => ({ applyEdit: (l) => l }) }));
  vi.doMock('../lib/MyPhotosContext', () => ({ useMyPhotos: () => ({ myPhotos: {} }) }));
  vi.doMock('../lib/UnitsContext', () => ({ useUnits: () => ({ units: 'imperial' }), formatDistance: () => '1 mi' }));
  vi.doMock('../lib/landmarkOverrides', () => ({ getLandmarkOverrides: async () => ({}), saveLandmarkPosition: vi.fn() }));
  vi.doMock('../lib/customLandmarks', () => ({ getCustomLandmarks: async () => [], deleteCustomLandmark: vi.fn(), updateCustomLandmark: vi.fn() }));
  vi.doMock('../lib/useStopReviewCounts', () => ({ useStopReviewCounts: () => ({}) }));
  vi.doMock('../components/OnboardingBanner', () => ({ default: () => null }));
  const MapExplore = (await import('./MapExplore.jsx')).default;
  const session = await import('../lib/usePersistentState');
  const L = (await import('leaflet')).default;
  const regions = await import('../data/regions');
  const routing = await import('../lib/routing');
  return { MapExplore, session, L, regions, routing };
}

// Every Leaflet marker made while rendering, by its point.
function spyMarkers(L) {
  const made = [];
  const orig = L.Marker.prototype.initialize;
  vi.spyOn(L.Marker.prototype, 'initialize').mockImplementation(function (latlng, options) {
    made.push(L.latLng(latlng));
    return orig.call(this, latlng, options);
  });
  return made;
}

// Where the app went, and with what state (a screen MapExplore navigates to).
let landed = null;
function Probe() {
  const loc = useLocation();
  landed = { pathname: loc.pathname, search: loc.search, state: loc.state };
  return null;
}

async function render(MapExplore) {
  landed = null;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<MapExplore />} />
          <Route path="*" element={<Probe />} />
        </Routes>
      </MemoryRouter>
    );
  });
  await settle();
}
const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
const wait = (ms) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });

const $$ = (sel) => [...container.querySelectorAll(sel)];
const chips = () => $$('.map-cat-bar:not(.map-cat-bar-sheet) > .map-cat-chip');
// A category chip by its VoiceOver name (Drinks reads as Nightlife).
const chipByLabel = (label) => chips().find((c) => c.getAttribute('aria-label') === label);
const placesChip = () => container.querySelector('.map-cat-chip.map-cat-places');
// The numbered pins on the map, as "n. name", in the order drawn.
const numberedPins = () => $$('.leaflet-marker-icon').filter((m) => m.querySelector('.trip-stop-pin')).map((m) => m.getAttribute('title'));
const at = (made, p) => made.some((ll) => Math.abs(ll.lat - p.lat) < 1e-7 && Math.abs(ll.lng - p.lng) < 1e-7);
const click = (el) => act(async () => el.click());

const ME = { uid: 'me-1', displayName: 'Me' };
// Two of your places on Main Street: a hotel with a photo, a bar without.
const PLACES = [
  { id: 'p-hotel', ownerUid: ME.uid, name: 'Washington School House', kind: 'hotel', lat: 40.6452, lng: -111.4961, photoURL: 'https://example.com/hotel.jpg' },
  { id: 'sv_friend_p-bar', ownerUid: ME.uid, name: 'No Name Saloon', kind: 'bar', lat: 40.6437, lng: -111.4949, source: 'shared' },
];
const privatePins = () => $$('.leaflet-marker-icon').filter((m) => m.querySelector('.map-pin-private'));
const landmarkPins = () => $$('.map-pin-wrap, .map-cluster');
const button = (text, root = container) => [...root.querySelectorAll('button')].find((b) => b.textContent.trim() === text);
const mapEl = () => container.querySelector('.leaflet-container');
// A one-finger touch on the map, as iOS's WebView sends it.
function touch(type, x, y, fingers = 1) {
  const e = new Event(type, { bubbles: true, cancelable: true });
  const pts = Array.from({ length: fingers }, (_, i) => ({ clientX: x + i * 40, clientY: y, screenX: x, screenY: y }));
  Object.defineProperty(e, 'touches', { value: type === 'touchend' ? [] : pts });
  Object.defineProperty(e, 'changedTouches', { value: pts });
  act(() => {
    mapEl().dispatchEvent(e);
  });
  return e;
}

describe('Map: My Places (owner, 2027-01-01)', () => {
  it('is second in the bar, labelled My Places; no My Itinerary', async () => {
    const { MapExplore } = await loadMap({ user: ME, places: PLACES, trip: { byRegion: { 'park-city': IDS }, activeRegion: 'park-city' } });
    await render(MapExplore);
    expect(chips()[0].textContent).toBe('Select All');
    expect(chips()[1]).toBe(placesChip());
    expect(placesChip().textContent).toBe('My Places');
    expect(container.textContent).not.toContain('My Itinerary');
    expect(container.querySelector('.map-cat-itin')).toBeNull();
  }, 60000);

  it('on, shows only your private places: no landmark, cluster or itinerary pin', async () => {
    const { MapExplore, session, L } = await loadMap({ user: ME, places: PLACES, trip: { byRegion: { 'park-city': IDS }, activeRegion: 'park-city' } });
    session.setSessionValue('map.categories', 'my-places');
    const made = spyMarkers(L);
    await render(MapExplore);
    expect(placesChip().getAttribute('aria-pressed')).toBe('true');
    expect(privatePins()).toHaveLength(2);
    expect(privatePins().map((m) => m.getAttribute('title'))).toEqual(PLACES.map((p) => `${p.name}, your private place`));
    expect(landmarkPins()).toHaveLength(0);
    expect(numberedPins()).toHaveLength(0);
    // Nothing else is plotted but you.
    expect(made.filter((ll) => !PLACES.some((p) => at([ll], p)) && !at([ll], HERE))).toEqual([]);
    // The pin shows the photo (or the initial), with its lock.
    expect(privatePins()[0].querySelector('img.map-pin-private-photo').getAttribute('src')).toBe(PLACES[0].photoURL);
    expect(privatePins()[1].querySelector('.map-pin-private-initial').textContent).toBe('N');
    expect(privatePins().every((m) => m.querySelector('.map-pin-private-lock svg'))).toBe(true);
    // Select All brings the landmarks back.
    await click(chips()[0]);
    expect(session.getSessionValue('map.categories')).toBe('all');
    expect(landmarkPins().length).toBeGreaterThan(0);
  }, 60000);

  it('with no places, says how to add one', async () => {
    const { MapExplore, session } = await loadMap({ user: ME, places: [] });
    session.setSessionValue('map.categories', 'my-places');
    await render(MapExplore);
    expect(container.querySelector('.map-cat-places-empty')?.textContent).toBe('No places yet \u2014 hold down on the map or tap + to add one.');
    expect(landmarkPins()).toHaveLength(0);
  }, 60000);

  it("a pin's card: name, category, photo, Open in My Places (on that place) and Directions; never the itinerary", async () => {
    const { MapExplore, session } = await loadMap({ user: ME, places: PLACES, trip: { byRegion: { 'park-city': IDS }, activeRegion: 'park-city' } });
    session.setSessionValue('map.categories', 'my-places');
    await render(MapExplore);
    await click(privatePins()[0]);
    const card = container.querySelector('.map-private-popup');
    expect(card).not.toBeNull();
    expect(card.querySelector('h4').textContent).toBe('Washington School House');
    expect(card.querySelector('.map-private-kind').textContent).toContain('Hotel');
    expect(card.querySelector('img.map-private-thumb').getAttribute('src')).toBe(PLACES[0].photoURL);
    expect(button('\u{1F9ED} Directions', card)).toBeTruthy();
    expect(card.textContent).not.toMatch(/itinerary/i);
    await click(button('Open in My Places', card));
    expect(landed).toEqual({ pathname: '/my-places', search: '?place=p-hotel', state: { focusId: 'p-hotel' } });
  }, 60000);

  it("an old session's My Itinerary opens on Select All, with no numbered stops", async () => {
    const { MapExplore, session } = await loadMap({ user: ME, places: PLACES, trip: { byRegion: { 'park-city': IDS }, activeRegion: 'park-city' } });
    session.setSessionValue('map.categories', 'itinerary');
    await render(MapExplore);
    expect(session.getSessionValue('map.categories')).toBe('all');
    expect(chips()[0].getAttribute('aria-pressed')).toBe('true');
    expect(placesChip().getAttribute('aria-pressed')).toBe('false');
    expect(numberedPins()).toHaveLength(0);
    expect(landmarkPins().length).toBeGreaterThan(0);
  }, 60000);

  it('a guest has no My Places chip, and a stored My Places opens on Select All', async () => {
    const { MapExplore, session } = await loadMap({ user: null });
    session.setSessionValue('map.categories', 'my-places');
    await render(MapExplore);
    expect(placesChip()).toBeNull();
    expect(session.getSessionValue('map.categories')).toBe('all');
  }, 60000);
});

describe('Map: search, the + dial and the long press (owner, 2027-01-01)', () => {
  it('the search bar says exactly "Search landmarks or places." and finds your places by name', async () => {
    const { MapExplore } = await loadMap({ user: ME, places: PLACES });
    await render(MapExplore);
    const pill = container.querySelector('.ap-search-pill');
    expect(pill.getAttribute('aria-label')).toBe('Search landmarks or places');
    expect(pill.querySelector('.ap-search-label').textContent).toBe('Search landmarks or places');
    await click(pill);
    const input = container.querySelector('.map-search-input');
    expect(input.getAttribute('placeholder')).toBe('Search landmarks or places.');
    expect(input.getAttribute('aria-label')).toBe('Search landmarks or places');
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      set.call(input, 'saloon');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const row = [...container.querySelectorAll('.map-search-result')].find((r) => r.querySelector('.map-search-result-name').textContent === 'No Name Saloon');
    expect(row).toBeTruthy();
    expect(row.querySelector('.map-search-result-city').textContent).toBe('My Places \u00B7 Bar');
    await click(row);
    // Panned to its own pin: search closes, no gold landmark pin.
    expect(container.querySelector('.map-search-input')).toBeNull();
    expect(container.querySelector('.map-pin-focus')).toBeNull();
  }, 60000);

  it('the + dial has exactly two choices: Draw an area and Add a landmark', async () => {
    const { MapExplore, session } = await loadMap({ user: ME });
    session.setSessionValue('map.drawnArea', null);
    await render(MapExplore);
    const plus = container.querySelector('.map-add-btn');
    expect(plus.getAttribute('aria-label')).toBe('Draw an area or add a landmark');
    await click(plus);
    const items = () => [...container.querySelectorAll('.map-dial [role="menuitem"]')].map((b) => b.querySelector('.map-dial-label').textContent);
    expect(items()).toEqual(['Draw an area', 'Add a landmark']);
    // Add a landmark: the crosshair, then Done goes to Add Landmark at its center.
    await click([...container.querySelectorAll('.map-dial [role="menuitem"]')][1]);
    expect(container.querySelector('.map-pin-target')).not.toBeNull();
    await click(button('Done'));
    expect(landed.pathname).toBe('/add-landmark');
    expect(Number.isFinite(landed.state.lat) && Number.isFinite(landed.state.lng)).toBe(true);
  }, 60000);

  it('with an area drawn, the dial still says Draw an area', async () => {
    const { MapExplore, session } = await loadMap({ user: ME });
    session.setSessionValue('map.drawnArea', [
      [40.64, -111.5],
      [40.65, -111.5],
      [40.65, -111.49],
    ]);
    await render(MapExplore);
    await click(container.querySelector('.map-add-btn'));
    expect([...container.querySelectorAll('.map-dial-label')].map((l) => l.textContent)).toEqual(['Draw an area', 'Add a landmark']);
    session.setSessionValue('map.drawnArea', null);
  }, 60000);

  it('holding a finger still on the map drops a pin, and Add a landmark takes its spot to Add Landmark', async () => {
    const { MapExplore } = await loadMap({ user: ME });
    await render(MapExplore);
    touch('touchstart', 120, 200);
    await wait(300);
    expect(container.querySelector('.map-drop-popup')).toBeNull();
    await wait(350);
    touch('touchend', 120, 200);
    const card = container.querySelector('.map-drop-popup');
    expect(card?.querySelector('h4').textContent).toBe('Add a landmark here?');
    await click(button('Add a landmark', card));
    expect(landed.pathname).toBe('/add-landmark');
    expect(Object.keys(landed.state).sort()).toEqual(['lat', 'lng']);
    expect(Number.isFinite(landed.state.lat) && Number.isFinite(landed.state.lng)).toBe(true);
  }, 60000);

  it('a drag or a pinch is not a hold', async () => {
    const { MapExplore } = await loadMap({ user: ME });
    await render(MapExplore);
    touch('touchstart', 120, 200);
    touch('touchmove', 135, 200);
    await wait(650);
    expect(container.querySelector('.map-drop-popup')).toBeNull();
    touch('touchend', 135, 200);
    touch('touchstart', 120, 200, 2);
    await wait(650);
    expect(container.querySelector('.map-drop-popup')).toBeNull();
    touch('touchend', 120, 200);
  }, 60000);

  it('a right-click drops the pin too; a guest is asked to sign in instead', async () => {
    const { MapExplore } = await loadMap({ user: null });
    await render(MapExplore);
    act(() => {
      mapEl().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 50, clientY: 60 }));
    });
    const card = container.querySelector('.map-drop-popup');
    expect(card?.querySelector('h4').textContent).toBe('Sign in to add a landmark here.');
    expect(button('Add a landmark', card)).toBeUndefined();
    await click(button('Sign in', card));
    expect(landed.pathname).toBe('/profile');
  }, 60000);
});

describe('Map: picked categories hide everything else, highlights included (A11)', () => {
  const focusLabels = () => $$('.focus-tooltip').map((t) => t.textContent);

  it('Banksy (Art & Culture), just viewed, leaves no pin, label, focus pin or tap target under Drinks', async () => {
    const { MapExplore, session, L } = await loadMap({ mapFocusPoint: { ...BANKSY } });
    session.setSessionValue('map.categories', ['local-life']);
    const made = spyMarkers(L);
    await render(MapExplore);
    expect(focusLabels()).not.toContain(BANKSY.name);
    expect(container.querySelector('.map-pin-focus')).toBeNull();
    // No marker of any kind at its point: no pin in a cluster, nothing to tap.
    expect(at(made, BANKSY)).toBe(false);
  }, 60000);

  it('the same visit under Select All still shows its gold pin, label and marker', async () => {
    const { MapExplore, session, L } = await loadMap({ mapFocusPoint: { ...BANKSY } });
    session.setSessionValue('map.categories', 'all');
    const made = spyMarkers(L);
    await render(MapExplore);
    expect(focusLabels()).toContain(BANKSY.name);
    expect(container.querySelector('.map-pin-focus')).not.toBeNull();
    expect(at(made, BANKSY)).toBe(true);
  }, 60000);

  it('with nothing picked it still shows, for the Select All callout', async () => {
    const { MapExplore, session } = await loadMap({ mapFocusPoint: { ...BANKSY } });
    session.setSessionValue('map.categories', null);
    await render(MapExplore);
    expect(focusLabels()).toContain(BANKSY.name);
    expect(container.querySelector('.map-cat-urgent')?.textContent).toContain(BANKSY.name);
  }, 60000);

  it('"See it on the Map" under Drinks shows it as asked, until the categories change', async () => {
    const { MapExplore, session } = await loadMap({ mapFocusPoint: { ...BANKSY, explicit: true } });
    session.setSessionValue('map.categories', ['local-life']);
    await render(MapExplore);
    expect(focusLabels()).toContain(BANKSY.name);
    await click(chipByLabel('Food'));
    expect(session.getSessionValue('map.categories')).toEqual(['local-life', 'food']);
    expect(focusLabels()).not.toContain(BANKSY.name);
    expect(container.querySelector('.map-pin-focus')).toBeNull();
  }, 60000);
});
