// @vitest-environment jsdom
// Item 7: the Itinerary tab's "Search your trips" field remembers recent
// searches; focused and empty it shows them, and tapping one runs it.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  fav: {
    favorites: [
      { region: 'miami', id: 'vizcaya', name: 'Vizcaya', lat: 25.7, lng: -80.2, note: 'Go at sunset', savedAt: 2 },
      { region: 'rome', id: 'pizzeria-x', name: 'Pizzeria X', lat: 41.9, lng: 12.5, note: 'Great pizza', savedAt: 3 },
    ],
    ready: true,
    signedIn: true,
    add: async () => {},
    remove: async () => {},
    setNote: async () => {},
  },
  user: { uid: 'me' },
  geo: { coords: null },
  checkIn: null,
  friends: { myUsername: 'me' },
  photos: { myPhotos: {} },
  ratings: { ratings: {} },
  units: { units: 'imperial' },
  toast: { show: () => 0, dismiss: () => {} },
}));
h.checkIn = { user: h.user, firebaseEnabled: true, claimedMap: {}, checkingIn: false, checkIn: () => {} };
const auth = { user: h.user, loading: false };
vi.mock('../lib/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../lib/FavoritesContext', () => ({ useFavorites: () => h.fav }));
vi.mock('../lib/ToastContext', async (orig) => ({ ...(await orig()), useToast: () => h.toast }));
vi.mock('../lib/GeoContext', () => ({ useGeo: () => h.geo }));
vi.mock('../lib/useCheckIn', () => ({ useCheckIn: () => h.checkIn }));
vi.mock('../lib/FriendsContext', () => ({ useFriends: () => h.friends }));
vi.mock('../lib/MyPhotosContext', () => ({ useMyPhotos: () => h.photos }));
vi.mock('../lib/RatingsContext', () => ({ useRatings: () => h.ratings }));
vi.mock('../lib/UnitsContext', () => ({ useUnits: () => h.units, formatDistance: () => '' }));
vi.mock('../lib/groupTrips', () => ({ listMyGroupTrips: async () => [], listMyGroupInvites: async () => [], acceptGroupInvite: vi.fn(), declineGroupInvite: vi.fn(), createGroupTrip: vi.fn(), MAX_GROUP_MEMBERS: 25 }));
vi.mock('../lib/customLandmarks', () => ({ getCustomLandmarks: async () => [] }));
vi.mock('react-leaflet', () => {
  const Stub = ({ children }) => <div>{children}</div>;
  return { MapContainer: Stub, TileLayer: Stub, Marker: Stub, Popup: Stub, Polyline: Stub, CircleMarker: Stub, useMap: () => ({}) };
});

let container;
afterEach(() => {
  container?.remove();
  localStorage.clear();
});

async function render(entry = '/itinerary') {
  const { default: Itinerary } = await import('./Itinerary.jsx');
  const { TripProvider } = await import('../lib/TripContext');
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () =>
    createRoot(container).render(
      <MemoryRouter initialEntries={[entry]}>
        <TripProvider>
          <Itinerary />
        </TripProvider>
      </MemoryRouter>
    )
  );
  return container;
}
const input = () => container.querySelector('input.itin-search');
const panel = () => container.querySelector('.recent-searches');
const cards = () => [...container.querySelectorAll('.itin-city-card h3')].map((h) => h.textContent);
const KEY = 'lh.recent.v1.itineraries.me';
async function type(value) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    set.call(input(), value);
    input().dispatchEvent(new Event('input', { bubbles: true }));
  });
}
function seedTrips() {
  localStorage.setItem('landmarkhunters.trip.v1', JSON.stringify({ itineraryNames: { miami: 'Miami weekend', paris: 'Paris week' } }));
}

describe('Itinerary search: recent searches', () => {
  it('focused and empty shows recents; typing hides them; tapping one runs it', async () => {
    seedTrips();
    localStorage.setItem(KEY, JSON.stringify(['paris']));
    const el = await render();
    expect(cards()).toEqual(expect.arrayContaining(['Miami weekend', 'Paris week']));
    expect(panel()).toBeNull();
    await act(async () => input().focus());
    expect(panel()).not.toBeNull();
    expect([...el.querySelectorAll('.recent-searches-term')].map((b) => b.textContent)).toEqual(['paris']);
    await type('mia');
    expect(panel()).toBeNull();
    await type('');
    await act(async () => el.querySelector('.recent-searches-term').click());
    expect(input().value).toBe('paris');
    expect(cards()).toEqual(['Paris week']);
    expect(panel()).toBeNull();
  });

  it('remembers on Enter and when a result is opened, not per keystroke', async () => {
    seedTrips();
    const el = await render();
    await act(async () => input().focus());
    await type('par');
    expect(localStorage.getItem(KEY)).toBeNull();
    await act(async () => input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    expect(JSON.parse(localStorage.getItem(KEY))).toEqual(['par']);
    await type('miami');
    await act(async () => [...el.querySelectorAll('.itin-city-card')].find((b) => b.textContent.includes('Miami weekend')).click());
    expect(JSON.parse(localStorage.getItem(KEY))).toEqual(['miami', 'par']);
  });

  it('Clear removes every recent', async () => {
    seedTrips();
    localStorage.setItem(KEY, JSON.stringify(['paris', 'miami']));
    const el = await render();
    await act(async () => input().focus());
    await act(async () => el.querySelector('.recent-searches-clear').click());
    expect(panel()).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();
  });
});
