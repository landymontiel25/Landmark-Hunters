// @vitest-environment jsdom
// "Add landmarks" on an open itinerary (2026-12-11): it opens the existing
// Landmarks list (LandmarkSelection) on that trip's city, and a card's +
// adds the place to that itinerary (the same toggleLandmark / byRegion path
// as before), so the stop count goes up.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route, useNavigate } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Each hook answers the same object every render, as the real contexts do;
// a fresh {} each time re-runs the route's memos and effects forever.
const h = vi.hoisted(() => {
  const user = { uid: 'me' };
  return {
    auth: { user, firebaseEnabled: true, loading: false },
    favorites: { favorites: [], ready: true, signedIn: true },
    toast: { show: () => 0, dismiss: () => {} },
    geo: { coords: null, refresh: () => {}, refreshing: false },
    checkIn: { user, firebaseEnabled: true, claimedMap: {}, checkingIn: null, checkIn: () => {} },
    friends: { myUsername: 'me', myProfile: null },
    photos: { myPhotos: {} },
    ratings: { ratings: {}, myReviews: {}, reload: () => Promise.resolve() },
    units: { units: 'imperial' },
    edits: { applyEdit: (l) => l },
    top: { ready: true, google: {}, live: {} },
    page: {},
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
vi.mock('../lib/LandmarkEditsContext', () => ({ useLandmarkEdits: () => h.edits }));
vi.mock('../lib/groupTrips', () => ({ listMyGroupTrips: async () => [], listMyGroupInvites: async () => [], acceptGroupInvite: vi.fn(), declineGroupInvite: vi.fn(), createGroupTrip: vi.fn(), MAX_GROUP_MEMBERS: 25 }));
vi.mock('../lib/customLandmarks', () => ({ getCustomLandmarks: async () => [] }));
// Network-backed pieces of the Landmarks list.
vi.mock('../lib/useTopRatings', () => ({ TOP_RANK_MAX: 50, useTopRatings: () => h.top }));
vi.mock('../lib/usePageRatings', () => ({ usePageRatings: () => h.page, ratingKey: (l) => l.id }));
vi.mock('../lib/maprRank/modelStore.js', () => ({ loadMaprModels: () => new Promise(() => {}) }));
vi.mock('../components/ratings/RatingsCardLine', () => ({ default: () => <span className="tag google-line">Google</span> }));
vi.mock('../components/SaveLandmarkButton', () => ({ default: () => <button type="button" aria-label="Save" /> }));
vi.mock('react-leaflet', () => {
  const Stub = ({ children }) => <div>{children}</div>;
  return { MapContainer: Stub, TileLayer: Stub, Marker: Stub, Popup: Stub, Polyline: Stub, CircleMarker: Stub, useMap: () => ({}) };
});

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  localStorage.clear();
});

// Stands in for a landmark's page: just a Back button.
function PlacePage() {
  const navigate = useNavigate();
  return (
    <button type="button" className="place-back" onClick={() => navigate(-1)}>
      Back
    </button>
  );
}

// A Madrid itinerary with one stop, already open.
async function render(trip = { byRegion: { madrid: ['palacio-real-de-madrid'] } }) {
  localStorage.setItem('landmarkhunters.trip.v1', JSON.stringify(trip));
  localStorage.setItem('lh.draft.v1.itinerary.openRegion', JSON.stringify({ v: 'madrid', t: Date.now() }));
  const { default: Itinerary } = await import('./Itinerary.jsx');
  const { default: LandmarkSelection } = await import('./LandmarkSelection.jsx');
  const { TripProvider } = await import('../lib/TripContext');
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () =>
    (root = createRoot(container)).render(
      <MemoryRouter initialEntries={['/itinerary']}>
        <TripProvider>
          <Routes>
            <Route path="/itinerary" element={<Itinerary />} />
            <Route path="/landmarks" element={<LandmarkSelection />} />
            <Route path="/landmarks/:region/:id" element={<PlacePage />} />
          </Routes>
        </TripProvider>
      </MemoryRouter>
    )
  );
  return container;
}
const button = (el, text) => [...el.querySelectorAll('button')].find((b) => b.textContent.trim() === text);
const stopLabel = (el) => el.querySelector('p.nl-label').textContent;

