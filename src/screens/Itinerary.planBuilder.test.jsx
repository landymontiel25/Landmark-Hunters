// @vitest-environment jsdom
// Owner, 2026-12-06: the Itinerary tab builds trips with one + in its header
// (the four-screen planner). "Plan a trip with Mapr" and "Create New Trip"
// are gone. Starting the built trip saves it and opens the Map with
// directions. The coach rings the + (arrows and a label) on 'plus' only.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act, useEffect } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  fav: { favorites: [], ready: true, signedIn: true, add: async () => {}, remove: async () => {}, setNote: async () => {} },
  user: { uid: 'me' },
  geo: { coords: null },
  checkIn: null,
  friends: { myUsername: 'me' },
  photos: { myPhotos: {} },
  ratings: { ratings: {} },
  units: { units: 'imperial' },
  toast: { show: () => 0, dismiss: () => {} },
  groupsFail: false,
  loc: null,
  builderProps: null,
  save: null,
}));
h.checkIn = { user: h.user, firebaseEnabled: true, claimedMap: {}, checkingIn: false, checkIn: () => {} };
h.save = vi.fn(() => 'miami');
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
vi.mock('../lib/groupTrips', () => ({
  listMyGroupTrips: async () => {
    if (h.groupsFail) throw new Error('offline');
    return [];
  },
  listMyGroupInvites: async () => [],
  acceptGroupInvite: vi.fn(),
  declineGroupInvite: vi.fn(),
  createGroupTrip: vi.fn(),
  MAX_GROUP_MEMBERS: 25,
}));
vi.mock('../lib/customLandmarks', () => ({ getCustomLandmarks: async () => [] }));
vi.mock('react-leaflet', () => {
  const Stub = ({ children }) => <div>{children}</div>;
  return { MapContainer: Stub, TileLayer: Stub, Marker: Stub, Popup: Stub, Polyline: Stub, CircleMarker: Stub, useMap: () => ({}) };
});
vi.mock('../lib/planBuilder', () => ({ saveTripToItinerary: (...a) => h.save(...a) }));
vi.mock('../components/planBuilder/PlanBuilder', () => ({
  default: (props) => {
    h.builderProps = props;
    return <div data-testid="plan-builder">Plan builder ({props.mode})</div>;
  },
}));

import { startItineraryCoach, coachOpenedItinerary, getCoachStage } from '../lib/itineraryCoach';

const BUILT = {
  cityId: 'miami',
  regionId: 'miami',
  cityLabel: 'Miami',
  name: 'Miami day',
  stops: [
    { id: 'a', regionId: 'miami', name: 'Stop A', lat: 25.7, lng: -80.2, image: '', typicalMinutes: 30 },
    { id: 'b', regionId: 'miami', name: 'Stop B', lat: 25.71, lng: -80.21, image: '', typicalMinutes: 20 },
    { id: 'c', regionId: 'miami', name: 'Stop C', lat: 25.72, lng: -80.22, image: '', typicalMinutes: 45 },
  ],
  schedule: [],
  totalMinutes: 95,
};

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  document.querySelectorAll('.itin-builder').forEach((n) => n.remove());
  localStorage.clear();
  h.groupsFail = false;
  h.builderProps = null;
  h.loc = null;
  h.save.mockClear();
});

function Probe() {
  const loc = useLocation();
  useEffect(() => {
    h.loc = loc;
  }, [loc]);
  return null;
}

