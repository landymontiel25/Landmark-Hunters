// @vitest-environment jsdom
// My Places: the list, add by address (nothing saved when the address isn't
// found), add from GPS, edit, delete, add to the itinerary as a private
// stop, the private check-in (0 points) and your own rating.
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
}));
vi.mock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'ann' } }) }));
vi.mock('../lib/GeoContext', () => ({ useGeo: () => ({ coords: h.coords, refresh: () => {}, refreshing: false, error: null }) }));
vi.mock('../lib/TripContext', () => ({ useTrip: () => ({ addPlace: h.addPlace }) }));
vi.mock('../lib/ToastContext', () => ({ useToast: () => h.toast }));
vi.mock('../lib/UnitsContext', () => ({ useUnits: () => ({ units: 'metric' }), formatDistance: (m) => `${Math.round(m)} m` }));
vi.mock('../lib/geocode', () => ({ streetAddress: async () => '10 Ocean Dr, Miami Beach', geocodeLocation: (...a) => h.geocode(...a) }));
vi.mock('../lib/usePrivatePlaces', () => ({ usePrivatePlaces: () => ({ uid: 'ann', places: h.places, ready: true, error: null }) }));
vi.mock('../lib/firebase', () => ({ db: {}, auth: { currentUser: { uid: 'ann' } } }));
vi.mock('../lib/notifications', () => ({ sendInvite: vi.fn() }));
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...path) => ({ path: path.join('/') }),
  collection: (_db, ...path) => ({ path: path.join('/') }),
  serverTimestamp: () => 'TS',
  setDoc: async (ref, data) => h.writes.push({ op: 'set', path: ref.path, data }),
  updateDoc: async (ref, data) => h.writes.push({ op: 'update', path: ref.path, data }),
  deleteDoc: async (ref) => h.writes.push({ op: 'delete', path: ref.path }),
  getDoc: async () => ({ exists: () => false }),
  onSnapshot: () => () => {},
}));
vi.mock('../components/DirectionsButton', () => ({ default: ({ children }) => <button type="button">{children}</button> }));
vi.mock('../components/SwipeableRow', () => ({ default: ({ children }) => <div>{children}</div> }));
vi.mock('../components/AddMemberSheet', () => ({ default: () => null }));
vi.mock('../components/ConfirmSheet', () => ({ useConfirm: () => ({ confirm: h.confirm, node: null }) }));

let container;
let root;
beforeEach(() => {
  h.places = [{ id: 'pp1', ownerUid: 'ann', name: 'Our hotel', address: '1 Main St, Miami', ...MIAMI, kind: 'hotel', note: 'Room 4', myRating: null, visits: [], source: 'address' }];
  h.coords = null;
  h.writes = [];
  h.toast.show.mockClear();
  h.addPlace.mockClear();
  h.confirm.mockClear();
  h.geocode.mockReset();
});
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
});
async function renderIt() {
  const { default: MyPlaces } = await import('./MyPlaces.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <MemoryRouter>
        <MyPlaces />
      </MemoryRouter>
    )
  );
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

  it('edits the name and note', async () => {
    await renderIt();
    await click(button('Edit Our hotel'));
    const name = container.querySelector('.mp-edit input');
    await type(name, 'The Hotel');
    await click(button('Save changes'));
    expect(h.writes[0]).toMatchObject({ op: 'update', path: 'users/ann/private_places/pp1', data: { name: 'The Hotel', kind: 'hotel', note: 'Room 4' } });
  });

  it('deletes after asking', async () => {
    await renderIt();
    await click(button('Delete Our hotel'));
    expect(h.confirm).toHaveBeenCalled();
    expect(h.writes[0]).toEqual({ op: 'delete', path: 'users/ann/private_places/pp1' });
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
