// @vitest-environment jsdom
// Share on an open itinerary (item 4): signed in, it saves a read-only copy
// (createShare: the stops in order, the planned start only, no web-found
// places) and shares its landmarkhunters.com/i/<id> link; a guest shares the
// stops as text and is told to sign in for a link.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route, useNavigate } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Each hook answers the same object every render, as the real contexts do;
// a fresh {} each time re-runs the route's memos and effects forever.
const h = vi.hoisted(() => {
  const user = { uid: 'me', isAnonymous: false };
  return {
    user,
    guest: { uid: 'guest-1', isAnonymous: true },
    auth: { user, firebaseEnabled: true, loading: false },
    favorites: { favorites: [], ready: true, signedIn: true },
    toast: { show: vi.fn(() => 0), dismiss: () => {} },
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
// The share pieces: lib/share.js (the share sheet) and the shared copy.
vi.mock('../lib/share', () => ({ shareLink: vi.fn(async () => ({ method: 'web' })) }));
vi.mock('../lib/sharedItinerary', () => ({ createShare: vi.fn(async () => 'abc123') }));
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


const MADRID = ['palacio-real-de-madrid', 'museo-del-prado'];
const HOTEL = { name: 'Hotel Ritz', lat: 40.4153, lng: -3.6923 };

// A Madrid itinerary, already open.
async function render(trip) {
  localStorage.setItem('landmarkhunters.trip.v1', JSON.stringify(trip));
  localStorage.setItem('lh.draft.v1.itinerary.openRegion', JSON.stringify({ v: 'madrid', t: Date.now() }));
  const { default: Itinerary } = await import('./Itinerary.jsx');
  const { TripProvider } = await import('../lib/TripContext');
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () =>
    (root = createRoot(container)).render(
      <MemoryRouter initialEntries={['/itinerary']}>
        <TripProvider>
          <Routes>
            <Route path="/itinerary" element={<Itinerary />} />
          </Routes>
        </TripProvider>
      </MemoryRouter>
    )
  );
  return container;
}
const shareButton = (el) => [...el.querySelectorAll('.itin-trip-actions button')].find((b) => b.textContent.trim() === 'Share');

let shareLink;
let createShare;
beforeEach(async () => {
  ({ shareLink } = await import('../lib/share'));
  ({ createShare } = await import('../lib/sharedItinerary'));
  shareLink.mockClear();
  createShare.mockClear();
  h.toast.show.mockClear();
  h.checkIn = { ...h.checkIn, user: h.user };
  h.auth = { ...h.auth, user: h.user };
  // Where the phone is now: never the shared start.
  h.geo = { ...h.geo, coords: { lat: 40.45, lng: -3.69 } };
});

describe('Itinerary: Share', () => {
  it('signed in: shares a /i/<id> link to a copy with the stops in order and the planned start', async () => {
    const { getRegion } = await import('../data/regions');
    const ids = MADRID.filter((id) => getRegion('madrid').landmarks.some((l) => l.id === id));
    expect(ids.length).toBe(2);
    const el = await render({
      byRegion: { madrid: ids },
      placesByRegion: { madrid: [{ id: 'web-cafe', name: 'Web Cafe', lat: 40.42, lng: -3.7 }] },
      startsByRegion: { madrid: HOTEL },
    });
    const btn = shareButton(el);
    expect(btn).toBeTruthy();
    await act(async () => btn.click());

    expect(createShare).toHaveBeenCalledTimes(1);
    const arg = createShare.mock.calls[0][0];
    expect(arg.ownerUid).toBe('me');
    expect(arg.regionId).toBe('madrid');
    expect(arg.start).toEqual(HOTEL);
    // Every stop, in the order the list shows them; the web-found one is
    // marked external so the copy leaves it out.
    expect(arg.stops.length).toBe(3);
    expect(arg.stops.filter((s) => s.external).map((s) => s.id)).toEqual(['web-cafe']);
    expect(arg.stops.filter((s) => !s.external).map((s) => s.id).sort()).toEqual([...ids].sort());
    const listed = [...el.querySelectorAll('.it-stop-photo')].map((b) => b.getAttribute('aria-label').replace(/^Open /, ''));
    expect(arg.stops.map((s) => s.name)).toEqual(listed);
    expect(arg.stops.every((s) => typeof s.name === 'string' && s.name)).toBe(true);

    expect(shareLink).toHaveBeenCalledTimes(1);
    expect(shareLink.mock.calls[0][0].url).toBe('https://landmarkhunters.com/i/abc123');
  });

  it('never shares where you are as the start when no start was planned', async () => {
    const el = await render({ byRegion: { madrid: ['palacio-real-de-madrid'] } });
    await act(async () => shareButton(el).click());
    expect(createShare.mock.calls[0][0].start).toBeNull();
  });

  it('hands your home and where you are to createShare, so a start there is left out (attack 13)', async () => {
    h.friends = { ...h.friends, myProfile: { homeCoords: { lat: 40.4, lng: -3.7 }, homeAddress: '1 Calle Mayor' } };
    const el = await render({ byRegion: { madrid: ['palacio-real-de-madrid'] }, startsByRegion: { madrid: HOTEL } });
    await act(async () => shareButton(el).click());
    const arg = createShare.mock.calls[0][0];
    expect(arg.home).toEqual({ homeCoords: { lat: 40.4, lng: -3.7 }, homeAddress: '1 Calle Mayor' });
    expect(arg.here).toEqual({ lat: 40.45, lng: -3.69 });
    h.friends = { ...h.friends, myProfile: null };
  });

  it('guest: shares the stops as text, makes no link and says to sign in', async () => {
    h.checkIn = { ...h.checkIn, user: h.guest };
    h.auth = { ...h.auth, user: h.guest };
    const el = await render({ byRegion: { madrid: ['palacio-real-de-madrid'] } });
    await act(async () => shareButton(el).click());
    expect(createShare).not.toHaveBeenCalled();
    expect(shareLink).toHaveBeenCalledTimes(1);
    const arg = shareLink.mock.calls[0][0];
    expect(arg.url).toBeUndefined();
    expect(arg.text).toMatch(/1\. /);
    expect(h.toast.show).toHaveBeenCalledWith(expect.stringContaining('Sign in to share a link'), expect.anything());
  });

  it('signed in but the copy fails: still shares the stops as text', async () => {
    createShare.mockRejectedValueOnce(new Error('offline'));
    const el = await render({ byRegion: { madrid: ['palacio-real-de-madrid'] } });
    await act(async () => shareButton(el).click());
    expect(shareLink).toHaveBeenCalledTimes(1);
    expect(shareLink.mock.calls[0][0].url).toBeUndefined();
    expect(shareLink.mock.calls[0][0].text).toMatch(/1\. /);
  });
});
