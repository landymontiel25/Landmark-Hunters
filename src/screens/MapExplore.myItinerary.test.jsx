// @vitest-environment jsdom
//
// The Map's My Itinerary chip (owner, 2026-12-31): only the itinerary's
// stops, numbered in the Itinerary screen's own visit order
// (lib/useItineraryOrder.js), and the bar's filters apply to every
// highlight too: a place outside the picked categories leaves no pin,
// label, cluster or tap target (Banksy under Nightlife, A11).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../lib/AuthContext', () => ({ useAuth: () => ({ user: null, loading: false }) }));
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
async function loadMap({ trip = {}, mapFocusPoint = null, coords = HERE } = {}) {
  vi.resetModules();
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
    useCheckIn: () => ({ user: null, firebaseEnabled: false, claimedMap: {}, checkingIn: null, checkIn: vi.fn() }),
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

async function render(MapExplore) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={['/']}>
        <MapExplore />
      </MemoryRouter>
    );
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

const $$ = (sel) => [...container.querySelectorAll(sel)];
const chips = () => $$('.map-cat-bar:not(.map-cat-bar-sheet) > .map-cat-chip');
// A category chip by its VoiceOver name (Nightlife, the same as its visible name).
const chipByLabel = (label) => chips().find((c) => c.getAttribute('aria-label') === label);
const itinChip = () => container.querySelector('.map-cat-chip.map-cat-itin');
// The numbered pins on the map, as "n. name", in the order drawn.
const numberedPins = () => $$('.leaflet-marker-icon').filter((m) => m.querySelector('.trip-stop-pin')).map((m) => m.getAttribute('title'));
const at = (made, p) => made.some((ll) => Math.abs(ll.lat - p.lat) < 1e-7 && Math.abs(ll.lng - p.lng) < 1e-7);
const click = (el) => act(async () => el.click());

describe('Map: My Itinerary (owner, 2026-12-31)', () => {
  it('is second in the bar, says how many stops, and shows only the stops, numbered nearest first like the list', async () => {
    const { MapExplore, session, L, regions, routing } = await loadMap({ trip: { byRegion: { 'park-city': IDS }, activeRegion: 'park-city' } });
    session.setSessionValue('map.categories', 'itinerary');
    const made = spyMarkers(L);
    await render(MapExplore);
    expect(chips()[0].textContent).toBe('Select All');
    expect(chips()[1]).toBe(itinChip());
    expect(chips()[2].getAttribute('aria-label')).toBe('Art & Culture');
    expect(itinChip().getAttribute('aria-label')).toBe('My Itinerary, 4 stops');
    expect(itinChip().getAttribute('aria-pressed')).toBe('true');
    // The Itinerary's default sort: nearest to you first.
    const stops = regions.getRegion('park-city').landmarks.filter((l) => IDS.includes(l.id));
    const expected = routing.orderStops('nearest', HERE, stops).map((l, i) => `${i + 1}. ${l.name}`);
    expect(numberedPins()).toEqual(expected);
    // Nothing else is plotted: no cluster, no other pin to tap.
    const pts = stops.map((l) => ({ lat: l.lat, lng: l.lng }));
    expect(made.filter((ll) => !pts.some((p) => at([ll], p)) && !at([ll], HERE))).toEqual([]);
  }, 60000);

  it('follows the Itinerary\'s "My order" and its entered start (stop 1), the same numbers the list shows', async () => {
    const WALDORF = { lat: 40.6869, lng: -111.5478 };
    localStorage.setItem('lh.draft.v1.itin-sort.v2.park-city', JSON.stringify({ v: 'custom', t: Date.now() }));
    const { MapExplore, session, regions } = await loadMap({
      trip: {
        byRegion: { 'park-city': IDS },
        activeRegion: 'park-city',
        startingLocation: 'Waldorf Astoria Park City',
        startingCoords: WALDORF,
        startingSource: 'entered',
      },
    });
    session.setSessionValue('map.categories', 'itinerary');
    await render(MapExplore);
    const name = (id) => regions.getRegion('park-city').landmarks.find((l) => l.id === id).name;
    expect(numberedPins()).toEqual(['1. Waldorf Astoria Park City', ...IDS.map((id, i) => `${i + 2}. ${name(id)}`)]);
    expect(itinChip().getAttribute('aria-label')).toBe('My Itinerary, 5 stops');
  }, 60000);

  it('switching to Select All or a category puts that choice back, and the numbered pins go', async () => {
    const { MapExplore, session } = await loadMap({ trip: { byRegion: { 'park-city': IDS }, activeRegion: 'park-city' } });
    session.setSessionValue('map.categories', 'itinerary');
    await render(MapExplore);
    expect(numberedPins()).toHaveLength(4);
    await click(chipByLabel('Nightlife'));
    expect(session.getSessionValue('map.categories')).toEqual(['local-life']);
    expect(numberedPins()).toHaveLength(0);
    expect(itinChip().getAttribute('aria-pressed')).toBe('false');
    await click(itinChip());
    expect(session.getSessionValue('map.categories')).toBe('itinerary');
    expect(numberedPins()).toHaveLength(4);
    await click(chips()[0]);
    expect(session.getSessionValue('map.categories')).toBe('all');
    expect(chips()[0].getAttribute('aria-pressed')).toBe('true');
    expect(numberedPins()).toHaveLength(0);
  }, 60000);

  it('with no itinerary, a note says so and Add places is there', async () => {
    const { MapExplore, session } = await loadMap();
    session.setSessionValue('map.categories', 'itinerary');
    await render(MapExplore);
    expect(itinChip().getAttribute('aria-label')).toBe('My Itinerary, 0 stops');
    const note = container.querySelector('.map-cat-itin-empty');
    expect(note).not.toBeNull();
    expect([...note.querySelectorAll('button')].map((b) => b.textContent)).toContain('Add places');
    expect(numberedPins()).toHaveLength(0);
  }, 60000);
});

describe('Map: picked categories hide everything else, highlights included (A11)', () => {
  const focusLabels = () => $$('.focus-tooltip').map((t) => t.textContent);

  it('Banksy (Art & Culture), just viewed, leaves no pin, label, focus pin or tap target under Nightlife', async () => {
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

  it('"See it on the Map" under Nightlife shows it as asked, until the categories change', async () => {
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
