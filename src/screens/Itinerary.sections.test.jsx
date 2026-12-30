// @vitest-environment jsdom
// Owner ask 2026-10-28: the Itinerary tab has two sub-tabs, Itineraries and
// Favorites, and Favorites filters by city.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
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
// QUIZZES_ON is off in the app (owner, 2026-12-29); these tests cover quizzes
// switched on, and one turns it off (flag.quizzesOn = false).
const flag = vi.hoisted(() => ({ quizzesOn: true }));
vi.mock('../lib/featureFlags', async (orig) => {
  const real = await orig();
  return {
    ...real,
    get QUIZZES_ON() {
      return flag.quizzesOn;
    },
  };
});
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
// Every root a test mounted, unmounted before the next test so no screen
// left running writes its drafts (the sub-tab, the open city) into it.
const roots = [];
beforeEach(() => localStorage.clear());
afterEach(() => {
  act(() => roots.splice(0).forEach((r) => r.unmount()));
  container?.remove();
  localStorage.clear();
  flag.quizzesOn = true;
});

async function render(entry = '/itinerary') {
  const { default: Itinerary } = await import('./Itinerary.jsx');
  const { TripProvider } = await import('../lib/TripContext');
  container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={[entry]}>
        <TripProvider>
          <Itinerary />
        </TripProvider>
      </MemoryRouter>
    )
  );
  return container;
}
// The page's text outside "Test your knowledge", which lists Vizcaya's quiz.
const outsideQuizzes = (el) => {
  const copy = el.cloneNode(true);
  copy.querySelectorAll('.quiz-hub').forEach((n) => n.remove());
  return copy.textContent;
};
const tab = (el, label) => [...el.querySelectorAll('.itin-sections [role="tab"]')].find((b) => b.textContent.includes(label));

describe('Itinerary sub-tabs', () => {
  it('one switch: Current, Past, Favorites (owner, 2026-11-14); Favorites shows every favorite and filters by city', async () => {
    const el = await render();
    expect([...el.querySelectorAll('.itin-sections [role="tab"]')].map((b) => b.textContent)).toEqual(['Current', 'Past', 'Favorites (2)']);
    expect(tab(el, 'Current').getAttribute('aria-selected')).toBe('true');
    expect(tab(el, 'Favorites').textContent).toContain('(2)');
    expect(outsideQuizzes(el)).not.toContain('Vizcaya');

    await act(async () => tab(el, 'Favorites').click());
    expect(tab(el, 'Favorites').getAttribute('aria-selected')).toBe('true');
    expect(el.textContent).toContain('Vizcaya');
    expect(el.textContent).toContain('Pizzeria X');

    const select = el.querySelector('select[aria-label="Filter by city"]');
    await act(async () => {
      select.value = 'Miami';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(el.textContent).toContain('Vizcaya');
    expect(el.textContent).not.toContain('Pizzeria X');

    await act(async () => tab(el, 'Past').click());
    expect(tab(el, 'Past').getAttribute('aria-selected')).toBe('true');
    expect(outsideQuizzes(el)).not.toContain('Vizcaya');
  });

  it('arriving from the /favorites redirect opens Favorites', async () => {
    const el = await render({ pathname: '/itinerary', state: { section: 'favorites' } });
    expect(tab(el, 'Favorites').getAttribute('aria-selected')).toBe('true');
    expect(el.textContent).toContain('Vizcaya');
  });

  // Item 19: a Spotlight itinerary result (landmarkhunters://itinerary?city=)
  // opens that city's itinerary, even from the Favorites sub-tab.
  it('/itinerary?city=<region> opens that city\'s itinerary', async () => {
    // Last left on Favorites (usePersistentState's stored form).
    localStorage.setItem('lh.draft.v1.itinerary.section', JSON.stringify({ v: 'favorites', t: Date.now() }));
    localStorage.setItem(
      'landmarkhunters.trip.v1',
      JSON.stringify({ itineraryNames: { miami: 'Miami weekend', paris: 'Paris week' } })
    );
    const el = await render('/itinerary?city=paris');
    expect(el.textContent).toContain('My Itineraries');
    expect(el.textContent).toContain('Paris week');
    expect(el.textContent).not.toContain('Miami weekend');
  });

  it('a ?city= you have no itinerary for leaves the overview', async () => {
    localStorage.setItem('landmarkhunters.trip.v1', JSON.stringify({ itineraryNames: { miami: 'Miami weekend' } }));
    const el = await render('/itinerary?city=paris');
    expect(el.textContent).toContain('1 itinerary planned');
  });

  // Owner, 2026-12-07: no em dash in the Current list's subtitle.
  it.each([
    [{ miami: 'Miami weekend' }, '1 itinerary planned. Tap one to see its route.'],
    [{ miami: 'Miami weekend', paris: 'Paris week' }, '2 itineraries planned. Tap one to see its route.'],
  ])('Current subtitle reads as two sentences, no em dash (%#)', async (itineraryNames, text) => {
    localStorage.setItem('landmarkhunters.trip.v1', JSON.stringify({ itineraryNames }));
    const el = await render();
    const sub = [...el.querySelectorAll('p.screen-subtitle')].find((p) => p.textContent.includes('planned'));
    expect(sub.textContent).toBe(text);
    expect(sub.textContent).not.toContain('—');
  });
});

// "Test your knowledge" (owner, 2026-12-24): every landmark quiz at the
// bottom of the Current/Past list, with or without itineraries.
describe('Itinerary overview quizzes', () => {
  const hub = (el) => el.querySelector('section.quiz-hub');

  it('shows the section on the empty tab', async () => {
    const el = await render();
    expect(el.textContent).toContain('No itineraries yet');
    expect(hub(el).querySelector('h2').textContent).toBe('Test your knowledge');
    expect(hub(el).textContent).toContain('Prepare for your journey');
  });

  it('sits below the itineraries, last in the overview', async () => {
    localStorage.setItem('landmarkhunters.trip.v1', JSON.stringify({ itineraryNames: { miami: 'Miami weekend' } }));
    const el = await render();
    expect(el.textContent).toContain('Miami weekend');
    const section = hub(el);
    expect(section.textContent).toContain('Test your knowledge');
    expect(section.textContent).toContain('Prepare for your journey');
    const card = [...el.querySelectorAll('.itin-city-card')].pop();
    expect(card.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('is gone, heading and all, on the empty tab while QUIZZES_ON is off (owner, 2026-12-29)', async () => {
    flag.quizzesOn = false;
    const empty = await render();
    expect(empty.textContent).toContain('No itineraries yet');
    expect(hub(empty)).toBeNull();
    expect(empty.textContent).not.toMatch(/Test your knowledge|Prepare for your journey/);
  });

  it('is gone, heading and all, under the itineraries while QUIZZES_ON is off (owner, 2026-12-29)', async () => {
    flag.quizzesOn = false;
    localStorage.setItem('landmarkhunters.trip.v1', JSON.stringify({ itineraryNames: { miami: 'Miami weekend' } }));
    const list = await render();
    expect(list.textContent).toContain('Miami weekend');
    expect(hub(list)).toBeNull();
    expect(list.textContent).not.toMatch(/Test your knowledge|Prepare for your journey/);
  });

  it('is not on the Favorites sub-tab', async () => {
    const el = await render({ pathname: '/itinerary', state: { section: 'favorites' } });
    expect(hub(el)).toBeNull();
  });
});
