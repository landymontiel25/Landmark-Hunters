// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const writes = [];
const deletes = [];
vi.mock('firebase/firestore', () => ({
  collection: (...p) => p.slice(1).join('/'),
  doc: (...p) => p.slice(1).join('/'),
  // One other traveler already sharing, so the card draws its map.
  onSnapshot: (_q, next) => {
    next({ docs: [{ data: () => ({ uid: 'pal', name: 'Pal', lat: 25.78, lng: -80.2, mode: 'timed', expiresAt: Date.now() + 3600000 }) }] });
    return () => {};
  },
  serverTimestamp: () => 'TS',
  setDoc: async (ref, data) => writes.push({ ref, data }),
  deleteDoc: async (ref) => deletes.push(ref),
}));
vi.mock('../lib/firebase', () => ({ db: {} }));
vi.mock('../lib/GeoContext', () => ({ useGeo: () => ({ coords: { lat: 25.77, lng: -80.19, accuracy: 8 }, error: null }) }));
vi.mock('../lib/ToastContext', () => ({ useToast: () => ({ show: () => {} }) }));
const tileProps = [];
vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }) => children,
  TileLayer: (p) => (tileProps.push(p), null),
  AttributionControl: () => null,
  Marker: () => null,
  Tooltip: () => null,
  useMap: () => ({ fitBounds: () => {}, setView: () => {} }),
}));

import LiveLocationCard from './LiveLocationCard';
import { setThemePref } from '../lib/useTheme';

let container;
let root;
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
  localStorage.clear();
  writes.length = 0;
  deletes.length = 0;
  tileProps.length = 0;
});

const button = (text) => [...document.querySelectorAll('button')].find((b) => b.textContent.includes(text));

describe('LiveLocationCard', () => {
  it('shares for the chosen time and stops on request', async () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => root.render(<LiveLocationCard tripId="trip1" uid="me" myName="Landy" />));

    await act(async () => button('Share live location').click());
    expect(document.body.textContent).toContain('15 minutes');
    expect(document.body.textContent).toContain('8 hours');
    await act(async () => button('1 hour').click());

    expect(writes.at(-1).ref).toBe('group_trips/trip1/live_locations/me');
    expect(writes.at(-1).data).toMatchObject({ uid: 'me', name: 'Landy', lat: 25.77, lng: -80.19, mode: 'timed' });
    expect(writes.at(-1).data.expiresAt - Date.now()).toBeGreaterThan(59 * 60 * 1000);
    expect(container.textContent).toContain("You're sharing your live location until");
    expect(tileProps.at(-1)?.attribution).toMatch(/OpenStreetMap.*CARTO/);

    await act(async () => button('Stop sharing').click());
    expect(deletes).toEqual(['group_trips/trip1/live_locations/me']);
    expect(container.textContent).toContain('Share live location');
  });

  it('draws light map tiles in light mode and dark ones in dark mode, live', async () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => setThemePref('light'));
    await act(async () => root.render(<LiveLocationCard tripId="trip1" uid="me" myName="Landy" />));
    expect(tileProps.at(-1).url).toBe('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png');

    act(() => setThemePref('dark'));
    expect(tileProps.at(-1).url).toBe('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png');
  });
});
