// @vitest-environment jsdom
// PrivatePlaceForm: create at the pin the Map handed over (source 'pin'),
// nothing saved until a pin is placed, the "Updated your existing place"
// dedupe, the photo uploaded onto the new place, and edit mode (words in
// one write, a moved pin with movePrivatePlace, no write for an unmoved one).
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const MIAMI = { lat: 25.7617, lng: -80.1918 };
const h = vi.hoisted(() => ({
  writes: [],
  toast: { show: vi.fn(() => 0), dismiss: () => {} },
  coords: null,
  photo: null,
  upload: vi.fn(async () => ({ photoURL: 'u', photoPath: 'p' })),
}));
vi.mock('../lib/GeoContext', () => ({ useGeo: () => ({ coords: h.coords, refresh: () => {}, refreshing: false }) }));
vi.mock('../lib/ToastContext', () => ({ useToast: () => h.toast }));
vi.mock('../lib/geocode', () => ({ streetAddress: async () => '' }));
vi.mock('./LocationAutocomplete', () => ({
  default: ({ value, onChange, onSelect, placeholder }) => (
    <div>
      <input name="ppf-address" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      <button type="button" onClick={() => onSelect({ primary: 'Cafe Luna', secondary: '5 Bay Rd, Miami', lat: 25.8, lng: -80.2 })}>PICK SEARCH RESULT</button>
    </div>
  ),
}));
vi.mock('../lib/imageUtils', () => ({ pickPhoto: async () => h.photo }));
vi.mock('../lib/firebase', () => ({ db: {} }));
vi.mock('../lib/notifications', () => ({ sendInvite: vi.fn() }));
vi.mock('../lib/privatePlaces', async (orig) => ({ ...(await orig()), uploadPrivatePlacePhoto: (...a) => h.upload(...a) }));
vi.mock('./PrivatePinMap', () => ({
  default: ({ onMove }) => (
    <button type="button" onClick={() => onMove({ lat: 25.77, lng: -80.19 })}>
      MOVE PIN
    </button>
  ),
}));
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...path) => ({ path: path.join('/') }),
  collection: (_db, ...path) => ({ path: path.join('/') }),
  getDocs: async () => ({ docs: [] }),
  serverTimestamp: () => 'TS',
  arrayUnion: (...v) => ({ union: v }),
  setDoc: async (ref, data) => h.writes.push({ op: 'set', path: ref.path, data }),
  updateDoc: async (ref, data) => h.writes.push({ op: 'update', path: ref.path, data }),
}));

