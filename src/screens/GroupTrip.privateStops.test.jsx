// @vitest-environment jsdom
//
// Private stops on a group trip (2027-01-01): one member's My Places place,
// shown to every member under "Private places" with "Private place by
// @creator" and its live words. Only the creator edits it; the creator's
// client shares it with members who joined later (syncPrivateStopSharing).
// A member checks in and rates on their own copy (saveGroupStopCopy), 0
// points, never on the creator's doc, and never through the landmark
// check-in or StopCard.
import { describe, it, expect, vi, afterEach } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

const STOP = { id: 'private:ann:pp1', private: true, ownerUid: 'ann', placeId: 'pp1', name: 'Ann hotel', lat: 25.7617, lng: -80.1918, kind: 'hotel' };
const trip = {
  id: 'g1',
  ownerUid: 'ann',
  name: 'Miami crew',
  regionId: 'miami',
  memberUids: ['ann', 'bea'],
  memberNames: { ann: 'ann', bea: 'bea' },
  landmarkIds: [],
  places: [STOP, { id: 'web1', name: 'Web place', lat: 25.78, lng: -80.2 }],
};

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  vi.resetModules();
  vi.clearAllMocks();
});

async function render(me, { myPlaces = [], coords = null, live = [], hidden = new Set(), profiles = true } = {}) {
  const show = vi.fn();
  const spies = {
    show,
    sync: vi.fn(async () => 0),
    saveGroupStopCopy: vi.fn(async () => 'sv_ann_pp1'),
    logPrivateVisit: vi.fn(async () => 0),
    ratePrivatePlace: vi.fn(async () => {}),
    updatePrivatePlace: vi.fn(async () => {}),
    checkIn: vi.fn(),
    removeGroupPlace: vi.fn(async () => {}),
    refreshStops: vi.fn(async () => 0),
  };
  vi.doMock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: me }, loading: false }) }));
  vi.doMock('../lib/usePrivatePlaces', () => ({ usePrivatePlaces: () => ({ uid: me, places: myPlaces, ready: true, error: null }) }));
  vi.doMock('../lib/ToastContext', async (orig) => ({ ...(await orig()), useToast: () => ({ show, dismiss: () => {} }) }));
  vi.doMock('../lib/GeoContext', () => ({ useGeo: () => ({ coords }) }));
  vi.doMock('../lib/RatingsContext', () => ({ useRatings: () => ({ ratings: {} }) }));
  vi.doMock('../lib/UnitsContext', () => ({ useUnits: () => ({ units: 'imperial' }), formatDistance: () => '1 mi' }));
  vi.doMock('../lib/useTravelLegs', () => ({ useTravelLegs: () => null }));
  vi.doMock('../lib/friends', async (orig) => ({ ...(await orig()), getUserProfile: async (u) => (profiles ? { username: u } : null) }));
  vi.doMock('../lib/safetyApi', async (orig) => ({ ...(await orig()), loadHiddenPeople: async () => hidden }));
  vi.doMock('../components/DirectionsButton', () => ({ default: ({ children }) => <button type="button">{children}</button> }));
  vi.doMock('../lib/privatePlaces', async (orig) => ({
    ...(await orig()),
    subscribeSharedWithMe: (uid, onRows) => {
      onRows(live);
      return () => {};
    },
    saveGroupStopCopy: spies.saveGroupStopCopy,
    logPrivateVisit: spies.logPrivateVisit,
    ratePrivatePlace: spies.ratePrivatePlace,
    updatePrivatePlace: spies.updatePrivatePlace,
  }));
  vi.doMock('../lib/groupTrips', async (orig) => ({
    ...(await orig()),
    subscribeGroupTrip: (id, onData) => {
      onData(trip);
      return () => {};
    },
    listMyGroupTrips: async () => [],
    syncMyPrivateStopSharing: spies.sync,
    removeGroupPlace: spies.removeGroupPlace,
    refreshPrivateStopsOnTrips: spies.refreshStops,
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
        <CheckInContext.Provider value={{ claimedMap: {}, checkIn: spies.checkIn }}>
          <MemoryRouter initialEntries={['/group/g1']}>
            <Routes>
              <Route path="/group/:tripId" element={<GroupTrip />} />
              <Route path="/my-places" element={<p id="landed">MY PLACES</p>} />
            </Routes>
          </MemoryRouter>
        </CheckInContext.Provider>
      </TripProvider>
    )
  );
  await act(async () => {});
  return spies;
}

const button = (t) => [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === t || b.getAttribute('aria-label') === t);
const stopCard = () => container.querySelector('.mp-group-stop');

