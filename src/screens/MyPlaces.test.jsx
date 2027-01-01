// @vitest-environment jsdom
// My Places: the list, add by address (nothing saved when the address isn't
// found), add from GPS, rename, edit, share and unshare, remove, add to the
// itinerary as a private stop, add to a group trip, the private check-in
// (0 points), your own rating, and "Shared with me" (one saved copy; check
// in and rate on your copy, never the creator's doc).
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const MIAMI = { lat: 25.7617, lng: -80.1918 };
const h = vi.hoisted(() => ({
  places: [],
  coords: null,
  toast: { show: vi.fn(() => 0), dismiss: () => {} },
  addPlace: vi.fn(),
  confirm: vi.fn(async () => true),
  geocode: vi.fn(),
  writes: [],
  shared: [],
  docs: {},
  trips: [],
  addPrivateGroupStop: vi.fn(async () => {}),
  sync: vi.fn(async () => 0),
  refreshStops: vi.fn(async () => 0),
  removeGroupStopById: vi.fn(async () => true),
  tripsFail: false,
  notices: [],
  friends: new Set(['bob']),
  hidden: new Set(),
}));
vi.mock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'ann' } }) }));
vi.mock('../lib/GeoContext', () => ({ useGeo: () => ({ coords: h.coords, refresh: () => {}, refreshing: false, error: null }) }));
vi.mock('../lib/TripContext', () => ({ useTrip: () => ({ addPlace: h.addPlace }) }));
vi.mock('../lib/ToastContext', () => ({ useToast: () => h.toast }));
vi.mock('../lib/UnitsContext', () => ({ useUnits: () => ({ units: 'metric' }), formatDistance: (m) => `${Math.round(m)} m` }));
vi.mock('../lib/geocode', () => ({ streetAddress: async () => '10 Ocean Dr, Miami Beach', geocodeLocation: (...a) => h.geocode(...a) }));
vi.mock('../lib/usePrivatePlaces', () => ({ usePrivatePlaces: () => ({ uid: 'ann', places: h.places, ready: true, error: null }) }));
vi.mock('../lib/firebase', () => ({ db: {}, auth: { currentUser: { uid: 'ann' } } }));
// The notice and its write together, as sendInvite does in one transaction.
vi.mock('../lib/notifications', () => ({
  sendInvite: vi.fn(async (to, notice, opts) => {
    h.notices.push({ to, notice });
    opts?.write?.({ update: (ref, data) => h.writes.push({ op: 'update', path: ref.path, data }) });
  }),
}));
vi.mock('../lib/friends', () => ({ getUserProfile: async (u) => ({ username: u }) }));
vi.mock('../lib/groupTrips', () => ({
  listMyGroupTrips: async () => {
    if (h.tripsFail) throw new Error('offline');
    return h.trips;
  },
  addPrivateGroupStop: (...a) => h.addPrivateGroupStop(...a),
  syncMyPrivateStopSharing: (...a) => h.sync(...a),
  removeGroupStopById: (...a) => h.removeGroupStopById(...a),
  refreshPrivateStopsOnTrips: (...a) => h.refreshStops(...a),
}));
vi.mock('../lib/FriendsContext', () => ({ useFriends: () => ({ friendUids: h.friends }) }));
vi.mock('../lib/safetyApi', () => ({ loadHiddenPeople: async () => h.hidden }));
vi.mock('../lib/imageUtils', () => ({ pickPhoto: async () => null }));
// The small map reduced to its result: one tap moves the pin.
vi.mock('../components/PrivatePinMap', () => ({
  default: ({ onMove }) => (
    <button type="button" onClick={() => onMove({ lat: 25.77, lng: -80.19 })}>
      MOVE PIN
    </button>
  ),
}));
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...path) => ({ path: path.join('/') }),
  collection: (_db, ...path) => ({ path: path.join('/') }),
  collectionGroup: (_db, name) => ({ group: name }),
  query: (q) => q,
  where: () => null,
  getDocs: async () => ({ docs: [] }),
  arrayUnion: (...v) => ({ union: v }),
  arrayRemove: (...v) => ({ remove: v }),
  serverTimestamp: () => 'TS',
  setDoc: async (ref, data) => h.writes.push({ op: 'set', path: ref.path, data }),
  updateDoc: async (ref, data) => h.writes.push({ op: 'update', path: ref.path, data }),
  deleteDoc: async (ref) => h.writes.push({ op: 'delete', path: ref.path }),
  getDoc: async (ref) => (h.docs[ref.path] ? { exists: () => true, data: () => h.docs[ref.path] } : { exists: () => false }),
  // The only live query here is "Shared with me" (the list itself is mocked).
  onSnapshot: (q, next) => {
    if (q?.group === 'private_places')
      next({ docs: h.shared.map((r) => ({ id: r.id, data: () => r, ref: { parent: { parent: { id: r.ownerUid } } } })) });
    return () => {};
  },
}));
vi.mock('../components/DirectionsButton', () => ({ default: ({ children }) => <button type="button">{children}</button> }));
vi.mock('../components/SwipeableRow', () => ({ default: ({ children }) => <div>{children}</div> }));
// The friend picker reduced to its result: one tap picks @bea.
vi.mock('../components/AddMemberSheet', () => ({
  default: ({ onPick }) => (
    <button type="button" onClick={() => onPick({ uid: 'bea', name: 'bea' })}>
      PICK BEA
    </button>
  ),
}));
vi.mock('../components/ConfirmSheet', () => ({ useConfirm: () => ({ confirm: h.confirm, node: null }) }));

