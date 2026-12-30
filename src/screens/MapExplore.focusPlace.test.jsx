// @vitest-environment jsdom
//
// "Show on Landmark Hunters map" on a place Mapr named (owner, 2026-12-29):
// the Map tab opens with location.state.focusPlace, centered on the place
// with its named pin, and clears the state so a reload doesn't repeat it.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { useEffect, useSyncExternalStore } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';

vi.mock('../lib/AuthContext', () => ({ useAuth: () => ({ user: null, loading: false }) }));
vi.mock('../lib/ToastContext', async (orig) => ({
  ...(await orig()),
  useToast: () => ({ show: () => 0, dismiss: () => {} }),
}));

let container;
afterEach(() => {
  if (container) {
    document.body.removeChild(container);
    container = null;
  }
});

// GeoContext standing in: no fix yet, so the place alone frames the map.
const geo = { coords: null, error: 'Location timed out', loading: false, lastKnown: null };
const subscribe = () => () => {};

// MapExplore with its contexts stubbed.
async function loadMap(routeFor) {
    vi.resetModules();
    vi.doMock('../lib/routing', async (orig) => ({ ...(await orig()), routeFor }));
    vi.doMock('../lib/GeoContext', () => ({ useGeo: () => useSyncExternalStore(subscribe, () => geo) }));
    vi.doMock('../lib/TripContext', () => ({
      useTrip: () => ({
        trip: { byRegion: {}, activeRegion: null },
        toggleLandmark: vi.fn(),
        removeLandmark: vi.fn(),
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
    return (await import('./MapExplore.jsx')).default;
}

const seen = { state: undefined };
function StateProbe() {
  const { state } = useLocation();
  useEffect(() => {
    seen.state = state;
  });
  return null;
}

describe('MapExplore focusPlace', () => {
  it('centers on the place, shows its named pin and clears the state', async () => {
    const MapExplore = await loadMap(vi.fn());
    // The same Leaflet the freshly loaded map uses.
    const L = (await import('leaflet')).default;
    const setView = vi.spyOn(L.Map.prototype, 'setView');
    container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const focusPlace = { lat: 40.677952, lng: -111.578483, name: 'Mellow Moose', id: 'mellow-moose-canyons', region: 'park-city' };
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={[{ pathname: '/', state: { focusPlace } }]}>
          <MapExplore />
          <StateProbe />
        </MemoryRouter>
      );
    });
    const label = [...container.querySelectorAll('.focus-tooltip')].map((t) => t.textContent);
    expect(label).toContain('Mellow Moose');
    expect(setView.mock.calls.some(([c, z]) => z === 17 && c[0] === focusPlace.lat && c[1] === focusPlace.lng)).toBe(true);
    setView.mockRestore();
    expect(seen.state).toEqual({});
    root.unmount();
  }, 30000);

  it('a focusPlace without coordinates is ignored', async () => {
    const MapExplore = await loadMap(vi.fn());
    container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={[{ pathname: '/', state: { focusPlace: { name: 'Nowhere' } } }]}>
          <MapExplore />
        </MemoryRouter>
      );
    });
    expect([...container.querySelectorAll('.focus-tooltip')].map((t) => t.textContent)).not.toContain('Nowhere');
    root.unmount();
  }, 30000);
});