const arrayUnionOf = (v) => ({ union: v });
let container;
let root;
beforeEach(() => {
  h.writes = [];
  h.coords = null;
  h.photo = null;
  h.upload.mockClear();
  h.toast.show.mockClear();
  globalThis.URL.createObjectURL = () => 'blob:preview';
  globalThis.URL.revokeObjectURL = () => {};
});
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
});
async function renderForm(props) {
  const { default: PrivatePlaceForm } = await import('./PrivatePlaceForm.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(<PrivatePlaceForm uid="ann" {...props} />));
  await act(async () => {});
}
const button = (label) => [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === label || b.getAttribute('aria-label') === label);
const click = (el) => act(async () => el.click());
async function type(el, value) {
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
  await act(async () => el.dispatchEvent(new Event('input', { bubbles: true })));
}
const field = (name) => container.querySelector(`[name="${name}"]`);

describe('PrivatePlaceForm', () => {
  it('creates at the pin from the Map: source pin, your name, description, category and note', async () => {
    const onSaved = vi.fn();
    await renderForm({ mode: 'create', initialPin: MIAMI, existing: [], onSaved });
    await type(field('ppf-name'), 'Secret beach');
    await type(field('ppf-description'), 'Past the dunes');
    await click(container.querySelector('[role="radio"][id$="-nature"]'));
    await type(field('ppf-note'), 'Bring water');
    await click(button('Save to My Places'));
    expect(h.writes).toHaveLength(1);
    const w = h.writes[0];
    expect(w.op).toBe('set');
    expect(w.path).toMatch(/^users\/ann\/private_places\/pp_/);
    expect(w.data).toMatchObject({ name: 'Secret beach', description: 'Past the dunes', kind: 'nature', note: 'Bring water', source: 'pin', ...MIAMI });
    expect(h.toast.show.mock.calls.at(-1)[0]).toBe('Saved Secret beach to My Places. Only you can see it.');
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ name: 'Secret beach', updated: false }));
  });

  it('saves nothing until you place the pin when the Map gave none', async () => {
    await renderForm({ mode: 'create', existing: [] });
    await type(field('ppf-name'), 'Secret beach');
    expect(button('Save to My Places').disabled).toBe(true);
    expect(container.textContent).toContain('No pin yet');
    await click(button('MOVE PIN'));
    expect(button('Save to My Places').disabled).toBe(false);
    await click(button('Save to My Places'));
    expect(h.writes[0].data).toMatchObject({ lat: 25.77, lng: -80.19, source: 'pin' });
  });

  it('searches a name or address like the old Add a landmark and fills name, address and pin', async () => {
    await renderForm({ mode: 'create', existing: [] });
    expect(field('ppf-address').placeholder).toBe('Search a name or address');
    await type(field('ppf-address'), 'Cafe Luna');
    await click(button('PICK SEARCH RESULT'));
    expect(field('ppf-name').value).toBe('Cafe Luna');
    await click(button('Save to My Places'));
    expect(h.writes[0].data).toMatchObject({ name: 'Cafe Luna', lat: 25.8, lng: -80.2, address: '5 Bay Rd, Miami', source: 'pin' });
  });

  it('updates the place you already have there and says so', async () => {
    const onSaved = vi.fn();
    const existing = [{ id: 'pp1', ownerUid: 'ann', name: 'Cafe Luna', ...MIAMI, kind: 'cafe' }];
    await renderForm({ mode: 'create', initialPin: MIAMI, existing, onSaved });
    await type(field('ppf-name'), 'Cafe Luna');
    await click(button('Save to My Places'));
    expect(h.writes).toHaveLength(1);
    expect(h.writes[0]).toMatchObject({ op: 'update', path: 'users/ann/private_places/pp1' });
    expect(h.toast.show.mock.calls.at(-1)[0]).toMatch(/^Updated your existing place/);
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ id: 'pp1', updated: true }));
  });

  it('uploads the photo onto the new place', async () => {
    h.photo = new File(['x'], 'a.jpg', { type: 'image/jpeg' });
    await renderForm({ mode: 'create', initialPin: MIAMI, existing: [] });
    await type(field('ppf-name'), 'Secret beach');
    await click(button('Add a photo'));
    expect(container.querySelector('.ppf-photo img').getAttribute('src')).toBe('blob:preview');
    await click(button('Save to My Places'));
    const id = h.writes[0].path.split('/').pop();
    expect(h.upload).toHaveBeenCalledWith('ann', { id, photoPath: null }, h.photo);
  });

  it('edits the words in one write and leaves an unmoved pin alone', async () => {
    const place = { id: 'pp1', ownerUid: 'ann', name: 'Our hotel', ...MIAMI, kind: 'hotel', note: 'Room 4', description: '', address: '1 Main St' };
    await renderForm({ mode: 'edit', place });
    expect(field('ppf-name').value).toBe('Our hotel');
    await type(field('ppf-name'), 'The hotel');
    await click(container.querySelector('[role="radio"][id$="-bar"]'));
    await click(button('Save changes'));
    expect(h.writes).toEqual([
      { op: 'update', path: 'users/ann/private_places/pp1', data: { name: 'The hotel', kind: 'bar', note: 'Room 4', description: '', updatedAt: 'TS' } },
    ]);
  });

  it('moves the pin on edit', async () => {
    const place = { id: 'pp1', ownerUid: 'ann', name: 'Our hotel', ...MIAMI, kind: 'hotel', note: '', description: '', address: '1 Main St' };
    await renderForm({ mode: 'edit', place });
    await click(button('MOVE PIN'));
    await click(button('Save changes'));
    expect(h.writes[1]).toEqual({ op: 'update', path: 'users/ann/private_places/pp1', data: { lat: 25.77, lng: -80.19, address: '', updatedAt: 'TS' } });
  });

  it('editing a saved copy records what you changed (localEdits), so Update my copy leaves it', async () => {
    const place = { id: 'sv_bob_pp1', ownerUid: 'ann', name: 'Bob cafe', ...MIAMI, kind: 'cafe', note: '', description: 'theirs', address: '', source: 'shared', sharedFrom: { uid: 'bob', name: 'bob', placeId: 'pp1' } };
    await renderForm({ mode: 'edit', place });
    await type(field('ppf-description'), 'mine');
    await click(button('MOVE PIN'));
    await click(button('Save changes'));
    expect(h.writes[0].data.localEdits).toEqual(arrayUnionOf(['description', 'pin']));
  });

  it('editing your own place records no localEdits', async () => {
    const place = { id: 'pp1', ownerUid: 'ann', name: 'Our hotel', ...MIAMI, kind: 'hotel', note: '', description: '', address: '' };
    await renderForm({ mode: 'edit', place });
    await type(field('ppf-description'), 'x');
    await click(button('Save changes'));
    expect(h.writes[0].data).not.toHaveProperty('localEdits');
  });

  it('on a copy, a new photo counts as your edit only after it uploads', async () => {
    const place = { id: 'sv_bob_pp1', ownerUid: 'ann', name: 'Bob cafe', ...MIAMI, kind: 'cafe', note: '', description: '', address: '', source: 'shared', sharedFrom: { uid: 'bob', name: 'bob', placeId: 'pp1' } };
    h.photo = new File(['x'], 'a.jpg', { type: 'image/jpeg' });
    h.upload.mockRejectedValueOnce(new Error('offline'));
    await renderForm({ mode: 'edit', place });
    await click(button('Add a photo'));
    await click(button('Save changes'));
    expect(h.writes.some((w) => w.data.localEdits)).toBe(false);
    h.writes = [];
    await click(button('Save changes'));
    expect(h.writes.at(-1).data.localEdits).toEqual(arrayUnionOf(['photo']));
  });
});
