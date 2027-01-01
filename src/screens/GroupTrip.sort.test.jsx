// @vitest-environment jsdom
//
// A group trip's order with no GPS fix yet (owner, 2027-01-01): the same
// two choices as a solo itinerary, Optimized route and Custom order. With
// no fix there's nothing to optimize from, so Optimized route keeps the
// saved order; Custom order is the saved order.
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

describe('GroupTrip order with no GPS fix', () => {
  it('offers only Optimized route and Custom order; both keep the saved order with no fix', async () => {
    await render();
    const buttons = [...container.querySelectorAll('.itin-sort-seg button')].map((b) => b.textContent);
    expect(buttons).toEqual(['Optimized route', 'Custom order']);
    expect(sortButton('Optimized route').getAttribute('aria-pressed')).toBe('true');
    expect(order()).toEqual(IDS);
    act(() => sortButton('Custom order').click());
    expect(sortButton('Custom order').getAttribute('aria-pressed')).toBe('true');
    expect(order()).toEqual(IDS);
  });
});