// overview: seed one itinerary so the tab opens on its trip list.
async function render({ overview = false } = {}) {
  if (overview) localStorage.setItem('landmarkhunters.trip.v1', JSON.stringify({ itineraryNames: { miami: 'Miami weekend' } }));
  const { default: Itinerary } = await import('./Itinerary.jsx');
  const { TripProvider } = await import('../lib/TripContext');
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/itinerary']}>
        <TripProvider>
          <Probe />
          <Itinerary />
        </TripProvider>
      </MemoryRouter>
    )
  );
  return container;
}
const plus = () => document.querySelector('button[aria-label="Build a trip"]');
const texts = (el) => [...el.querySelectorAll('button')].map((b) => b.textContent);
async function openBuilder() {
  await act(async () => plus().click());
  // The builder is lazy-loaded.
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

describe('Itinerary +: build a trip', () => {
  it('empty state: a + labelled "Build a trip", no old buttons, copy points at the +', async () => {
    const el = await render();
    expect(plus()).not.toBeNull();
    expect(texts(el).some((t) => /Plan a trip with Mapr|Create New Trip/.test(t))).toBe(false);
    expect(el.textContent).toContain('Tap + to build a trip.');
    expect(el.textContent).not.toContain('Create a trip to start one');
  });

  it('overview: the + sits in the title row; the old buttons are gone', async () => {
    const el = await render({ overview: true });
    expect(el.textContent).toContain('Miami weekend');
    const row = el.querySelector('.itin-head');
    expect(row.querySelector('.screen-title').textContent).toBe('Itinerary');
    expect(row.contains(plus())).toBe(true);
    expect(texts(el).some((t) => /Plan a trip with Mapr|Create New Trip/.test(t))).toBe(false);
  });

  it('error state: the + replaces Create New Trip', async () => {
    h.groupsFail = true;
    const el = await render();
    expect(plus()).not.toBeNull();
    expect(texts(el).some((t) => /Create New Trip/.test(t))).toBe(false);
  });

  it('+ opens the planner full-screen in itinerary mode, and onClose closes it', async () => {
    await render();
    expect(document.querySelector('[data-testid="plan-builder"]')).toBeNull();
    await openBuilder();
    const overlay = document.querySelector('.itin-builder');
    expect(overlay).not.toBeNull();
    expect(overlay.querySelector('[data-testid="plan-builder"]')).not.toBeNull();
    expect(h.builderProps.mode).toBe('itinerary');
    await act(async () => h.builderProps.onClose());
    expect(document.querySelector('.itin-builder')).toBeNull();
  });

  it('Start saves the trip, ends the coach, closes the planner and opens the Map with directions', async () => {
    startItineraryCoach('me');
    await render({ overview: true });
    await openBuilder();
    await act(async () => h.builderProps.onStart(BUILT));

    expect(h.save).toHaveBeenCalledTimes(1);
    const [actions, saved] = h.save.mock.calls[0];
    expect(typeof actions.setRegionSelection).toBe('function');
    expect(saved).toBe(BUILT);
    expect(getCoachStage('me')).toBe('done');
    expect(document.querySelector('.itin-builder')).toBeNull();

    expect(h.loc.pathname).toBe('/');
    const { directionsTo, directionsQueue, startNav } = h.loc.state;
    expect(startNav).toBe(true);
    expect(directionsTo).toMatchObject({ name: 'Stop A', lat: 25.7, lng: -80.2, n: 1 });
    expect(typeof directionsTo.mode).toBe('string');
    expect(directionsQueue.map((s) => [s.name, s.n])).toEqual([
      ['Stop B', 2],
      ['Stop C', 3],
    ]);
  });
});

describe('Itinerary coach on the +', () => {
  it("opening the tab moves the coach from 'tab' to 'plus'", async () => {
    startItineraryCoach('me');
    await render();
    expect(getCoachStage('me')).toBe('plus');
  });

  it("on 'plus': a gold ring, three arrows and a short label, all decorative", async () => {
    startItineraryCoach('me');
    coachOpenedItinerary('me');
    const el = await render({ overview: true });
    const ring = el.querySelector('.itin-coach-ring');
    expect(ring).not.toBeNull();
    expect(plus().contains(ring)).toBe(true);
    const hint = el.querySelector('.itin-coach-hint');
    expect(hint.getAttribute('aria-hidden')).toBe('true');
    expect(hint.querySelectorAll('.itin-coach-arrow')).toHaveLength(3);
    expect(hint.textContent).toBe('Build a trip');
    expect(hint.textContent).not.toMatch(/—|!/);
  });

  it("nothing shows when the coach is 'off' or 'done', and it never comes back after a build", async () => {
    let el = await render();
    expect(el.querySelector('.itin-coach-ring')).toBeNull();
    expect(el.querySelector('.itin-coach-hint')).toBeNull();
    act(() => root.unmount());
    root = null;
    container.remove();

    startItineraryCoach('me');
    el = await render({ overview: true });
    expect(el.querySelector('.itin-coach-ring')).not.toBeNull();
    await openBuilder();
    await act(async () => h.builderProps.onStart(BUILT));
    expect(el.querySelector('.itin-coach-ring')).toBeNull();
    expect(el.querySelector('.itin-coach-hint')).toBeNull();
    startItineraryCoach('me');
    expect(getCoachStage('me')).toBe('done');
  });
});
