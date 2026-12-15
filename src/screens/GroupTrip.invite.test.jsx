// @vitest-environment jsdom
//
// Inviting a friend to a group trip: one success buzz when the invite
// saves, and their "Invited" row pulses once when the trip's update brings
// it in. A failed invite does neither.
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

const trip = {
  id: 'g1',
  ownerUid: 'me',
  name: 'Villanova Trip',
  regionId: 'villanova',
  memberUids: ['me'],
  memberNames: { me: 'me' },
  landmarkIds: [],
  places: [],
};

async function render(addGroupMember) {
  const show = vi.fn();
  const hapticSuccess = vi.fn();
  const pulse = vi.fn();
  const snapshot = {};
  vi.doMock('../lib/haptics', () => ({ success: hapticSuccess }));
  vi.doMock('../lib/pulse', () => ({ pulse, usePulseOnChange: () => {} }));
  // The sheet reduced to its result: one tap picks Ana.
  vi.doMock('../components/AddMemberSheet', () => ({
    default: ({ onPick }) => (
      <button type="button" onClick={() => onPick({ uid: 'ana', name: 'Ana' })}>
        PICK ANA
      </button>
    ),
  }));
  vi.doMock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'me', email: 'me@x.com' }, loading: false }) }));
  vi.doMock('../lib/ToastContext', async (orig) => ({ ...(await orig()), useToast: () => ({ show, dismiss: () => {} }) }));
  vi.doMock('../lib/GeoContext', () => ({ useGeo: () => ({ coords: null }) }));
  vi.doMock('../lib/RatingsContext', () => ({ useRatings: () => ({ ratings: {} }) }));
  vi.doMock('../lib/UnitsContext', () => ({ useUnits: () => ({ units: 'imperial' }), formatDistance: () => '' }));
  vi.doMock('../lib/groupTrips', async (orig) => ({
    ...(await orig()),
    subscribeGroupTrip: (id, onData) => {
      snapshot.push = onData;
      onData(trip);
      return () => {};
    },
    toggleGroupLandmark: vi.fn(),
    setGroupLandmarks: vi.fn(),
    reorderGroupLandmarks: vi.fn(),
    addGroupMember,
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
  return { show, hapticSuccess, pulse, snapshot };
}

const button = (t) => [...container.querySelectorAll('button')].find((b) => b.textContent.includes(t));

describe('GroupTrip invite', () => {
  it('buzzes once when the invite saves and pulses the new Invited row once it arrives', async () => {
    const { hapticSuccess, pulse, snapshot } = await render(vi.fn(async () => {}));
    await act(async () => button('Invite a friend').click());
    await act(async () => button('PICK ANA').click());
    expect(hapticSuccess).toHaveBeenCalledOnce();
    // The row isn't there until the trip's update brings it.
    expect(pulse).not.toHaveBeenCalled();
    await act(async () => snapshot.push({ ...trip, invitedUids: ['ana'], invitedNames: { ana: 'Ana' } }));
    expect(pulse).toHaveBeenCalledOnce();
    const [row, opts] = pulse.mock.calls[0];
    expect(row.textContent).toContain('Ana');
    expect(row.textContent).toContain('Invited');
    expect(opts).toEqual({ scale: 1.03 });
    // A later update doesn't pulse it again.
    await act(async () => snapshot.push({ ...trip, name: 'Renamed', invitedUids: ['ana'], invitedNames: { ana: 'Ana' } }));
    expect(pulse).toHaveBeenCalledOnce();
  });

  it('a failed invite neither buzzes nor pulses', async () => {
    const { hapticSuccess, pulse, show } = await render(vi.fn(async () => Promise.reject(new Error('offline'))));
    await act(async () => button('Invite a friend').click());
    await act(async () => button('PICK ANA').click());
    expect(show).toHaveBeenCalledWith("Couldn't invite Ana. Try again.", expect.anything());
    expect(hapticSuccess).not.toHaveBeenCalled();
    expect(pulse).not.toHaveBeenCalled();
  });
});