let container;
let root;
beforeEach(() => {
  h.places = [{ id: 'pp1', ownerUid: 'ann', name: 'Our hotel', address: '1 Main St, Miami', ...MIAMI, kind: 'hotel', note: 'Room 4', myRating: null, visits: [], source: 'address' }];
  h.coords = null;
  h.writes = [];
  h.shared = [];
  h.docs = { 'users/ann': { username: 'ann' } };
  h.trips = [];
  h.notices = [];
  h.addPrivateGroupStop.mockClear();
  h.sync.mockClear();
  h.refreshStops.mockClear();
  h.removeGroupStopById.mockReset();
  h.removeGroupStopById.mockResolvedValue(true);
  h.tripsFail = false;
  h.friends = new Set(['bob']);
  h.hidden = new Set();
  h.toast.show.mockClear();
  h.addPlace.mockClear();
  h.confirm.mockClear();
  h.geocode.mockReset();
});
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
});
async function renderIt(entry = '/my-places') {
  const { default: MyPlaces } = await import('./MyPlaces.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={[entry]}>
        <MyPlaces />
      </MemoryRouter>
    )
  );
  await act(async () => {});
}
const button = (label) => [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === label || b.getAttribute('aria-label') === label);
const click = (el) => act(async () => el.click());
async function type(el, value) {
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
  await act(async () => el.dispatchEvent(new Event('input', { bubbles: true })));
}
const submit = (form) => act(async () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));