describe('GroupTrip private stops', () => {
  it('shows a member the private stop with its live words and who made it, apart from the Mapr places', async () => {
    const live = [{ id: 'pp1', ownerUid: 'ann', name: 'Hotel Ann (live)', lat: STOP.lat, lng: STOP.lng, kind: 'hotel', description: 'Rooftop pool', photoURL: null }];
    await render('bea', { live });
    const card = stopCard();
    expect(card.textContent).toContain('Hotel Ann (live)');
    expect(card.textContent).toContain('Rooftop pool');
    expect(card.textContent).toContain('Private place by @ann');
    // Only the creator edits it.
    expect(button('Edit Hotel Ann (live)')).toBeUndefined();
    // The Mapr card lists only the web place.
    expect(container.textContent).toContain('Places From Mapr & Other Cities (1)');
  });

  it('falls back to the stop snapshot when the live doc is not readable', async () => {
    await render('bea');
    expect(stopCard().textContent).toContain('Ann hotel');
  });

  it('gives the creator Edit, writes only their own doc, and shares with late joiners on load', async () => {
    const mine = { id: 'pp1', ownerUid: 'ann', name: 'Ann hotel', lat: STOP.lat, lng: STOP.lng, kind: 'hotel', description: '', sharedWith: [] };
    const spies = await render('ann', { myPlaces: [mine] });
    expect(spies.sync).toHaveBeenCalledWith('ann');
    expect(stopCard().textContent).toContain('Private place by you');
    await act(async () => button('Edit Ann hotel').click());
    const name = container.querySelector('input[name="pgs-name"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(name, 'Casa Ann');
    await act(async () => name.dispatchEvent(new Event('input', { bubbles: true })));
    await act(async () => button('Save').click());
    expect(spies.updatePrivatePlace).toHaveBeenCalledWith('ann', 'pp1', { name: 'Casa Ann', description: '' });
    // The stop on the trip takes the new name too.
    expect(spies.refreshStops).toHaveBeenCalledWith('ann', expect.objectContaining({ id: 'pp1', name: 'Casa Ann', lat: STOP.lat, lng: STOP.lng, kind: 'hotel' }));
  });

  it('the creator taking the stop off also takes back the trip members’ access', async () => {
    const mine = { id: 'pp1', ownerUid: 'ann', name: 'Ann hotel', lat: STOP.lat, lng: STOP.lng, kind: 'hotel', sharedWith: ['bea'], tripSharedWith: ['bea'] };
    const spies = await render('ann', { myPlaces: [mine] });
    spies.sync.mockClear();
    await act(async () => button('Remove Ann hotel from the trip').click());
    expect(spies.removeGroupPlace).toHaveBeenCalledWith(expect.objectContaining({ id: 'g1' }), STOP.id);
    expect(spies.sync).toHaveBeenCalledWith('ann');
  });

  it('a sync that fails after the stop came off does not say the removal failed', async () => {
    const mine = { id: 'pp1', ownerUid: 'ann', name: 'Ann hotel', lat: STOP.lat, lng: STOP.lng, kind: 'hotel', sharedWith: ['bea'], tripSharedWith: ['bea'] };
    const spies = await render('ann', { myPlaces: [mine] });
    spies.sync.mockRejectedValue(new Error('offline'));
    spies.show.mockClear();
    await act(async () => button('Remove Ann hotel from the trip').click());
    expect(spies.removeGroupPlace).toHaveBeenCalled();
    expect(spies.show.mock.calls.some(([m]) => /Couldn't remove/.test(m))).toBe(false);
  });

  it("falls back to the trip's member name until the username loads", async () => {
    await render('bea', { profiles: false });
    expect(stopCard().textContent).toContain('Private place by @ann');
  });

  it("a blocked creator's live words never show (the snapshot does)", async () => {
    const live = [{ id: 'pp1', ownerUid: 'ann', name: 'Hotel Ann (live)', lat: STOP.lat, lng: STOP.lng, kind: 'hotel', description: 'x', photoURL: null }];
    await render('bea', { live, hidden: new Set(['ann']) });
    expect(stopCard().textContent).toContain('Ann hotel');
    expect(stopCard().textContent).not.toContain('(live)');
  });

  it('does not sync for a member who made no private stop', async () => {
    const spies = await render('bea');
    expect(spies.sync).not.toHaveBeenCalled();
  });

  it("checks a member in on their own copy: 0 points, never the creator's doc or a landmark check-in", async () => {
    const spies = await render('bea', { coords: { lat: STOP.lat, lng: STOP.lng } });
    await act(async () => button('Check in at Ann hotel, privately').click());
    expect(spies.saveGroupStopCopy).toHaveBeenCalledWith('bea', STOP, expect.objectContaining({ ownerName: 'ann' }));
    expect(spies.logPrivateVisit).toHaveBeenCalledWith('bea', expect.objectContaining({ id: 'sv_ann_pp1', lat: STOP.lat, lng: STOP.lng }), { lat: STOP.lat, lng: STOP.lng });
    expect(spies.updatePrivatePlace).not.toHaveBeenCalled();
    expect(spies.checkIn).not.toHaveBeenCalled();
    expect(spies.show.mock.calls.at(-1)[0]).toMatch(/Private places don't earn points/);
  });

  it('rates on the member copy', async () => {
    const spies = await render('bea');
    await act(async () => stopCard().querySelector('[aria-label="4 stars"]').click());
    expect(spies.ratePrivatePlace).toHaveBeenCalledWith('bea', 'sv_ann_pp1', 4);
    expect(spies.show.mock.calls.at(-1)[0]).toMatch(/don't earn points/);
  });

  it('opens My Places, not a landmark page, when tapped', async () => {
    await render('bea');
    await act(async () => button('Open Ann hotel in My Places').click());
    expect(container.querySelector('#landed')).not.toBeNull();
  });
});
