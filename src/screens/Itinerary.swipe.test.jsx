// @vitest-environment jsdom
// Swipe actions on the Itinerary tab (owner, 2026-12-15): swipe a trip card
// in My Itineraries to delete it, or a stop to take it off the trip. Both
// go through the same confirm as their buttons, and delete keeps its Undo.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { swipe, setReducedMotion } from '../components/swipeTestUtils';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
Element.prototype.scrollIntoView = Element.prototype.scrollIntoView || (() => {});

const h = vi.hoisted(() => {
  const user = { uid: 'me' };
  return {
    auth: { user, firebaseEnabled: true, loading: false },
    favorites: { favorites: [], ready: true, signedIn: true },
    toast: { show: (_msg, opts) => ((h.lastToast = { msg: _msg, ...opts }), 0), dismiss: () => {} },
    lastToast: null,
    geo: { coords: null, refresh: () => {}, refreshing: false },
    checkIn: { user, firebaseEnabled: true, claimedMap: {}, checkingIn: null, checkIn: () => {} },
    friends: { myUsername: 'me', myProfile: null },
    photos: { myPhotos: {} },
    ratings: { ratings: {}, myReviews: {}, reload: () => Promise.resolve() },
    units: { units: 'imperial' },
  };
});
vi.mock('../lib/AuthContext', () => ({ useAuth: () => h.auth }));
vi.mock('../lib/FavoritesContext', () => ({ useFavorites: () => h.favorites }));
vi.mock('../lib/ToastContext', async (orig) => ({ ...(await orig()), useToast: () => h.toast }));
vi.mock('../lib/GeoContext', () => ({ useGeo: () => h.geo }));
vi.mock('../lib/useCheckIn', () => ({ useCheckIn: () => h.checkIn }));
vi.mock('../lib/FriendsContext', () => ({ useFriends: () => h.friends }));
vi.mock('../lib/MyPhotosContext', () => ({ useMyPhotos: () => h.photos }));
vi.mock('../lib/RatingsContext', () => ({ useRatings: () => h.ratings }));
vi.mock('../lib/UnitsContext', () => ({ useUnits: () => h.units, formatDistance: () => '' }));
vi.mock('../lib/groupTrips', () => ({ listMyGroupTrips: async () => [], listMyGroupInvites: async () => [], acceptGroupInvite: vi.fn(), declineGroupInvite: vi.fn(), createGroupTrip: vi.fn(), MAX_GROUP_MEMBERS: 25 }));
vi.mock('../lib/customLandmarks', () => ({ getCustomLandmarks: async () => [] }));
vi.mock('../components/StopCard', () => ({ default: ({ stop }) => <div className="card it-stop stub-stop">{stop.name}</div> }));
vi.mock('../lib/routing', async (orig) => ({
  ...(await orig()),
  enhanceRouteWithDrivingTimes: (_o, route) => Promise.resolve(route),
  routeFor: async () => ({ points: [], steps: [] }),
}));
vi.mock('react-leaflet', () => {
  const Stub = ({ children }) => <div>{children}</div>;
  return { MapContainer: Stub, TileLayer: Stub, Marker: Stub, Popup: Stub, Polyline: () => null, CircleMarker: Stub, useMap: () => ({ invalidateSize() {}, setView() {}, fitBounds() {} }) };
});

const IDS = ['the-hirsch-goldener-hirsch', 'riverhorse-on-main', 'historic-main-street-park-city', 'mcpolin-farm'];

let container;
let root;
beforeEach(() => setReducedMotion(false));
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  localStorage.clear();
  h.lastToast = null;
});

async function render(open = null) {
  localStorage.setItem('landmarkhunters.trip.v1', JSON.stringify({ byRegion: { 'park-city': IDS }, itineraryNames: { 'park-city': 'Park City weekend' } }));
  if (open) localStorage.setItem('lh.draft.v1.itinerary.openRegion', JSON.stringify({ v: open, t: Date.now() }));
  const { default: Itinerary } = await import('./Itinerary.jsx');
  const { TripProvider } = await import('../lib/TripContext');
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () =>
    (root = createRoot(container)).render(
      <MemoryRouter initialEntries={['/itinerary']}>
        <TripProvider>
          <Itinerary />
        </TripProvider>
      </MemoryRouter>
    )
  );
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
  return container;
}
const $$ = (sel) => [...container.querySelectorAll(sel)];
const saved = () => JSON.parse(localStorage.getItem('landmarkhunters.trip.v1'));
const modalButton = (text) => $$('.modal-card button').find((b) => b.textContent.trim() === text);
async function swipeLeft(el) {
  vi.useFakeTimers();
  try {
    await swipe(el, { dx: -240 });
  } finally {
    vi.useRealTimers();
  }
}

describe('Itinerary swipe actions', () => {
  it('swipe a trip card: the Delete confirm, then gone with Undo, and the list stays put', async () => {
    await render();
    const card = $$('.itin-city-card').find((c) => c.textContent.includes('Park City weekend'));
    await swipeLeft(card.querySelector('h3'));
    // The swipe didn't open the trip.
    expect($$('.route-step')).toHaveLength(0);
    expect(container.querySelector('.modal-card h3').textContent).toContain('Delete this itinerary?');
    expect(container.querySelector('.modal-card').textContent).toContain('Park City weekend and its 4 stops will be removed.');

    await act(async () => modalButton('Keep it').click());
    expect(saved().byRegion['park-city']).toEqual(IDS);

    await swipeLeft($$('.itin-city-card')[0].querySelector('h3'));
    await act(async () => modalButton('Delete').click());
    expect(saved().byRegion['park-city']).toBeUndefined();
    expect(h.lastToast.msg).toBe('Deleted Park City weekend.');
    expect($$('.itin-city-card')).toHaveLength(0);

    await act(async () => h.lastToast.onAction());
    expect(saved().byRegion['park-city']).toEqual(IDS);
    // Back in the list, not opened.
    expect($$('.itin-city-card').map((c) => c.querySelector('h3').textContent)).toEqual(['Park City weekend']);
    expect($$('.route-step')).toHaveLength(0);
  }, 60000);

  it('a tap on a trip card still opens it', async () => {
    await render();
    await act(async () => $$('.itin-city-card')[0].click());
    expect($$('.route-step .stub-stop')).toHaveLength(4);
  }, 60000);

  it('swipe a stop: the Remove confirm, then it comes off this trip', async () => {
    await render('park-city');
    const step = $$('.route-step').find((s) => s.textContent.includes('McPolin Farm'));
    await swipeLeft(step.querySelector('.stub-stop'));
    expect(container.querySelector('.modal-card h3').textContent).toContain('Remove this stop?');
    expect(container.querySelector('.modal-card').textContent).toContain('McPolin Farm');
    await act(async () => modalButton('Remove').click());
    expect(saved().byRegion['park-city']).not.toContain('mcpolin-farm');
    expect($$('.route-step .stub-stop').map((s) => s.textContent)).not.toContain('McPolin Farm');
  }, 60000);

  it('the Delete Itinerary button inside a trip still uses the same confirm', async () => {
    await render('park-city');
    await act(async () => $$('button').find((b) => b.textContent.includes('Delete Itinerary')).click());
    expect(container.querySelector('.modal-card').textContent).toContain('Park City weekend and its 4 stops will be removed.');
    await act(async () => modalButton('Delete').click());
    expect(saved().byRegion['park-city']).toBeUndefined();
  }, 60000);
});
