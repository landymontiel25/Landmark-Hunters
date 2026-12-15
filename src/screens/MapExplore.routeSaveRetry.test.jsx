// @vitest-environment jsdom
//
// A group trip's new stop order saved from the Map: when the save fails, the
// toast's Try again sends that same order again, unless a newer order (Undo)
// was sent since.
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

const stops = [
  { id: 'a', name: 'A', lat: 40, lng: -75 },
  { id: 'b', name: 'B', lat: 40.01, lng: -75 },
  { id: 'c', name: 'C', lat: 40.02, lng: -75 },
];

async function render(reorderGroupLandmarks) {
  const show = vi.fn();
  vi.doMock('../lib/AuthContext', () => ({ useAuth: () => ({ user: null, loading: false }) }));
  vi.doMock('../lib/ToastContext', async (orig) => ({ ...(await orig()), useToast: () => ({ show, dismiss: () => {} }) }));
  vi.doMock('../lib/groupTrips', async (orig) => ({ ...(await orig()), reorderGroupLandmarks }));
  vi.doMock('../lib/GeoContext', () => ({ useGeo: () => ({ coords: null, error: null, loading: false, lastKnown: null }) }));
  vi.doMock('../lib/TripContext', () => ({
    useTrip: () => ({
      trip: { byRegion: {}, activeRegion: null },
      toggleLandmark: vi.fn(),
      removeLandmark: vi.fn(),
      reorderLandmarks: vi.fn(),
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
  // The edit panel reduced to two buttons: reverse the order, and Save.
  vi.doMock('../components/TripRouteEditPanel', () => ({
    default: ({ ids, onReorder, onSave }) => (
      <div>
        <button type="button" onClick={() => onReorder([...ids].reverse())}>REVERSE</button>
        <button type="button" onClick={onSave}>SAVE ROUTE</button>
      </div>
    ),
  }));
  const { default: MapExplore } = await import('./MapExplore.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  const tripRoute = { name: 'Philly trip', stops, ordered: true, edit: true, source: { kind: 'group', tripId: 'g1', order: ['a', 'b', 'c'] } };
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[{ pathname: '/', state: { tripRoute } }]}>
        <MapExplore />
      </MemoryRouter>
    );
  });
  const click = (text) => act(async () => [...container.querySelectorAll('button')].find((b) => b.textContent === text).click());
  await click('REVERSE');
  await click('SAVE ROUTE');
  await act(async () => {});
  return { show };
}

const failureToast = (show) => show.mock.calls.find(([m]) => m === "Couldn't save the new order.");
const undoToast = (show) => show.mock.calls.find(([m]) => String(m).startsWith('Saved this order'));

describe('MapExplore group trip order save', () => {
  it('Try again sends the same order again', async () => {
    const reorder = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue();
    const { show } = await render(reorder);
    expect(reorder).toHaveBeenCalledWith({ id: 'g1' }, ['c', 'b', 'a']);
    const [, opts] = failureToast(show);
    expect(opts.actionLabel).toBe('Try again');
    await act(async () => opts.onAction());
    expect(reorder).toHaveBeenCalledTimes(2);
    expect(reorder.mock.calls[1]).toEqual([{ id: 'g1' }, ['c', 'b', 'a']]);
  });

  it('a newer order (Undo) supersedes it: Try again sends nothing', async () => {
    const reorder = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue();
    const { show } = await render(reorder);
    const [, failed] = failureToast(show);
    await act(async () => undoToast(show)[1].onAction());
    expect(reorder).toHaveBeenCalledTimes(2);
    expect(reorder.mock.calls[1][1]).toEqual(['a', 'b', 'c']);
    await act(async () => failed.onAction());
    expect(reorder).toHaveBeenCalledTimes(2);
  });
});