describe('My Places', () => {
  it('lists your places with kind, address, note and visits', async () => {
    await renderIt();
    const row = container.querySelector('.mp-row');
    expect(row.textContent).toContain('Our hotel');
    expect(row.textContent).toContain('Hotel, 1 Main St, Miami');
    expect(row.textContent).toContain('Room 4');
    expect(row.textContent).toContain('Not visited yet');
    expect(container.textContent).toContain('Only you see these');
  });

  it('adds by address with the point Nominatim found', async () => {
    h.geocode.mockResolvedValueOnce({ ...MIAMI });
    await renderIt();
    await click(button('By address'));
    await type(container.querySelector('input[name="private-place-name"]'), 'Cafe Luna');
    await type(container.querySelector('input[name="private-place-address"]'), '5 Bay Rd, Miami');
    await submit(container.querySelector('form.mp-add'));
    expect(h.geocode).toHaveBeenCalledWith('5 Bay Rd, Miami');
    expect(h.writes).toHaveLength(1);
    expect(h.writes[0].data).toMatchObject({ name: 'Cafe Luna', lat: MIAMI.lat, lng: MIAMI.lng, source: 'address' });
  });

  it('explains and saves nothing when the address is not found', async () => {
    h.geocode.mockResolvedValueOnce(null);
    await renderIt();
    await click(button('By address'));
    await type(container.querySelector('input[name="private-place-name"]'), 'Cafe Luna');
    await type(container.querySelector('input[name="private-place-address"]'), 'asdfgh');
    await submit(container.querySelector('form.mp-add'));
    expect(h.writes).toHaveLength(0);
    expect(container.querySelector('[role="alert"]').textContent).toMatch(/couldn't find that address/i);
  });

  it('adds from where you are, labeled with the street address', async () => {
    h.coords = { ...MIAMI };
    await renderIt();
    await act(async () => {});
    expect(container.querySelector('.mp-here').textContent).toContain('10 Ocean Dr, Miami Beach');
    await type(container.querySelector('input[name="private-place-name"]'), 'Beach spot');
    await submit(container.querySelector('form.mp-add'));
    expect(h.writes[0].data).toMatchObject({ name: 'Beach spot', lat: MIAMI.lat, lng: MIAMI.lng, address: '10 Ocean Dr, Miami Beach', source: 'gps' });
  });

  it('renames inline, and only the name changes', async () => {
    await renderIt();
    await click(button('Rename Our hotel'));
    await type(container.querySelector('input[name="mp-rename"]'), 'The Hotel');
    await click(button('Save name'));
    expect(h.writes).toHaveLength(1);
    expect(h.writes[0]).toMatchObject({ op: 'update', path: 'users/ann/private_places/pp1' });
    expect(Object.keys(h.writes[0].data).sort()).toEqual(['name', 'updatedAt']);
    expect(h.writes[0].data.name).toBe('The Hotel');
    expect(h.toast.show.mock.calls.at(-1)[0]).toMatch(/Only you see it/);
  });

  it('edits name, description, category, note and the pin in the full form', async () => {
    await renderIt();
    await click(button('Edit Our hotel'));
    const form = container.querySelector('.mp-edit form');
    await type(form.querySelector('input[name="ppf-name"]'), 'The Hotel');
    await type(form.querySelector('textarea[name="ppf-description"]'), 'Pool on the roof');
    await click(form.querySelector('[role="radio"][id$="-nature"]'));
    await type(form.querySelector('textarea[name="ppf-note"]'), 'Room 5');
    await click(button('MOVE PIN'));
    await act(async () => {});
    await click(button('Save changes'));
    expect(h.writes[0]).toMatchObject({
      op: 'update',
      path: 'users/ann/private_places/pp1',
      data: { name: 'The Hotel', description: 'Pool on the roof', kind: 'nature', note: 'Room 5' },
    });
    expect(h.writes[1]).toMatchObject({ op: 'update', path: 'users/ann/private_places/pp1', data: { lat: 25.77, lng: -80.19, address: '10 Ocean Dr, Miami Beach' } });
  });

  it('shows the photo thumbnail on a row', async () => {
    h.places[0].photoURL = 'https://firebasestorage.googleapis.com/v0/b/x/o/p.jpg';
    await renderIt();
    const img = container.querySelector('.mp-row img.mp-thumb');
    expect(img.getAttribute('src')).toBe(h.places[0].photoURL);
    expect(img.getAttribute('alt')).toBe('Photo of Our hotel');
  });

  it('shares live with a friend: sharedWith and the notice in one write', async () => {
    await renderIt();
    await click(button('Share Our hotel with a friend'));
    await click(button('PICK BEA'));
    expect(h.notices).toHaveLength(1);
    expect(h.notices[0]).toMatchObject({ to: 'bea', notice: { type: 'place_share', message: '@ann shared a place with you.' } });
    expect(h.notices[0].notice.place).toMatchObject({ name: 'Our hotel', placeId: 'pp1' });
    expect(h.writes).toEqual([{ op: 'update', path: 'users/ann/private_places/pp1', data: { sharedWith: { union: ['bea'] }, tripSharedWith: { remove: ['bea'] }, updatedAt: 'TS' } }]);
  });

  it('lists who it is shared with and unshares one person or everyone, with the warning', async () => {
    h.places[0].sharedWith = ['bea', 'cy'];
    await renderIt();
    const row = container.querySelector('.mp-row');
    expect(row.querySelector('.mp-shared-with').textContent).toContain('@bea');
    expect(row.querySelector('.mp-shared-with').textContent).toContain('@cy');
    expect(row.textContent).toContain("They'll lose it unless they saved their own copy.");
    await click(button('Unshare with @bea'));
    expect(h.confirm.mock.calls.at(-1)[0].body).toContain("They'll lose it unless they saved their own copy.");
    expect(h.writes.at(-1)).toMatchObject({ op: 'update', path: 'users/ann/private_places/pp1', data: { sharedWith: { remove: ['bea'] } } });
    await click(button('Unshare Our hotel with everyone'));
    expect(h.writes.at(-1)).toMatchObject({ op: 'update', data: { sharedWith: { remove: ['bea', 'cy'] } } });
  });

  it('removes after asking, warns it also unshares, and offers Undo', async () => {
    h.places[0].sharedWith = ['bea'];
    await renderIt();
    await click(button('Remove Our hotel from My Places'));
    const asked = h.confirm.mock.calls.at(-1)[0];
    expect(asked.body.filter(Boolean).join(' ')).toMatch(/also unshared.*lose it unless they saved their own copy/);
    expect(h.writes[0]).toEqual({ op: 'delete', path: 'users/ann/private_places/pp1' });
    expect(h.toast.show.mock.calls.at(-1)[1]).toMatchObject({ actionLabel: 'Undo' });
  });

  it('keeps the place when the removal is cancelled', async () => {
    h.confirm.mockResolvedValueOnce(false);
    await renderIt();
    await click(button('Remove Our hotel from My Places'));
    expect(h.writes).toHaveLength(0);
  });

  it('adds one of your places to a group trip you pick', async () => {
    h.trips = [{ id: 'g1', name: 'Miami crew', regionId: 'miami', memberUids: ['ann', 'bea'], places: [] }];
    await renderIt();
    await click(button('Add Our hotel to a group trip'));
    await act(async () => {});
    await click(button('Miami crew'));
    expect(h.addPrivateGroupStop).toHaveBeenCalledWith(h.trips[0], 'ann', expect.objectContaining({ id: 'pp1' }));
    expect(h.toast.show.mock.calls.at(-1)[0]).toMatch(/don't earn points/);
  });

  it('keeps trip readers right on load, always from its own server read, never from the list here', async () => {
    h.trips = [{ id: 'g1', name: 'Miami crew', memberUids: ['ann', 'bea'], places: [] }];
    await renderIt();
    expect(h.sync).toHaveBeenCalledTimes(1);
    expect(h.sync).toHaveBeenCalledWith('ann');
  });

  it('a failed (offline) trip load never feeds the sync an empty list', async () => {
    h.tripsFail = true;
    h.places[0].sharedWith = ['bea'];
    h.places[0].tripSharedWith = ['bea'];
    await renderIt();
    expect(h.sync.mock.calls).toEqual([['ann']]);
    expect(h.writes).toHaveLength(0);
  });

  it('someone who has it through a trip: Unshare explains and offers taking it off that trip, not an unshare the trip would undo', async () => {
    const stop = { id: 'private:ann:pp1', private: true, ownerUid: 'ann', placeId: 'pp1' };
    h.trips = [{ id: 'g1', name: 'Miami crew', memberUids: ['ann', 'bea'], places: [stop] }];
    h.places[0].sharedWith = ['bea', 'cy'];
    h.places[0].tripSharedWith = ['bea'];
    await renderIt();
    expect(container.querySelector('.mp-shared-with').textContent).toContain('on a group trip with it');
    await click(button("Unshare with @bea: they're on a trip with this place"));
    const asked = h.confirm.mock.calls.at(-1)[0];
    expect(asked.body.join(' ')).toMatch(/take Our hotel off Miami crew/);
    expect(h.writes).toHaveLength(0);
    expect(h.removeGroupStopById).toHaveBeenCalledWith('g1', 'private:ann:pp1');
    expect(h.sync).toHaveBeenCalledWith('ann');
  });

  it('rename, then unshare a trip reader: the stop comes off by id (not the stale object), and success only when it did', async () => {
    const stop = { id: 'private:ann:pp1', private: true, ownerUid: 'ann', placeId: 'pp1', name: 'Our hotel' };
    h.trips = [{ id: 'g1', name: 'Miami crew', memberUids: ['ann', 'bea'], places: [stop] }];
    h.places[0].sharedWith = ['bea'];
    h.places[0].tripSharedWith = ['bea'];
    await renderIt();
    await click(button('Rename Our hotel'));
    await type(container.querySelector('input[name="mp-rename"]'), 'Casa');
    await click(button('Save name'));
    expect(h.refreshStops).toHaveBeenCalled();
    await click(button("Unshare with @bea: they're on a trip with this place"));
    expect(h.removeGroupStopById).toHaveBeenCalledWith('g1', 'private:ann:pp1');
    expect(h.toast.show.mock.calls.at(-1)[0]).toMatch(/^Took Our hotel off Miami crew/);
    // Already gone (say another member took it off): no success toast.
    h.removeGroupStopById.mockResolvedValue(false);
    await click(button("Unshare with @bea: they're on a trip with this place"));
    expect(h.toast.show.mock.calls.at(-1)[0]).toMatch(/wasn't on Miami crew any more/);
  });

  it('Unshare all only ends your direct shares and says trip people keep it', async () => {
    h.places[0].sharedWith = ['bea', 'cy', 'dee'];
    h.places[0].tripSharedWith = ['bea'];
    await renderIt();
    await click(button('Unshare Our hotel with everyone'));
    expect(h.confirm.mock.calls.at(-1)[0].body.join(' ')).toMatch(/keep it until you take it off the trip/);
    expect(h.writes.at(-1).data.sharedWith).toEqual({ remove: ['cy', 'dee'] });
  });

  it('a rename also renames the place on your group trip stops, and says who sees it', async () => {
    h.places[0].sharedWith = ['bea'];
    await renderIt();
    await click(button('Rename Our hotel'));
    await type(container.querySelector('input[name="mp-rename"]'), 'The Hotel');
    await click(button('Save name'));
    expect(h.refreshStops).toHaveBeenCalledWith('ann', expect.objectContaining({ id: 'pp1', name: 'The Hotel' }));
    expect(h.toast.show.mock.calls.at(-1)[0]).toBe('Renamed to The Hotel. Private place. Only you and people you share with see it.');
  });

  it('a saved copy has no Share (only the creator shares) and no group trip', async () => {
    h.places = [{ id: 'sv_bob_bp1', ownerUid: 'ann', name: "Bob's Cafe", ...MIAMI, kind: 'cafe', visits: [], source: 'shared', sharedFrom: { uid: 'bob', name: 'bob', placeId: 'bp1' } }];
    await renderIt();
    expect(button("Share Bob's Cafe with a friend")).toBeUndefined();
    expect(button("Add Bob's Cafe to a group trip")).toBeUndefined();
    expect(button("Rename Bob's Cafe")).toBeDefined();
  });

  it('rings the place the Map opened (?place=)', async () => {
    await renderIt('/my-places?place=pp1');
    expect(container.querySelector('#mp-pp1').className).toContain('is-focused');
  });

  it('adds to the itinerary as a private stop', async () => {
    await renderIt();
    await click(button('Add Our hotel to your itinerary'));
    expect(h.addPlace).toHaveBeenCalledWith('miami', expect.objectContaining({ id: 'private:pp1', name: 'Our hotel', private: true }));
  });

  it('checks in privately when you are there: a visit, 0 points, no check-in doc', async () => {
    h.coords = { ...MIAMI };
    await renderIt();
    await click(button('Check in at Our hotel, privately'));
    expect(h.writes).toHaveLength(1);
    expect(h.writes[0].path).toBe('users/ann/private_places/pp1');
    expect(h.writes[0].data.visits).toHaveLength(1);
    expect(h.writes.some((w) => /checkins/.test(w.path))).toBe(false);
    expect(h.toast.show.mock.calls.at(-1)[0]).toMatch(/don't earn points/);
  });

  it('does not check in from far away', async () => {
    h.coords = { lat: MIAMI.lat + 0.1, lng: MIAMI.lng };
    await renderIt();
    await click(button('Check in at Our hotel, privately'));
    expect(h.writes).toHaveLength(0);
    expect(h.toast.show.mock.calls.at(-1)[0]).toMatch(/away/);
  });

  it('saves your rating', async () => {
    await renderIt();
    const star = container.querySelector('.mp-stars [aria-label="4 stars"]');
    await click(star);
    expect(h.writes[0]).toMatchObject({ op: 'update', data: { myRating: 4 } });
  });
});

describe('Shared with me', () => {
  const BOB = { id: 'bp1', ownerUid: 'bob', name: "Bob's Cafe", address: '2 Bay Rd', ...MIAMI, kind: 'cafe', note: '', description: 'Best flan', photoURL: null, sharedWith: ['ann'] };
  const copyPath = 'users/ann/private_places/sv_bob_bp1';

  it('shows a read-only card with the creator, and saves one copy at the sv_ id', async () => {
    h.shared = [BOB];
    await renderIt();
    const card = container.querySelector('.mp-live');
    expect(card.textContent).toContain("Bob's Cafe");
    expect(card.textContent).toContain('Best flan');
    expect(card.textContent).toContain('Shared by @bob');
    expect(button("Edit Bob's Cafe")).toBeUndefined();
    await click(button("Save Bob's Cafe to My Places"));
    expect(h.writes).toHaveLength(1);
    expect(h.writes[0]).toMatchObject({ op: 'set', path: copyPath, data: { name: "Bob's Cafe", source: 'shared', sharedFrom: { uid: 'bob', name: 'bob', placeId: 'bp1' } } });
  });

  it("never shows a stranger's place (someone who isn't a friend or on a trip with you)", async () => {
    h.shared = [{ ...BOB, id: 'ep1', ownerUid: 'eve', name: 'Eve spot' }];
    await renderIt();
    expect(container.querySelector('.mp-live')).toBeNull();
    expect(container.textContent).not.toContain('Eve spot');
  });

  it("never shows a blocked person's place, even a friend's", async () => {
    h.shared = [BOB];
    h.hidden = new Set(['bob']);
    await renderIt();
    expect(container.querySelector('.mp-live')).toBeNull();
  });

  it('shows a group trip co-member who is not a friend', async () => {
    h.shared = [{ ...BOB, id: 'cp1', ownerUid: 'cy', name: 'Cy place' }];
    h.trips = [{ id: 'g1', name: 'Crew', memberUids: ['ann', 'cy'], places: [] }];
    await renderIt();
    expect(container.querySelector('.mp-live').textContent).toContain('Cy place');
  });

  it('once saved it says Saved, and saving again updates that copy instead of adding one', async () => {
    h.shared = [BOB];
    h.places.push({ id: 'sv_bob_bp1', ownerUid: 'ann', name: "Bob's Cafe", ...MIAMI, kind: 'cafe', visits: [], myRating: 3, sharedFrom: { uid: 'bob', name: 'bob', placeId: 'bp1' } });
    h.docs[copyPath] = { name: "Bob's Cafe" };
    await renderIt();
    const card = container.querySelector('.mp-live');
    expect(card.textContent).toContain('Saved in My Places');
    await click(button("Update your copy of Bob's Cafe"));
    expect(h.writes).toHaveLength(1);
    expect(h.writes[0]).toMatchObject({ op: 'update', path: copyPath });
    expect(h.writes.some((w) => w.op === 'set')).toBe(false);
  });

  it('checks in on your own copy (made first), never on the creator doc', async () => {
    h.shared = [BOB];
    h.coords = { ...MIAMI };
    await renderIt();
    await click(button("Check in at Bob's Cafe, privately"));
    expect(h.writes.map((w) => [w.op, w.path])).toEqual([
      ['set', copyPath],
      ['update', copyPath],
    ]);
    expect(h.writes[1].data.visits).toHaveLength(1);
    expect(h.writes.some((w) => w.path.startsWith('users/bob') || /checkins/.test(w.path))).toBe(false);
    expect(h.toast.show.mock.calls.at(-1)[0]).toMatch(/don't earn points/);
  });

  it('rates on your copy', async () => {
    h.shared = [BOB];
    h.places.push({ id: 'sv_bob_bp1', ownerUid: 'ann', name: "Bob's Cafe", ...MIAMI, kind: 'cafe', visits: [], myRating: null, sharedFrom: { uid: 'bob', name: 'bob', placeId: 'bp1' } });
    await renderIt();
    await click(container.querySelector('.mp-live [aria-label="4 stars"]'));
    expect(h.writes).toEqual([{ op: 'update', path: copyPath, data: { myRating: 4, updatedAt: 'TS' } }]);
  });
});
