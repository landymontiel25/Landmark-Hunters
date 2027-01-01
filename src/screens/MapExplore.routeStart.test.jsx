// @vitest-environment jsdom
//
// Owner, 2026-12-15: "Directions" on an itinerary with a start you
// entered opens the Map's route editor with that start as a fixed row 1 and
// pin 1; the landmarks are 2 on, the directions run from the start, and
// Save writes back the landmarks' order only. With no start entered it's as
// before: the landmarks are 1 on and the route runs from where you are.
import { describe, it, expect, vi, afterEach } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  vi.resetModules();
  vi.clearAllMocks();
});

const WALDORF = { name: 'Waldorf Astoria Park City', lat: 40.6869, lng: -111.5478 };
// Approximate points; only their order matters here.
const stops = [
  { id: 'mcpolin-farm', name: 'McPolin Farm', lat: 40.677228, lng: -111.527224 },
  { id: 'historic-main-street-park-city', name: 'Historic Main Street', lat: 40.6461, lng: -111.4980 },
  { id: 'riverhorse-on-main', name: 'Riverhorse on Main', lat: 40.6455, lng: -111.4968 },
];
const ids = stops.map((s) => s.id);

async function render({ start = null, coords = null } = {}) {
  const reorderLandmarks = vi.fn();
  const routeFor = vi.fn(async () => ({ mode: 'DRIVE', points: [[40.6869, -111.5478], [40.677, -111.527]], steps: [], durationSeconds: 300, distanceMeters: 3000 }));
  vi.doMock('../lib/AuthContext', () => ({ useAuth: () => ({ user: null, loading: false }) }));
  vi.doMock('../lib/ToastContext', async (orig) => ({ ...(await orig()), useToast: () => ({ show: vi.fn(), dismiss: () => {} }) }));
  vi.doMock('../lib/routing', async (orig) => ({ ...(await orig()), routeFor }));
  vi.doMock('../lib/GeoContext', () => ({ useGeo: () => ({ coords, error: null, loading: false, lastKnown: null }) }));
  vi.doMock('../lib/TripContext', () => ({
    useTrip: () => ({
      trip: { byRegion: { 'park-city': ids }, activeRegion: 'park-city' },
      toggleLandmark: vi.fn(),
      removeLandmark: vi.fn(),
      reorderLandmarks,
      getRegionSelection: () => [],
      mapFocus: null,
      mapFocusPoint: null,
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
  vi.doMock('../components/OnboardingBanner', () => ({ default: () => null }));
  const { default: MapExplore } = await import('./MapExplore.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  const tripRoute = { name: 'Park City', stops, mode: 'car', edit: true, ordered: true, ...(start ? { start } : {}), source: { kind: 'solo', regionId: 'park-city' } };
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[{ pathname: '/', state: { tripRoute } }]}>
        <MapExplore />
      </MemoryRouter>
    );
  });
  return { reorderLandmarks, routeFor };
}

const $$ = (sel) => [...container.querySelectorAll(sel)];
const editRows = () => $$('.trip-route-edit-list li').map((li) => li.querySelector('.trip-route-edit-go, span').textContent);
const routeRows = () => $$('.trip-route-panel:not(.trip-route-edit) .trip-route-steps li').map((li) => li.querySelector('span').textContent);
const pins = () => $$('.trip-stop-pin:not(.trip-stop-pin-off)').map((p) => p.textContent).sort((a, b) => a - b);
const click = (text) => act(async () => $$('button').find((b) => b.textContent.trim() === text).click());
// Moves the landmark row at `index` one place up with its grip's keyboard.
const moveUp = (index) =>
  act(async () => $$('.trip-route-edit-list .drag-handle')[index].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })));

describe('MapExplore route editor with the itinerary\'s start', () => {
  it('shows the start as a fixed row 1 and pin 1, and the landmarks as 2 on', async () => {
    await render({ start: WALDORF });
    expect(editRows()).toEqual(['1. Waldorf Astoria Park City', '2. McPolin Farm', '3. Historic Main Street', '4. Riverhorse on Main']);
    expect($$('.trip-route-edit-start .drag-handle')).toHaveLength(0);
    expect(pins()).toEqual(['1', '2', '3', '4']);
  }, 30000);

  it('reordering the landmarks keeps the start at 1; Save writes the landmarks only; Start routes from the start', async () => {
    const { reorderLandmarks, routeFor } = await render({ start: WALDORF });
    // Historic Main Street up above McPolin Farm; McPolin can't go above the start.
    await moveUp(1);
    await moveUp(0);
    expect(editRows()).toEqual(['1. Waldorf Astoria Park City', '2. Historic Main Street', '3. McPolin Farm', '4. Riverhorse on Main']);
    await click('Save');
    expect(reorderLandmarks).toHaveBeenCalledTimes(1);
    expect(reorderLandmarks).toHaveBeenCalledWith('park-city', ['historic-main-street-park-city', 'mcpolin-farm', 'riverhorse-on-main']);
    // The saved route: the start is still 1, everywhere.
    expect(routeRows()).toEqual(['1. Waldorf Astoria Park City', '2. Historic Main Street', '3. McPolin Farm', '4. Riverhorse on Main']);
    expect(pins()).toEqual(['1', '2', '3', '4']);
    // No location yet: Start still works, from the start.
    await click('\u{25B6}\u{FE0F} Start');
    expect(routeFor).toHaveBeenCalledTimes(1);
    expect(routeFor.mock.calls[0][0]).toMatchObject({ lat: WALDORF.lat, lng: WALDORF.lng });
    expect(routeFor.mock.calls[0][1]).toMatchObject({ name: 'Historic Main Street', n: 2 });
  }, 30000);

  it('with no start entered: the landmarks are 1 on, and Start routes from where you are, as before', async () => {
    const here = { lat: 40.66, lng: -111.51, accuracy: 10 };
    const { reorderLandmarks, routeFor } = await render({ coords: here });
    expect(editRows()).toEqual(['1. McPolin Farm', '2. Historic Main Street', '3. Riverhorse on Main']);
    expect($$('.trip-route-edit-start')).toHaveLength(0);
    expect(pins()).toEqual(['1', '2', '3']);
    await moveUp(1);
    await click('Save');
    expect(reorderLandmarks).toHaveBeenCalledWith('park-city', ['historic-main-street-park-city', 'mcpolin-farm', 'riverhorse-on-main']);
    expect(routeRows()).toEqual(['1. Historic Main Street', '2. McPolin Farm', '3. Riverhorse on Main']);
    await click('\u{25B6}\u{FE0F} Start');
    expect(routeFor.mock.calls[0][0]).toEqual(here);
    expect(routeFor.mock.calls[0][1]).toMatchObject({ name: 'Historic Main Street', n: 1 });
  }, 30000);
});
