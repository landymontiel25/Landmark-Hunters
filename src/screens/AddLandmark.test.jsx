// @vitest-environment jsdom
// Add a landmark (2027-01-01) saves a PRIVATE place to My Places at the
// spot the Map handed over: never a public custom landmark, no points, no
// check-in. Then My Places, on that place. Signed out, it asks to sign in.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const MIAMI = { lat: 25.7617, lng: -80.1918 };
const h = vi.hoisted(() => ({
  user: { uid: 'ann' },
  writes: [],
  addCustomLandmark: vi.fn(),
  toast: { show: vi.fn(() => 0), dismiss: () => {} },
}));
vi.mock('../lib/AuthContext', () => ({ useAuth: () => ({ user: h.user }) }));
vi.mock('../lib/usePrivatePlaces', () => ({ usePrivatePlaces: () => ({ uid: h.user?.uid || null, places: [], ready: true, error: null }) }));
vi.mock('../lib/GeoContext', () => ({ useGeo: () => ({ coords: null, refresh: () => {}, refreshing: false }) }));
vi.mock('../lib/ToastContext', () => ({ useToast: () => h.toast }));
vi.mock('../lib/customLandmarks', () => ({ addCustomLandmark: (...a) => h.addCustomLandmark(...a) }));
vi.mock('../lib/geocode', () => ({ streetAddress: async () => '', geocodeLocation: async () => null }));
vi.mock('../lib/imageUtils', () => ({ pickPhoto: async () => null }));
vi.mock('../lib/firebase', () => ({ db: {} }));
vi.mock('../lib/notifications', () => ({ sendInvite: vi.fn() }));
vi.mock('../components/PrivatePinMap', () => ({ default: () => <div>MAP</div> }));
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...path) => ({ path: path.join('/') }),
  collection: (_db, ...path) => ({ path: path.join('/') }),
  getDocs: async () => ({ docs: [] }),
  serverTimestamp: () => 'TS',
  setDoc: async (ref, data) => h.writes.push({ op: 'set', path: ref.path, data }),
  updateDoc: async (ref, data) => h.writes.push({ op: 'update', path: ref.path, data }),
  addDoc: async (ref, data) => h.writes.push({ op: 'add', path: ref.path, data }),
}));

function MyPlacesStub() {
  const loc = useLocation();
  return <p id="landed">MY PLACES {loc.state?.focusId}</p>;
}

let container;
let root;
beforeEach(() => {
  h.user = { uid: 'ann' };
  h.writes = [];
  h.addCustomLandmark.mockClear();
  h.toast.show.mockClear();
});
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
});
async function renderIt(state) {
  const { default: AddLandmark } = await import('./AddLandmark.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={[{ pathname: '/add-landmark', state }]}>
        <Routes>
          <Route path="/add-landmark" element={<AddLandmark />} />
          <Route path="/my-places" element={<MyPlacesStub />} />
        </Routes>
      </MemoryRouter>
    )
  );
  await act(async () => {});
}
async function type(el, value) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value);
  await act(async () => el.dispatchEvent(new Event('input', { bubbles: true })));
}
const button = (label) => [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === label);

describe('Add a landmark', () => {
  it('says it is private and earns no points', async () => {
    await renderIt(MIAMI);
    expect(container.querySelector('h1').textContent).toBe('Add a landmark');
    expect(container.textContent).toContain('Only you can see it unless you share it');
    expect(container.textContent).toContain("doesn't earn points");
  });

  it('saves a private place at the Map pin, never a public landmark, then opens My Places on it', async () => {
    await renderIt(MIAMI);
    await type(container.querySelector('input[name="ppf-name"]'), 'Our spot');
    await act(async () => button('Save to My Places').click());
    expect(h.addCustomLandmark).not.toHaveBeenCalled();
    expect(h.writes).toHaveLength(1);
    expect(h.writes[0].path).toMatch(/^users\/ann\/private_places\/pp_/);
    expect(h.writes[0].data).toMatchObject({ name: 'Our spot', source: 'pin', ...MIAMI });
    expect(h.writes.some((w) => /custom_landmarks|checkins/.test(w.path))).toBe(false);
    const id = h.writes[0].path.split('/').pop();
    expect(container.querySelector('#landed').textContent).toBe(`MY PLACES ${id}`);
    expect(h.toast.show.mock.calls.at(-1)[0]).toMatch(/Saved Our spot to My Places/);
  });

  it('asks a signed-out visitor to sign in instead of crashing', async () => {
    h.user = null;
    await renderIt(MIAMI);
    expect(container.textContent).toContain('Sign in');
    expect(container.querySelector('form')).toBeNull();
  });
});
