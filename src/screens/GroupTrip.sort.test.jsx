// @vitest-environment jsdom
//
// A group trip's sort with no GPS fix yet (owner, 2026-12-24): By reviews
// still orders by Google's review counts (loaded when the trip opens), with
// the saved order breaking ties; Nearest to me keeps the saved order.
import { describe, it, expect, vi, afterEach } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  localStorage.clear();
  vi.resetModules();
  vi.clearAllMocks();
});

const IDS = ['st-thomas-of-villanova-church', 'the-villanova-grotto', 'corr-hall-arch'];
// 120, 5400 and 980 Google reviews, in the saved order.
const COUNTS = { 'st-thomas-of-villanova-church': 120, 'the-villanova-grotto': 5400, 'corr-hall-arch': 980 };
const trip = {
  id: 'g1',
  ownerUid: 'me',
  name: 'Villanova Trip',
  regionId: 'villanova',
  memberUids: ['me'],
  memberNames: { me: 'me' },
  landmarkIds: IDS,
  places: [],
};

async function render() {
  vi.doMock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'me' }, loading: false }) }));
  vi.doMock('../lib/ToastContext', async (orig) => ({ ...(await orig()), useToast: () => ({ show: () => 0, dismiss: () => {} }) }));
  vi.doMock('../lib/GeoContext', () => ({ useGeo: () => ({ coords: null }) }));
  vi.doMock('../lib/RatingsContext', () => ({ useRatings: () => ({ ratings: {} }) }));
  vi.doMock('../lib/UnitsContext', () => ({ useUnits: () => ({ units: 'imperial' }), formatDistance: () => '' }));
  vi.doMock('../components/StopCard', () => ({ default: ({ stop }) => <div className="stub-stop">{stop.id}</div> }));
  vi.doMock('../lib/landmarkRatings', async (orig) => ({
    ...(await orig()),
    loadLandmarkRatingsBatch: vi.fn(async (list) => ({
      answers: Object.fromEntries(list.map((l) => [l.id, { google: { rating: 4.5, count: COUNTS[l.id] }, googleNoRating: false }])),
      signedOut: false,
      message: '',
    })),
    loadLandmarkRatings: vi.fn(() => new Promise(() => {})),
  }));
  vi.doMock('../lib/groupTrips', async (orig) => ({
    ...(await orig()),
    subscribeGroupTrip: (id, onData) => {
      onData(trip);
      return () => {};
    },
    listMyGroupTrips: async () => [],
    MAX_GROUP_MEMBERS: 25,
  }));
  const { default: GroupTrip } = await import('./GroupTrip.jsx');
  const { TripProvider } = await import('../lib/TripContext');
  const { CheckInContext } = await import('../lib/CheckInContext');
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <TripProvider>
        <CheckInContext.Provider value={{ claimedMap: {} }}>
          <MemoryRouter initialEntries={['/group/g1']}>
            <Routes>
              <Route path="/group/:tripId" element={<GroupTrip />} />
            </Routes>
          </MemoryRouter>
        </CheckInContext.Provider>
      </TripProvider>
    )
  );
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}
const order = () => [...container.querySelectorAll('.route-step:not(.route-step-add) .stub-stop')].map((s) => s.textContent);
const sortButton = (label) => [...container.querySelectorAll('.itin-sort-seg button')].find((b) => b.textContent === label);

describe('GroupTrip sort with no GPS fix', () => {
  it('Nearest to me keeps the saved order; By reviews orders most reviews first', async () => {
    await render();
    expect(sortButton('Nearest to me').getAttribute('aria-pressed')).toBe('true');
    expect(order()).toEqual(IDS);
    act(() => sortButton('By reviews').click());
    expect(order()).toEqual(['the-villanova-grotto', 'corr-hall-arch', 'st-thomas-of-villanova-church']);
  });
});
