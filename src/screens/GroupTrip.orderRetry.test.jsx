// @vitest-environment jsdom
//
// A group trip's stop order that didn't save: the toast's Try again sends
// that same order again, unless a newer order was sent since.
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

async function render(reorderGroupLandmarks) {
  const show = vi.fn();
  // The drag hook reduced to its result: the test calls the drop itself.
  const drag = {};
  vi.doMock('../lib/useDragReorder', () => ({
    useDragReorder: (ids, onReorder) => {
      drag.drop = onReorder;
      return { order: ids, registerNode: () => () => {}, startDrag: () => () => {}, keyReorder: () => () => {}, draggingId: null, dragY: 0, shifts: {} };
    },
  }));
  vi.doMock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'me', email: 'me@x.com' }, loading: false }) }));
  vi.doMock('../lib/ToastContext', async (orig) => ({ ...(await orig()), useToast: () => ({ show, dismiss: () => {} }) }));
  vi.doMock('../lib/GeoContext', () => ({ useGeo: () => ({ coords: null }) }));
  vi.doMock('../lib/RatingsContext', () => ({ useRatings: () => ({ ratings: {} }) }));
  vi.doMock('../lib/UnitsContext', () => ({ useUnits: () => ({ units: 'imperial' }), formatDistance: () => '' }));
  vi.doMock('../lib/groupTrips', async (orig) => ({
    ...(await orig()),
    subscribeGroupTrip: (id, onData) => {
      onData(trip);
      return () => {};
    },
    toggleGroupLandmark: vi.fn(),
    setGroupLandmarks: vi.fn(),
    reorderGroupLandmarks,
    addGroupMember: vi.fn(),
    removeGroupMember: vi.fn(),
    deleteGroupTrip: vi.fn(),
    renameGroupTrip: vi.fn(),
    removeGroupPlace: vi.fn(),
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
  return { show, drag };
}

const failures = (show) => show.mock.calls.filter(([m]) => m === "Couldn't save the new order." || m === "Couldn't save your list order.");

describe('GroupTrip order save', () => {
  it('a dragged order that failed: Try again sends the same order again', async () => {
    const reorder = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue();
    const { show, drag } = await render(reorder);
    const next = [...IDS].reverse();
    await act(async () => drag.drop(next));
    expect(reorder).toHaveBeenCalledTimes(1);
    const [[message, opts]] = failures(show);
    expect(message).toBe("Couldn't save the new order.");
    expect(opts.actionLabel).toBe('Try again');
    await act(async () => opts.onAction());
    expect(reorder).toHaveBeenCalledTimes(2);
    expect(reorder.mock.calls[1][1]).toEqual(reorder.mock.calls[0][1]);
  });

  it('a newer order supersedes it: Try again sends nothing', async () => {
    const reorder = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue();
    const { show, drag } = await render(reorder);
    await act(async () => drag.drop([...IDS].reverse()));
    const [[, stale]] = failures(show);
    await act(async () => drag.drop(IDS));
    expect(reorder).toHaveBeenCalledTimes(2);
    await act(async () => stale.onAction());
    expect(reorder).toHaveBeenCalledTimes(2);
  });

  it('Edit List: a list order that failed has Try again', async () => {
    const reorder = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue();
    const { show } = await render(reorder);
    const edit = [...container.querySelectorAll('button')].find((b) => b.textContent.includes('Edit List'));
    await act(async () => edit.click());
    const [[message, opts]] = failures(show);
    expect(message).toBe("Couldn't save your list order.");
    await act(async () => opts.onAction());
    expect(reorder).toHaveBeenCalledTimes(2);
    expect(reorder.mock.calls[1][1]).toEqual(reorder.mock.calls[0][1]);
  });
});