describe('Itinerary: Add landmarks', () => {
  it('opens the Landmarks list on the trip city, and a landmark added there joins the itinerary', async () => {
    const el = await render();
    expect(stopLabel(el)).toBe('Madrid · 1 stop');
    const add = button(el, 'Add landmarks');
    expect(add).toBeTruthy();
    // Sits just above the List/Map toolbar (Edit List stays where it was).
    expect(add.nextElementSibling.classList.contains('itin-toolbar')).toBe(true);

    await act(async () => add.click());
    // The existing picker, scoped to Madrid: the list counts Madrid's places
    // only and the city picker reads Madrid.
    const { getRegion } = await import('../data/regions');
    const madrid = getRegion('madrid');
    expect(stopLabel(el)).toBe(`Madrid · ${madrid.landmarks.length} places`);
    expect(el.querySelector('.city-dropdown-toggle').textContent).toContain('Madrid');
    const madridNames = new Set(madrid.landmarks.map((l) => l.name));
    const names = [...el.querySelectorAll('.landmark-row h4')].map((h) => h.textContent.replace(/^\P{L}+/u, ''));
    expect(names.length).toBeGreaterThan(0);
    expect(names.every((n) => madridNames.has(n))).toBe(true);

    // Tap a card's + to add it.
    const plus = [...el.querySelectorAll('.lm-card-check')].find((c) => c.getAttribute('aria-checked') === 'false');
    const added = plus.getAttribute('aria-label').replace(/^Add /, '').replace(/ to itinerary$/, '');
    await act(async () => plus.click());
    expect(plus.getAttribute('aria-checked')).toBe('true');

    // Back to the trip: two stops now, the new one among them.
    await act(async () => [...el.querySelectorAll('button')].find((b) => b.textContent.startsWith('Plan your visit')).click());
    expect(stopLabel(el)).toBe('Madrid · 2 stops');
    expect(el.textContent).toContain(added);
    const addedId = madrid.landmarks.find((l) => l.name === added).id;
    expect(JSON.parse(localStorage.getItem('landmarkhunters.trip.v1')).byRegion.madrid).toEqual(['palacio-real-de-madrid', addedId]);
  }, 60000);

  it("an empty itinerary's Pick Landmarks opens the list on the trip city too", async () => {
    const el = await render({ byRegion: {}, itineraryNames: { madrid: 'Madrid weekend' } });
    expect(stopLabel(el)).toBe('Madrid · 0 stops');
    await act(async () => button(el, '\u{1F4CD} Pick Landmarks').click());
    const { getRegion } = await import('../data/regions');
    expect(stopLabel(el)).toBe(`Madrid · ${getRegion('madrid').landmarks.length} places`);
    expect(el.querySelector('.city-dropdown-toggle').textContent).toContain('Madrid');
  }, 60000);

  // Review, 2026-12-11: the trip's city is read once and dropped from
  // history, so Back from a landmark keeps a city picked by hand since.
  it('Back from a landmark keeps a city picked by hand after arriving on the trip city', async () => {
    const el = await render();
    await act(async () => button(el, 'Add landmarks').click());
    expect(el.querySelector('.city-dropdown-toggle').textContent).toContain('Madrid');

    await act(async () => el.querySelector('.city-dropdown-toggle').click());
    const search = el.querySelector('input[name="city-search"]');
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      set.call(search, 'Paris');
      search.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const paris = [...el.querySelectorAll('.city-dropdown-item')].find((b) => b.querySelector('.autocomplete-primary')?.textContent === 'Paris');
    await act(async () => paris.click());
    expect(el.querySelector('.city-dropdown-toggle').textContent).toContain('Paris');
    expect(stopLabel(el)).toMatch(/^Paris · /);

    await act(async () => el.querySelector('.landmark-row .lr-main').click());
    expect(el.querySelector('.place-back')).toBeTruthy();
    await act(async () => el.querySelector('.place-back').click());
    expect(el.querySelector('.city-dropdown-toggle').textContent).toContain('Paris');
    expect(stopLabel(el)).toMatch(/^Paris · /);
  }, 60000);

  // Owner, 2026-12-14: the Members card's add row reads "Add a friend".
  it('the Members card add button reads "Add a friend"', async () => {
    const el = await render();
    const add = el.querySelector('.member-add-row');
    expect(add).toBeTruthy();
    expect(add.textContent.trim()).toBe('Add a friend');
  }, 60000);

  it('ignores a trip city that is not a city', async () => {
    const { default: LandmarkSelection } = await import('./LandmarkSelection.jsx');
    const { TripProvider } = await import('../lib/TripContext');
    container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () =>
      (root = createRoot(container)).render(
        <MemoryRouter initialEntries={[{ pathname: '/landmarks', state: { city: 'not-a-city' } }]}>
          <TripProvider>
            <Routes>
              <Route path="/landmarks" element={<LandmarkSelection />} />
            </Routes>
          </TripProvider>
        </MemoryRouter>
      )
    );
    expect(stopLabel(container)).toMatch(/^All Cities · /);
  }, 60000);
});
